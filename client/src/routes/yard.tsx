import { createFileRoute } from "@tanstack/react-router";
import { StatusBadge } from "@/components/StatusBadge";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useState, useMemo, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, Filter, Container, Layers, Truck } from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";
import {
  TablePagination,
  paginateRecords,
  type PageSizeOption,
} from "@/components/ui/table-pagination";

export const Route = createFileRoute("/yard")({
  head: () => ({ meta: [{ title: "Yard Management · Precast ERP" }] }),
  component: YardManagementPage,
});

const YARD_STOCK_STATUSES = ["Casted", "Yard", "In Yard", "Reserved"];
const DISPATCH_STATUSES = ["Dispatched", "Delivered"];

function formatShortProjectName(name?: string | null): string {
  const trimmed = (name || "").trim();
  if (!trimmed || trimmed === "-") return "";
  const dashSplit = trimmed.split(/\s+[-–—]\s+/);
  if (dashSplit.length > 1 && dashSplit[0].trim()) {
    return dashSplit[0].trim();
  }
  const words = trimmed.split(/\s+/);
  if (words.length <= 2) return trimmed;
  return words.slice(0, Math.ceil(words.length / 2)).join(" ");
}

function formatDateOnly(value?: string | null, fallback = "-"): string {
  if (!value) return fallback;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return parsed.toISOString().split("T")[0];
}

function YardManagementPage() {
  const [selectedProject, setSelectedProject] = useState("all");
  const [search, setSearch] = useState("");
  const [filterBay, setFilterBay] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [stockPage, setStockPage] = useState(1);
  const [stockPageSize, setStockPageSize] = useState<PageSizeOption>("15");

  const [dispatchSearch, setDispatchSearch] = useState("");
  const [dispatchBayFilter, setDispatchBayFilter] = useState("all");
  const [dispatchColState, setDispatchColState] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [dispatchPage, setDispatchPage] = useState(1);
  const [dispatchPageSize, setDispatchPageSize] = useState<PageSizeOption>("15");

  const { data: dbElements = [], isLoading, refetch } = useQuery({
    queryKey: ["project_elements_yard"],
    staleTime: 0,
    refetchOnMount: "always",
    gcTime: 15 * 60 * 1000,
    queryFn: async () => {
      try {
        const { data, error } = await supabase
          .from("project_elements")
          .select("id, mark, project_code, zone, casted_date, status, created_at")
          .in("status", YARD_STOCK_STATUSES)
          .order("created_at", { ascending: false })
          .limit(1000);
        if (error) {
          console.error("Error fetching elements for yard:", error);
          return [];
        }
        return data || [];
      } catch (err) {
        console.error("Query exception in yard elements:", err);
        return [];
      }
    },
  });

  const { data: dbDispatchedElements = [], isLoading: isDispatchListLoading, refetch: refetchDispatchList } = useQuery({
    queryKey: ["project_elements_yard", "dispatched_list"],
    staleTime: 0,
    refetchOnMount: "always",
    gcTime: 15 * 60 * 1000,
    queryFn: async () => {
      try {
        const { data, error } = await supabase
          .from("project_elements")
          .select("id, mark, project_code, zone, casted_date, status, created_at")
          .in("status", DISPATCH_STATUSES)
          .order("created_at", { ascending: false })
          .limit(1000);
        if (error) {
          console.error("Error fetching dispatched elements for yard:", error);
          return [];
        }
        return data || [];
      } catch (err) {
        console.error("Query exception in yard dispatched elements:", err);
        return [];
      }
    },
  });

  const { data: dbDispatches = [], refetch: refetchDispatchRecords } = useQuery({
    queryKey: ["project_elements_yard", "dispatch_records"],
    staleTime: 0,
    refetchOnMount: "always",
    gcTime: 15 * 60 * 1000,
    queryFn: async () => {
      try {
        const { data, error } = await supabase
          .from("dispatches" as any)
          .select("date, dc_date, created_at, items")
          .order("created_at", { ascending: false })
          .limit(1000);
        if (error) {
          console.error("Error fetching dispatch records for yard:", error);
          return [];
        }
        return data || [];
      } catch (err) {
        console.error("Query exception in yard dispatch records:", err);
        return [];
      }
    },
  });

  const { data: projectMasterList = [], refetch: refetchProjects } = useQuery({
    queryKey: ["project_master_yard_lookup"],
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    queryFn: async () => {
      try {
        const { data, error } = await supabase
          .from("project_master")
          .select("project_code, project_name");
        if (error) {
          console.error("Error fetching projects for yard:", error);
          return [];
        }
        return data || [];
      } catch (err) {
        console.error("Query exception in yard projects lookup:", err);
        return [];
      }
    },
  });

  const { data: poElementBays = [], refetch: refetchPoBays } = useQuery({
    queryKey: ["production_order_elements_yard_bay"],
    staleTime: 0,
    refetchOnMount: "always",
    gcTime: 15 * 60 * 1000,
    queryFn: async () => {
      try {
        const { data, error } = await supabase
          .from("production_order_elements")
          .select("element_id, production_orders(bay)")
          .limit(2000);
        if (error) {
          console.error("Error fetching PO bays for yard:", error);
          return [];
        }
        return data || [];
      } catch (err) {
        console.error("Query exception in yard PO bays:", err);
        return [];
      }
    },
  });

  const projectMap = useMemo(() => {
    const map = new Map<string, string>();
    projectMasterList.forEach((p: any) => {
      if (p?.project_code) {
        map.set(String(p.project_code).trim().toUpperCase(), p.project_name || p.project_code);
      }
    });
    return map;
  }, [projectMasterList]);

  const bayByElementId = useMemo(() => {
    const map = new Map<string, string>();
    poElementBays.forEach((row: any) => {
      const bayVal = row?.production_orders?.bay;
      if (row?.element_id && bayVal && !map.has(row.element_id)) {
        map.set(row.element_id, bayVal);
      }
    });
    return map;
  }, [poElementBays]);

  const dispatchDateLookup = useMemo(() => {
    const byId = new Map<string, string>();
    const byMark = new Map<string, string>();
    dbDispatches.forEach((d: any) => {
      const dDate = formatDateOnly(d.dc_date || d.date || d.created_at, "");
      if (!dDate || !Array.isArray(d.items)) return;
      d.items.forEach((item: any) => {
        if (item?.id && !byId.has(item.id)) byId.set(item.id, dDate);
        if (item?.element && !byMark.has(item.element)) byMark.set(item.element, dDate);
      });
    });
    return { byId, byMark };
  }, [dbDispatches]);

  const projectOptions = useMemo(() => {
    const map = new Map<string, { code: string; name: string }>();
    projectMasterList.forEach((p: any) => {
      const code = String(p?.project_code || "").trim();
      if (code) {
        map.set(code.toUpperCase(), {
          code,
          name: String(p?.project_name || code).trim(),
        });
      }
    });
    [...dbElements, ...dbDispatchedElements].forEach((el: any) => {
      const code = String(el?.project_code || "").trim();
      if (code && !map.has(code.toUpperCase())) {
        map.set(code.toUpperCase(), { code, name: code });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.code.localeCompare(b.code));
  }, [projectMasterList, dbElements, dbDispatchedElements]);

  const matchesSelectedProject = (projectCode?: string | null) => {
    if (selectedProject === "all") return true;
    const a = (projectCode || "").trim().toUpperCase();
    const b = selectedProject.trim().toUpperCase();
    if (!a || !b) return false;
    if (a === b) return true;
    const normA = a.replace(/^PR-?/i, "");
    const normB = b.replace(/^PR-?/i, "");
    return normA.length > 0 && normA === normB;
  };

  const resolveProjectDisplay = (projectCode?: string | null) => {
    const rawCode = (projectCode || "").trim();
    if (!rawCode) return "-";
    const normalizedCode = rawCode.toUpperCase();
    const strippedCode = normalizedCode.replace(/^PR-?/, "");
    const fullName =
      projectMap.get(normalizedCode) ||
      projectMap.get(`PR-${strippedCode}`) ||
      projectMap.get(strippedCode) ||
      "";
    const shortName = formatShortProjectName(fullName);
    if (shortName && shortName.toUpperCase() !== normalizedCode) {
      return `${rawCode} - ${shortName}`;
    }
    return rawCode;
  };

  const stockList = useMemo(() => {
    return dbElements
      .filter((el: any) => YARD_STOCK_STATUSES.includes(el.status) && matchesSelectedProject(el.project_code))
      .map((el: any) => ({
        id: el.id,
        el: el.mark,
        project: resolveProjectDisplay(el.project_code),
        bay: bayByElementId.get(el.id) || el.zone || "-",
        castedDate: formatDateOnly(el.casted_date || el.created_at),
        status: el.status === "Reserved" ? "Reserved" : "Casted",
      }));
  }, [dbElements, projectMap, bayByElementId, selectedProject]);

  const availableBays = useMemo(() => {
    const set = new Set<string>();
    stockList.forEach((s) => {
      if (s.bay && s.bay !== "-") set.add(s.bay);
    });
    return Array.from(set).sort();
  }, [stockList]);

  const stockAccessor = (s: any, key: string) => String(s[key] || "");

  const filteredStock = useMemo(() => {
    const base = stockList.filter((s) => {
      const matchBay = filterBay === "all" || s.bay === filterBay;
      const matchStatus = filterStatus === "all" || s.status === filterStatus;
      const q = search.trim().toLowerCase();
      const matchSearch =
        !q ||
        [s.el, s.project, s.bay, s.castedDate, s.status]
          .filter(Boolean)
          .some((v) => v.toLowerCase().includes(q));
      return matchBay && matchStatus && matchSearch;
    });
    return applyColumnFilters(base, colState, stockAccessor);
  }, [stockList, filterBay, filterStatus, search, colState]);

  const dispatchDetailsList = useMemo(() => {
    return dbDispatchedElements
      .filter((el: any) => DISPATCH_STATUSES.includes(el.status) && matchesSelectedProject(el.project_code))
      .map((el: any) => ({
        id: el.id,
        el: el.mark,
        project: resolveProjectDisplay(el.project_code),
        bay: bayByElementId.get(el.id) || el.zone || "-",
        dispatchDate:
          dispatchDateLookup.byId.get(el.id) ||
          dispatchDateLookup.byMark.get(el.mark) ||
          formatDateOnly(el.casted_date || el.created_at),
        status: "Dispatched",
      }));
  }, [dbDispatchedElements, projectMap, bayByElementId, dispatchDateLookup, selectedProject]);

  const availableDispatchBays = useMemo(() => {
    const set = new Set<string>();
    dispatchDetailsList.forEach((d) => {
      if (d.bay && d.bay !== "-") set.add(d.bay);
    });
    return Array.from(set).sort();
  }, [dispatchDetailsList]);

  const dispatchAccessor = (d: any, key: string) => String(d[key] || "");

  const filteredDispatches = useMemo(() => {
    const base = dispatchDetailsList.filter((d) => {
      const matchBay = dispatchBayFilter === "all" || d.bay === dispatchBayFilter;
      const q = dispatchSearch.trim().toLowerCase();
      const matchSearch =
        !q ||
        [d.el, d.project, d.bay, d.dispatchDate, d.status]
          .filter(Boolean)
          .some((v) => v.toLowerCase().includes(q));
      return matchBay && matchSearch;
    });
    return applyColumnFilters(base, dispatchColState, dispatchAccessor);
  }, [dispatchDetailsList, dispatchBayFilter, dispatchSearch, dispatchColState]);

  const { data: totalCastedCount = 0, isLoading: isCastedCountLoading, refetch: refetchCastedCount } = useQuery({
    queryKey: ["project_elements_yard", "casted_count"],
    staleTime: 0,
    refetchOnMount: "always",
    gcTime: 15 * 60 * 1000,
    queryFn: async () => {
      try {
        const { count, error } = await supabase
          .from("project_elements")
          .select("id", { count: "exact", head: true })
          .in("status", ["Casted", "Yard", "In Yard"]);
        if (error) {
          console.error("Error fetching casted count for yard:", error);
          return 0;
        }
        return count || 0;
      } catch (err) {
        console.error("Query exception in yard casted count:", err);
        return 0;
      }
    },
  });

  const { data: totalDispatchCount = 0, isLoading: isDispatchLoading, refetch: refetchDispatched } = useQuery({
    queryKey: ["project_elements_yard", "dispatched_count"],
    staleTime: 0,
    refetchOnMount: "always",
    gcTime: 15 * 60 * 1000,
    queryFn: async () => {
      try {
        const { count, error } = await supabase
          .from("project_elements")
          .select("id", { count: "exact", head: true })
          .in("status", DISPATCH_STATUSES);
        if (error) {
          console.error("Error fetching dispatched count for yard:", error);
          return 0;
        }
        return count || 0;
      } catch (err) {
        console.error("Query exception in yard dispatched count:", err);
        return 0;
      }
    },
  });

  const refreshAllData = () => {
    refetch();
    refetchCastedCount();
    refetchDispatched();
    refetchDispatchList();
    refetchDispatchRecords();
    refetchProjects();
    refetchPoBays();
  };

  // Live sync whenever elements are newly casted or dispatched in the database
  useEffect(() => {
    const channel = supabase
      .channel("yard-elements-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "project_elements" },
        refreshAllData
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "dispatches" },
        refreshAllData
      )
      .subscribe();

    window.addEventListener("precast:project_elements_updated", refreshAllData);
    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener("precast:project_elements_updated", refreshAllData);
    };
  }, []);

  const displayedCastedCount = useMemo(() => {
    if (selectedProject === "all") return totalCastedCount;
    return stockList.filter((s) => s.status === "Casted").length;
  }, [selectedProject, totalCastedCount, stockList]);

  const displayedDispatchCount = useMemo(() => {
    if (selectedProject === "all") return totalDispatchCount;
    return dispatchDetailsList.length;
  }, [selectedProject, totalDispatchCount, dispatchDetailsList]);

  useEffect(() => {
    setStockPage(1);
  }, [selectedProject, search, filterBay, filterStatus, colState, stockPageSize]);

  useEffect(() => {
    setDispatchPage(1);
  }, [selectedProject, dispatchSearch, dispatchBayFilter, dispatchColState, dispatchPageSize]);

  const stockPagination = useMemo(
    () => paginateRecords(filteredStock, stockPage, stockPageSize),
    [filteredStock, stockPage, stockPageSize]
  );

  const dispatchPagination = useMemo(
    () => paginateRecords(filteredDispatches, dispatchPage, dispatchPageSize),
    [filteredDispatches, dispatchPage, dispatchPageSize]
  );

  const renderProjectSelect = () => (
    <div className="flex items-center gap-1.5">
      <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">Project:</span>
      <Select
        value={selectedProject}
        onValueChange={(val) => {
          setSelectedProject(val);
          setFilterBay("all");
          setDispatchBayFilter("all");
        }}
      >
        <SelectTrigger className="w-[210px] h-8 text-xs bg-background">
          <SelectValue placeholder="All Projects" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Projects</SelectItem>
          {projectOptions.map((p) => (
            <SelectItem key={p.code} value={p.code}>
              {p.name !== p.code ? `${p.code} · ${p.name}` : p.code}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <div className="px-4 sm:px-6 pt-4 pb-6 space-y-4">
      {/* Summary stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="border border-border border-l-2 border-l-primary bg-card rounded-sm px-4 py-3.5 shadow-xs flex items-center justify-between gap-3">
          <div>
            <div className="text-[10px] uppercase tracking-[0.18em] mono text-muted-foreground font-semibold">
              Total Casted Count
            </div>
            <div className="display text-2xl font-bold tabular mt-1">
              {isLoading || (selectedProject === "all" && isCastedCountLoading) ? "..." : displayedCastedCount}
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              Elements casted &amp; in yard stock
            </div>
          </div>
          <div className="h-9 w-9 rounded-sm bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Layers className="h-4 w-4" />
          </div>
        </div>

        <div className="border border-border border-l-2 border-l-[color:var(--status-orange)] bg-card rounded-sm px-4 py-3.5 shadow-xs flex items-center justify-between gap-3">
          <div>
            <div className="text-[10px] uppercase tracking-[0.18em] mono text-muted-foreground font-semibold">
              Total Dispatch Count
            </div>
            <div className="display text-2xl font-bold tabular mt-1">
              {(selectedProject === "all" ? isDispatchLoading : isDispatchListLoading) ? "..." : displayedDispatchCount}
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              Elements dispatched to site
            </div>
          </div>
          <div className="h-9 w-9 rounded-sm bg-orange-500/10 text-[color:var(--status-orange)] flex items-center justify-center shrink-0">
            <Truck className="h-4 w-4" />
          </div>
        </div>
      </div>

      {/* Tabbed Views: Yard Stock Inventory & Dispatch Details */}
      <Tabs defaultValue="stock" className="w-full">
        <TabsList className="h-9 rounded-sm bg-muted/70 border border-border/60 p-1">
          <TabsTrigger value="stock" className="gap-1.5 rounded-xs px-3.5 text-xs sm:text-sm">
            <Container className="h-3.5 w-3.5" />
            Yard Stock Inventory
          </TabsTrigger>
          <TabsTrigger value="dispatch" className="gap-1.5 rounded-xs px-3.5 text-xs sm:text-sm">
            <Truck className="h-3.5 w-3.5" />
            Dispatch Details
          </TabsTrigger>
        </TabsList>

        <TabsContent value="stock" className="mt-2.5">
          <div className="border border-border rounded-sm bg-card overflow-hidden shadow-xs">
            <div className="px-4 py-2.5 border-b border-border flex flex-wrap items-center justify-start bg-muted/20 gap-3">
              <div className="flex items-center gap-2 shrink-0">
                <Container className="h-4 w-4 text-primary" />
                <span className="font-semibold text-foreground text-sm">Yard Stock Inventory</span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative w-full sm:w-52">
                  <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                  <Input
                    placeholder="Search element, project, bay..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="h-8 pl-8 text-xs bg-background"
                  />
                </div>

                {renderProjectSelect()}

                <div className="flex items-center gap-1.5">
                  <Filter className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  <Select value={filterBay} onValueChange={setFilterBay}>
                    <SelectTrigger className="w-36 h-8 text-xs bg-background">
                      <SelectValue placeholder="All Bays" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Bays</SelectItem>
                      {availableBays.map((b) => (
                        <SelectItem key={b} value={b}>
                          {b}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Select value={filterStatus} onValueChange={setFilterStatus}>
                    <SelectTrigger className="w-32 h-8 text-xs bg-background">
                      <SelectValue placeholder="All Statuses" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Statuses</SelectItem>
                      <SelectItem value="Casted">Casted</SelectItem>
                      <SelectItem value="Reserved">Reserved</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-muted/30 border-b border-border">
                    <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                      <th className="px-4 py-2.5 w-14">S.No</th>
                      <th className="px-4 py-2.5">
                        <ColumnFilterHeader label="Element" columnKey="el" data={stockList} accessor={stockAccessor} state={colState} onStateChange={setColState} />
                      </th>
                      <th className="px-4 py-2.5">
                        <ColumnFilterHeader label="Project Code & Name" columnKey="project" data={stockList} accessor={stockAccessor} state={colState} onStateChange={setColState} />
                      </th>
                      <th className="px-4 py-2.5">
                        <ColumnFilterHeader label="Bay" columnKey="bay" data={stockList} accessor={stockAccessor} state={colState} onStateChange={setColState} />
                      </th>
                      <th className="px-4 py-2.5">
                        <ColumnFilterHeader label="Casted Date" columnKey="castedDate" data={stockList} accessor={stockAccessor} state={colState} onStateChange={setColState} />
                      </th>
                      <th className="px-4 py-2.5">
                        <ColumnFilterHeader label="Status" columnKey="status" data={stockList} accessor={stockAccessor} state={colState} onStateChange={setColState} />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {isLoading ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground italic">
                          Loading live yard stock...
                        </td>
                      </tr>
                    ) : stockPagination.rows.length > 0 ? (
                      stockPagination.rows.map((s, idx) => (
                        <tr key={s.id || s.el} className="border-b border-border/60 hover:bg-accent/5 transition-colors">
                          <td className="px-4 py-2.5 mono text-xs text-muted-foreground tabular">{stockPagination.startIndex + idx + 1}</td>
                          <td className="px-4 py-2.5 mono text-primary font-bold whitespace-nowrap">{s.el}</td>
                          <td className="px-4 py-2.5 text-xs font-medium">{s.project}</td>
                          <td className="px-4 py-2.5 text-xs">{s.bay}</td>
                          <td className="px-4 py-2.5 mono text-xs text-muted-foreground whitespace-nowrap">{s.castedDate}</td>
                          <td className="px-4 py-2.5">
                            <StatusBadge status={s.status} />
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground italic">
                          No elements found matching the selected filters.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <TablePagination
                total={stockPagination.total}
                startIndex={stockPagination.startIndex}
                endIndex={stockPagination.endIndex}
                safePage={stockPagination.safePage}
                totalPages={stockPagination.totalPages}
                pageSize={stockPageSize}
                onPageChange={setStockPage}
                onPageSizeChange={setStockPageSize}
              />
            </div>
          </TabsContent>

          <TabsContent value="dispatch" className="mt-2.5">
            <div className="border border-border rounded-sm bg-card overflow-hidden shadow-xs">
              <div className="px-4 py-2.5 border-b border-border flex flex-wrap items-center justify-start bg-muted/20 gap-3">
                <div className="flex items-center gap-2 shrink-0">
                  <Truck className="h-4 w-4 text-primary" />
                  <span className="font-semibold text-foreground text-sm">Dispatch Details</span>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative w-full sm:w-52">
                    <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                    <Input
                      placeholder="Search element, project, bay..."
                      value={dispatchSearch}
                      onChange={(e) => setDispatchSearch(e.target.value)}
                      className="h-8 pl-8 text-xs bg-background"
                    />
                  </div>

                  {renderProjectSelect()}

                  <div className="flex items-center gap-1.5">
                    <Filter className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <Select value={dispatchBayFilter} onValueChange={setDispatchBayFilter}>
                      <SelectTrigger className="w-36 h-8 text-xs bg-background">
                        <SelectValue placeholder="All Bays" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Bays</SelectItem>
                        {availableDispatchBays.map((b) => (
                          <SelectItem key={b} value={b}>
                            {b}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-muted/30 border-b border-border">
                    <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                      <th className="px-4 py-2.5 w-14">S.No</th>
                      <th className="px-4 py-2.5">
                        <ColumnFilterHeader label="Element" columnKey="el" data={dispatchDetailsList} accessor={dispatchAccessor} state={dispatchColState} onStateChange={setDispatchColState} />
                      </th>
                      <th className="px-4 py-2.5">
                        <ColumnFilterHeader label="Project Code & Name" columnKey="project" data={dispatchDetailsList} accessor={dispatchAccessor} state={dispatchColState} onStateChange={setDispatchColState} />
                      </th>
                      <th className="px-4 py-2.5">
                        <ColumnFilterHeader label="Bay" columnKey="bay" data={dispatchDetailsList} accessor={dispatchAccessor} state={dispatchColState} onStateChange={setDispatchColState} />
                      </th>
                      <th className="px-4 py-2.5">
                        <ColumnFilterHeader label="Dispatch Date" columnKey="dispatchDate" data={dispatchDetailsList} accessor={dispatchAccessor} state={dispatchColState} onStateChange={setDispatchColState} />
                      </th>
                      <th className="px-4 py-2.5">
                        <ColumnFilterHeader label="Status" columnKey="status" data={dispatchDetailsList} accessor={dispatchAccessor} state={dispatchColState} onStateChange={setDispatchColState} />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {isDispatchListLoading ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground italic">
                          Loading dispatch details...
                        </td>
                      </tr>
                    ) : dispatchPagination.rows.length > 0 ? (
                      dispatchPagination.rows.map((d, idx) => (
                        <tr key={d.id || d.el} className="border-b border-border/60 hover:bg-accent/5 transition-colors">
                          <td className="px-4 py-2.5 mono text-xs text-muted-foreground tabular">{dispatchPagination.startIndex + idx + 1}</td>
                          <td className="px-4 py-2.5 mono text-primary font-bold whitespace-nowrap">{d.el}</td>
                          <td className="px-4 py-2.5 text-xs font-medium">{d.project}</td>
                          <td className="px-4 py-2.5 text-xs">{d.bay}</td>
                          <td className="px-4 py-2.5 mono text-xs text-muted-foreground whitespace-nowrap">{d.dispatchDate}</td>
                          <td className="px-4 py-2.5">
                            <StatusBadge status={d.status} />
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground italic">
                          No dispatched elements found matching the selected filters.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <TablePagination
                total={dispatchPagination.total}
                startIndex={dispatchPagination.startIndex}
                endIndex={dispatchPagination.endIndex}
                safePage={dispatchPagination.safePage}
                totalPages={dispatchPagination.totalPages}
                pageSize={dispatchPageSize}
                onPageChange={setDispatchPage}
                onPageSizeChange={setDispatchPageSize}
              />
            </div>
          </TabsContent>
      </Tabs>
    </div>
  );
}
