import { createFileRoute } from "@tanstack/react-router";
import { getElementDesignSteelKg } from "@/lib/steel-units";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useState, useMemo } from "react";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Layers3, Box, Scale, Building2, Search, Download,
  RefreshCw, CheckCircle2, FileSpreadsheet, Layers,
  ChevronRight, Filter
} from "lucide-react";
import Papa from "papaparse";

export const Route = createFileRoute("/element-material-summary")({
  head: () => ({ meta: [{ title: "Element Material Quantities · Precast ERP" }] }),
  component: ElementMaterialSummaryPage,
});

// Helper function to extract Concrete Volume in m³
const getElementVolume = (el: any): number => {
  let vol = 0;
  if (el.concrete_volume !== undefined && el.concrete_volume !== null && el.concrete_volume !== "") {
    vol = Number(el.concrete_volume);
  } else if (el.volume !== undefined && el.volume !== null && el.volume !== "") {
    vol = Number(el.volume);
  } else {
    try {
      const mouldData = typeof el.mould_data === "string" ? JSON.parse(el.mould_data) : (el.mould_data || {});
      vol = Number(mouldData?.actuals?.Concrete || mouldData?.paramValues?.volume || mouldData?.matValues?.concrete_volume || 0);
    } catch (e) {
      vol = 0;
    }
  }
  return isNaN(vol) ? 0 : vol;
};

// Helper function to extract Steel Weight in Metric Tonnes (Tonne)
const getElementSteelMT = (el: any): number => {
  // Design steel from fields with a fixed unit (see @/lib/steel-units)
  let steelKg = getElementDesignSteelKg(el);
  // No steel recorded: rebar density estimate (160 kg/m³)
  if (steelKg <= 0) {
    const vol = getElementVolume(el);
    if (vol > 0) {
      steelKg = vol * 160;
    }
  }
  return steelKg / 1000; // Convert kg to Tonnes
};

function ElementMaterialSummaryPage() {
  const [selectedProjectCode, setSelectedProjectCode] = useState<string>("ALL_PROJECTS");
  const [selectedElementType, setSelectedElementType] = useState<string>("ALL_TYPES");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedGrade, setSelectedGrade] = useState<string>("ALL_GRADES");
  const [selectedStatus, setSelectedStatus] = useState<string>("ALL_STATUS");

  // Fetch Projects List from Database
  const { data: dbProjects = [] } = useQuery({
    queryKey: ["projects_list_for_element_summary"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("project_master")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) {
        console.warn("Error fetching project list:", error);
        return [];
      }
      return data || [];
    },
  });

  // Fetch Elements from Supabase (fetch all when ALL_PROJECTS, else by project_code)
  const { data: dbElements = [], isLoading, refetch } = useQuery({
    queryKey: ["project_elements_summary", selectedProjectCode],
    queryFn: async () => {
      let query = (supabase as any).from("project_elements").select("*");
      if (selectedProjectCode !== "ALL_PROJECTS") {
        query = query.eq("project_code", selectedProjectCode);
      }
      const { data, error } = await query.order("mark", { ascending: true });
      if (error) {
        toast.error("Error loading project elements: " + error.message);
        return [];
      }
      return data || [];
    },
  });

  // Extract all active project codes & names dynamically from project_master AND project_elements
  const activeProjectsList = useMemo(() => {
    const map = new Map<string, string>();

    // Add from project_master
    dbProjects.forEach((p: any) => {
      const code = (p.project_code || p.code || "").trim();
      const pName = (p.project_name || p.name || code).trim();
      if (code) {
        map.set(code, pName !== code ? `${code} - ${pName}` : code);
      }
    });

    // Also add any project_code present in project_elements
    dbElements.forEach((el: any) => {
      const code = (el.project_code || "").trim();
      if (code && !map.has(code)) {
        map.set(code, code);
      }
    });

    return Array.from(map.entries()).map(([code, displayName]) => ({
      project_code: code,
      name: displayName,
    })).sort((a, b) => a.project_code.localeCompare(b.project_code));
  }, [dbProjects, dbElements]);

  // Project Code to Name Lookup
  const projectNamesMap = useMemo(() => {
    const map = new Map<string, string>();
    activeProjectsList.forEach((p) => {
      map.set(p.project_code, p.name);
    });
    return map;
  }, [activeProjectsList]);

  // Element-Wise Group Summaries (Cards)
  const elementGroupSummaries = useMemo(() => {
    const map = new Map<string, {
      type: string;
      count: number;
      totalConcreteCum: number;
      totalSteelTonne: number;
    }>();

    dbElements.forEach((el: any) => {
      const type = (el.type || "Uncategorized").trim();
      const vol = getElementVolume(el);
      const steelMT = getElementSteelMT(el);

      if (!map.has(type)) {
        map.set(type, {
          type,
          count: 0,
          totalConcreteCum: 0,
          totalSteelTonne: 0,
        });
      }

      const item = map.get(type)!;
      item.count += 1;
      item.totalConcreteCum += vol;
      item.totalSteelTonne += steelMT;
    });

    return Array.from(map.values()).sort((a, b) => b.totalConcreteCum - a.totalConcreteCum);
  }, [dbElements]);

  // Overall Totals
  const overallTotals = useMemo(() => {
    let count = 0;
    let concreteCum = 0;
    let steelTonne = 0;

    dbElements.forEach((el: any) => {
      count += 1;
      concreteCum += getElementVolume(el);
      steelTonne += getElementSteelMT(el);
    });

    return {
      count,
      concreteCum,
      steelTonne,
      typeCount: elementGroupSummaries.length,
    };
  }, [dbElements, elementGroupSummaries]);

  // Filtered Elements for Detailed Ledger Table
  const filteredLedgerElements = useMemo(() => {
    return dbElements.filter((el: any) => {
      const type = (el.type || "Uncategorized").trim();
      const grade = el.concrete_grade || el.grade || "M50";
      const status = el.status || "Planned";

      if (selectedElementType !== "ALL_TYPES" && type !== selectedElementType) {
        return false;
      }

      if (selectedGrade !== "ALL_GRADES" && grade !== selectedGrade) {
        return false;
      }

      if (selectedStatus !== "ALL_STATUS" && status !== selectedStatus) {
        return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const markMatch = (el.mark || "").toLowerCase().includes(q);
        const floorMatch = (el.floor || "").toLowerCase().includes(q);
        const subTypeMatch = (el.sub_type || "").toLowerCase().includes(q);
        const projectMatch = (el.project_code || "").toLowerCase().includes(q);
        if (!markMatch && !floorMatch && !subTypeMatch && !projectMatch) {
          return false;
        }
      }

      return true;
    });
  }, [dbElements, selectedElementType, selectedGrade, selectedStatus, searchQuery]);

  // Ledger Filtered Summary
  const filteredTotals = useMemo(() => {
    let count = 0;
    let concreteCum = 0;
    let steelTonne = 0;

    filteredLedgerElements.forEach((el: any) => {
      count += 1;
      concreteCum += getElementVolume(el);
      steelTonne += getElementSteelMT(el);
    });

    return { count, concreteCum, steelTonne };
  }, [filteredLedgerElements]);

  // Export to CSV
  const handleExportCSV = () => {
    if (filteredLedgerElements.length === 0) {
      toast.error("No element records to export.");
      return;
    }

    const csvData = filteredLedgerElements.map((el: any, index: number) => {
      const vol = getElementVolume(el);
      const steelMT = getElementSteelMT(el);

      return {
        "#": index + 1,
        "Project Code": el.project_code || selectedProjectCode,
        "Project Name": projectNamesMap.get(el.project_code) || "-",
        "Element Mark": el.mark || "-",
        "Element Type": el.type || "Uncategorized",
        "Sub Type": el.sub_type || "-",
        "Floor / Level": el.floor || "-",
        "Concrete Grade": el.concrete_grade || el.grade || "M50",
        "Concrete Volume (m3)": vol.toFixed(2),
        "Steel Weight (Tonne)": steelMT.toFixed(3),
        "Status": el.status || "Planned",
      };
    });

    const csvStr = Papa.unparse(csvData);
    const blob = new Blob([csvStr], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `Element_Material_Quantities_${selectedProjectCode}_${selectedElementType}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("Element material summary exported to CSV!");
  };

  return (
    <div className="space-y-6 pb-12 animate-in fade-in duration-300">
      {/* Page Header */}
      <PageHeader
        title="Element Material Quantities"
        subtitle="Element-wise material totals for Concrete Volume (m³) and Steel Weight (Tonne). Click any element type card to view detailed breakdown."
        actions={
          <div className="flex flex-wrap items-center gap-3">
            {/* Project Selector Dropdown */}
            <div className="flex items-center gap-2 bg-card border border-border rounded-md px-3 py-1.5 shadow-sm">
              <Building2 className="w-4 h-4 text-primary shrink-0" />
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Filter Project:</span>
              <Select value={selectedProjectCode} onValueChange={(val) => {
                setSelectedProjectCode(val);
                setSelectedElementType("ALL_TYPES");
              }}>
                <SelectTrigger className="h-8 border-none bg-transparent focus:ring-0 text-xs font-bold text-foreground w-[260px]">
                  <SelectValue placeholder="Select Project" />
                </SelectTrigger>
                <SelectContent className="z-50">
                  <SelectItem value="ALL_PROJECTS">🌐 All Active Projects ({activeProjectsList.length})</SelectItem>
                  {activeProjectsList.map((p) => (
                    <SelectItem key={p.project_code} value={p.project_code}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              className="h-9 gap-1.5 font-medium border-border"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </Button>

            <Button
              variant="default"
              size="sm"
              onClick={handleExportCSV}
              className="h-9 gap-1.5 font-medium shadow-sm"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </Button>
          </div>
        }
      />

      {/* Executive KPI Cards Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 px-6">
        <StatCard
          label="Total Project Elements"
          value={overallTotals.count.toLocaleString("en-IN")}
          hint={`${overallTotals.typeCount} Distinct Element Types`}
        />
        <StatCard
          label="Total Concrete Volume"
          value={`${overallTotals.concreteCum.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m³`}
          hint="Net precast concrete requirement"
        />
        <StatCard
          label="Total Steel Weight"
          value={`${overallTotals.steelTonne.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Tonne`}
          hint="Total reinforcement rebar & strands weight"
          accent="green"
        />
      </div>

      {/* Element Type Summary Cards Grid */}
      <Card className="border border-border shadow-sm bg-card">
        <CardHeader className="pb-3 border-b border-border bg-muted/20">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2 text-foreground">
                <Layers className="w-4 h-4 text-primary" />
                Element Type Summaries ({elementGroupSummaries.length})
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground mt-0.5">
                Click any card to load its detailed element breakdown in the table below.
              </CardDescription>
            </div>

            {selectedElementType !== "ALL_TYPES" && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedElementType("ALL_TYPES")}
                className="h-7 text-xs font-semibold border-border gap-1"
              >
                <Filter className="w-3 h-3 text-primary" />
                Filtered: <span className="font-bold text-primary underline">{selectedElementType}</span> (Show All)
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="p-4 sm:p-6">
          {isLoading ? (
            <div className="py-12 text-center text-muted-foreground text-sm font-medium">
              Loading element type cards...
            </div>
          ) : elementGroupSummaries.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground text-sm font-medium">
              No elements found for project <span className="font-bold text-foreground">{selectedProjectCode}</span>.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {elementGroupSummaries.map((group) => {
                const isSelected = selectedElementType === group.type;

                return (
                  <div
                    key={group.type}
                    onClick={() => {
                      if (isSelected) {
                        setSelectedElementType("ALL_TYPES");
                      } else {
                        setSelectedElementType(group.type);
                      }
                    }}
                    className={`relative cursor-pointer rounded-lg border p-4 transition-all duration-200 shadow-xs ${
                      isSelected
                        ? "border-primary bg-primary/5 ring-2 ring-primary/30 shadow-sm"
                        : "border-border bg-card hover:border-primary/50 hover:bg-muted/30"
                    }`}
                  >
                    {/* Header */}
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2">
                        <span className="p-1.5 rounded-md bg-muted text-primary">
                          <Box className="w-4 h-4" />
                        </span>
                        <h4 className="font-bold text-sm text-foreground truncate max-w-[160px]">
                          {group.type}
                        </h4>
                      </div>
                      <Badge variant={isSelected ? "default" : "secondary"} className="text-[10px] font-mono font-bold px-2 py-0.5">
                        {group.count} {group.count === 1 ? "Element" : "Elements"}
                      </Badge>
                    </div>

                    {/* Quantities */}
                    <div className="space-y-2 pt-2.5 border-t border-border">
                      {/* Concrete */}
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground font-medium">Concrete Volume:</span>
                        <span className="font-bold text-foreground font-mono">
                          {group.totalConcreteCum.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m³
                        </span>
                      </div>

                      {/* Steel */}
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground font-medium">Steel Weight:</span>
                        <span className="font-bold text-foreground font-mono">
                          {group.totalSteelTonne.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 3 })} Tonne
                        </span>
                      </div>
                    </div>

                    {/* Footer Action Indicator */}
                    <div className="mt-3 pt-2 border-t border-border flex items-center justify-between text-[11px] font-semibold text-primary">
                      <span>{isSelected ? "Filtered in Table" : "Click to View Details"}</span>
                      {isSelected ? <CheckCircle2 className="w-4 h-4 text-primary" /> : <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Detailed Element Quantity Ledger Table */}
      <Card className="border border-border shadow-sm bg-card">
        <CardHeader className="pb-3 border-b border-border bg-muted/20">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2 text-foreground">
                <FileSpreadsheet className="w-4 h-4 text-primary" />
                Detailed Element Breakdown Table
                <Badge variant="outline" className="ml-2 font-mono text-xs font-semibold text-foreground">
                  {filteredTotals.count} {filteredTotals.count === 1 ? "Item" : "Items"}
                </Badge>
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground mt-0.5">
                Itemized element breakdown displaying exact concrete volume (m³) and steel weight (Tonne).
              </CardDescription>
            </div>

            {/* Table Filters */}
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Search Bar */}
              <div className="relative w-full sm:w-[220px]">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                <Input
                  placeholder="Search Mark / Floor / Code..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-8 text-xs pl-8 border-border bg-card font-medium"
                />
              </div>

              {/* Element Type Selector */}
              <Select value={selectedElementType} onValueChange={setSelectedElementType}>
                <SelectTrigger className="h-8 text-xs font-semibold w-[160px] border-border bg-card">
                  <SelectValue placeholder="Element Type" />
                </SelectTrigger>
                <SelectContent className="z-50">
                  <SelectItem value="ALL_TYPES">All Element Types</SelectItem>
                  {elementGroupSummaries.map((g) => (
                    <SelectItem key={g.type} value={g.type}>
                      {g.type} ({g.count})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* Status Selector */}
              <Select value={selectedStatus} onValueChange={setSelectedStatus}>
                <SelectTrigger className="h-8 text-xs font-semibold w-[130px] border-border bg-card">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent className="z-50">
                  <SelectItem value="ALL_STATUS">All Statuses</SelectItem>
                  <SelectItem value="Planned">Planned</SelectItem>
                  <SelectItem value="In Production">In Production</SelectItem>
                  <SelectItem value="Casted">Casted</SelectItem>
                  <SelectItem value="Verified">Verified</SelectItem>
                  <SelectItem value="Erected">Erected</SelectItem>
                  <SelectItem value="Dispatched">Dispatched</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40 text-xs font-semibold uppercase tracking-wider">
                  <TableHead className="w-[50px] text-center">#</TableHead>
                  <TableHead className="w-[120px]">Project</TableHead>
                  <TableHead className="w-[150px]">Element Mark</TableHead>
                  <TableHead className="w-[160px]">Element Type</TableHead>
                  <TableHead className="w-[140px]">Sub Type</TableHead>
                  <TableHead className="w-[120px]">Floor / Level</TableHead>
                  <TableHead className="w-[90px] text-center">Grade</TableHead>
                  <TableHead className="w-[150px] text-right font-bold">
                    Concrete (m³)
                  </TableHead>
                  <TableHead className="w-[160px] text-right font-bold">
                    Steel (Tonne)
                  </TableHead>
                  <TableHead className="w-[120px] text-center">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-border/40 text-xs">
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={10} className="h-24 text-center text-muted-foreground font-medium">
                      Fetching project elements...
                    </TableCell>
                  </TableRow>
                ) : filteredLedgerElements.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={10} className="h-24 text-center text-muted-foreground font-medium">
                      No matching elements found. Try resetting filters.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredLedgerElements.map((el: any, idx: number) => {
                    const vol = getElementVolume(el);
                    const steelMT = getElementSteelMT(el);
                    const grade = el.concrete_grade || el.grade || "M50";
                    const pCode = el.project_code || selectedProjectCode;

                    return (
                      <TableRow key={el.id || idx} className="hover:bg-muted/30 transition-colors">
                        <TableCell className="text-center font-mono text-muted-foreground">{idx + 1}</TableCell>
                        <TableCell className="font-bold text-foreground font-mono">
                          <Badge variant="outline" className="text-[10px] font-mono font-bold bg-muted/40">
                            {pCode}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-bold text-foreground font-mono">
                          {el.mark || "UNNAMED"}
                        </TableCell>
                        <TableCell className="font-semibold text-primary">
                          {el.type || "Uncategorized"}
                        </TableCell>
                        <TableCell className="text-muted-foreground font-sans">
                          {el.sub_type || "-"}
                        </TableCell>
                        <TableCell className="text-foreground font-medium">
                          {el.floor || "-"}
                        </TableCell>
                        <TableCell className="text-center font-bold font-mono">
                          <Badge variant="outline" className="text-[10px] font-mono font-bold px-1.5 py-0.5 border-border">
                            {grade}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right font-mono font-bold text-foreground">
                          {vol.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m³
                        </TableCell>
                        <TableCell className="text-right font-mono font-bold text-foreground">
                          {steelMT.toLocaleString("en-IN", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} Tonne
                        </TableCell>
                        <TableCell className="text-center">
                          <StatusBadge status={el.status || "Planned"} />
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>

              {/* Standard Table Footer Totals */}
              {filteredLedgerElements.length > 0 && (
                <tfoot className="bg-muted/50 text-foreground font-mono font-bold text-xs border-t-2 border-border">
                  <TableRow>
                    <TableCell colSpan={7} className="px-4 py-3 font-sans uppercase tracking-wider text-right font-bold text-foreground">
                      Summary Totals ({filteredTotals.count} Elements):
                    </TableCell>
                    <TableCell className="text-right font-bold text-foreground text-sm font-mono">
                      {filteredTotals.concreteCum.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m³
                    </TableCell>
                    <TableCell className="text-right font-bold text-foreground text-sm font-mono">
                      {filteredTotals.steelTonne.toLocaleString("en-IN", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} Tonne
                    </TableCell>
                    <TableCell className="text-center text-muted-foreground font-sans text-[11px]">
                      FILTERED TOTAL
                    </TableCell>
                  </TableRow>
                </tfoot>
              )}
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
