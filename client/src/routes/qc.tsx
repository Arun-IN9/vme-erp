import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { qcInspections } from "@/lib/mock";
import { Search, Filter, ShieldCheck } from "lucide-react";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";

export const Route = createFileRoute("/qc")({
  head: () => ({ meta: [{ title: "Quality Control · Precast ERP" }] }),
  component: QCPage,
});

function QCPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  const qcAccessor = (q: (typeof qcInspections)[0], key: string) => String((q as any)[key] || "");

  const filteredInspections = useMemo(() => {
    const base = qcInspections.filter((q) => {
      const matchStatus = statusFilter === "all" || q.status === statusFilter;
      const matchType = typeFilter === "all" || q.type === typeFilter;
      const query = search.trim().toLowerCase();
      const matchSearch =
        !query ||
        [q.id, q.element, q.type, q.inspector, q.date]
          .filter(Boolean)
          .some((v) => v.toLowerCase().includes(query));
      return matchStatus && matchType && matchSearch;
    });
    return applyColumnFilters(base, colState, qcAccessor);
  }, [search, statusFilter, typeFilter, colState]);

  return (
    <div>
      <PageHeader title="Quality Control" />
      <div className="p-6 space-y-5">
        <div className="grid md:grid-cols-4 gap-3">
          <StatCard label="Inspections Today" value={qcInspections.length} />
          <StatCard label="Approved" value={qcInspections.filter(q => q.status === "Approved").length} accent="green" />
          <StatCard label="Rejected" value={qcInspections.filter(q => q.status === "Rejected").length} accent="destructive" />
          <StatCard label="Pending" value={qcInspections.filter(q => q.status === "Pending").length} accent="accent" />
        </div>
        <Tabs defaultValue="log">
          <TabsList>
            <TabsTrigger value="log">Inspection Log</TabsTrigger>
            <TabsTrigger value="pre">Pre-Pour Checklist</TabsTrigger>
            <TabsTrigger value="post">Post-Pour Checklist</TabsTrigger>
          </TabsList>
          <TabsContent value="log" className="mt-3">
            <div className="border border-border rounded-sm bg-card overflow-hidden shadow-xs">
              {/* Table Header Filter Toolbar */}
              <div className="px-4 py-3 border-b border-border bg-muted/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  <span className="font-semibold text-sm text-foreground">QC Inspection Records</span>
                  <span className="text-xs text-muted-foreground">({filteredInspections.length} of {qcInspections.length})</span>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                  <div className="relative w-full sm:w-56">
                    <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                    <Input
                      placeholder="Search QC ID, element, inspector..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="h-8 pl-8 text-xs bg-background"
                    />
                  </div>

                  <Select value={typeFilter} onValueChange={setTypeFilter}>
                    <SelectTrigger className="h-8 w-32 text-xs bg-background">
                      <SelectValue placeholder="All Types" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Types</SelectItem>
                      <SelectItem value="Pre-Pour">Pre-Pour</SelectItem>
                      <SelectItem value="Post-Pour">Post-Pour</SelectItem>
                    </SelectContent>
                  </Select>

                  <div className="flex items-center gap-1.5">
                    <Filter className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <Select value={statusFilter} onValueChange={setStatusFilter}>
                      <SelectTrigger className="h-8 w-32 text-xs bg-background">
                        <SelectValue placeholder="All Statuses" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Statuses</SelectItem>
                        <SelectItem value="Approved">Approved</SelectItem>
                        <SelectItem value="Rejected">Rejected</SelectItem>
                        <SelectItem value="Pending">Pending</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-muted/30 border-b border-border">
                    <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                      <th className="px-4 py-2.5">
                        <ColumnFilterHeader label="QC ID" columnKey="id" data={qcInspections} accessor={qcAccessor} state={colState} onStateChange={setColState} />
                      </th>
                      <th className="px-4 py-2.5">
                        <ColumnFilterHeader label="Element" columnKey="element" data={qcInspections} accessor={qcAccessor} state={colState} onStateChange={setColState} />
                      </th>
                      <th className="px-4 py-2.5">
                        <ColumnFilterHeader label="Type" columnKey="type" data={qcInspections} accessor={qcAccessor} state={colState} onStateChange={setColState} />
                      </th>
                      <th className="px-4 py-2.5">
                        <ColumnFilterHeader label="Inspector" columnKey="inspector" data={qcInspections} accessor={qcAccessor} state={colState} onStateChange={setColState} />
                      </th>
                      <th className="px-4 py-2.5">
                        <ColumnFilterHeader label="Date" columnKey="date" data={qcInspections} accessor={qcAccessor} state={colState} onStateChange={setColState} />
                      </th>
                      <th className="px-4 py-2.5">
                        <ColumnFilterHeader label="Status" columnKey="status" data={qcInspections} accessor={qcAccessor} state={colState} onStateChange={setColState} />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredInspections.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-sm text-muted-foreground">
                          No inspections found matching the filter criteria.
                        </td>
                      </tr>
                    ) : (
                      filteredInspections.map((q) => (
                        <tr key={q.id} className="border-b border-border/60 hover:bg-accent/5 transition-colors">
                          <td className="px-4 py-2.5 mono font-semibold text-primary">{q.id}</td>
                          <td className="px-4 py-2.5 mono text-xs font-medium text-foreground">{q.element}</td>
                          <td className="px-4 py-2.5 text-xs">{q.type}</td>
                          <td className="px-4 py-2.5 text-xs text-muted-foreground">{q.inspector}</td>
                          <td className="px-4 py-2.5 mono text-xs text-muted-foreground">{q.date}</td>
                          <td className="px-4 py-2.5"><StatusBadge status={q.status} /></td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </TabsContent>
          <TabsContent value="pre" className="mt-3">
            <Checklist items={["Rebar diameter & spacing", "Rebar cover verified", "Insert positions & count", "Sleeve / pipe alignment", "Mould dimensions verified", "Surface release agent applied", "Embedded items installed"]} />
          </TabsContent>
          <TabsContent value="post" className="mt-3">
            <Checklist items={["Surface finish (Class A/B/C)", "Dimensional check ±3mm", "Cube test sample collected", "Cube test 7-day strength", "Cube test 28-day strength", "Curing log complete", "Quality remarks"]} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

function Checklist({ items }: { items: string[] }) {
  return (
    <div className="border border-border rounded-sm bg-card p-5 max-w-2xl shadow-xs">
      <div className="space-y-2.5">
        {items.map((it, i) => (
          <label key={i} className="flex items-start gap-3 px-3 py-2 rounded-sm border border-border bg-background hover:border-primary/50 cursor-pointer transition-colors">
            <Checkbox defaultChecked={i < 2} className="mt-0.5" />
            <span className="text-sm">{it}</span>
          </label>
        ))}
      </div>
      <div className="flex gap-2 mt-5">
        <button className="h-9 px-4 rounded-sm bg-[color:var(--status-green)] text-white text-sm font-medium hover:opacity-90 transition-opacity">Approve</button>
        <button className="h-9 px-4 rounded-sm bg-destructive text-destructive-foreground text-sm font-medium hover:opacity-90 transition-opacity">Reject</button>
      </div>
    </div>
  );
}
