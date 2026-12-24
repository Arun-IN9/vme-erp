import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { projects, fmtINR } from "@/lib/mock";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, Filter, Briefcase } from "lucide-react";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";

export const Route = createFileRoute("/projects")({
  head: () => ({ meta: [{ title: "Projects · Precast ERP" }] }),
  component: ProjectsPage,
});

function ProjectsPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  const total = projects.reduce((s, p) => s + p.value, 0);

  const accessor = (p: any, key: string) => {
    if (key === "value") return fmtINR(p.value);
    return String((p as any)[key] || "");
  };

  const filteredProjects = useMemo(() => {
    const base = projects.filter((p) => {
      const matchStatus = statusFilter === "all" || p.status === statusFilter;
      const q = search.trim().toLowerCase();
      const matchSearch =
        !q ||
        [p.code, p.name, p.client, p.location]
          .filter(Boolean)
          .some((v) => v.toLowerCase().includes(q));
      return matchStatus && matchSearch;
    });
    return applyColumnFilters<any>(base as any, colState, accessor);
  }, [search, statusFilter, colState]);

  return (
    <div>
      <PageHeader title="Project Master" actions={<></>} />
      <div className="p-6 space-y-5">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <StatCard label="Total Projects" value={projects.length} />
          <StatCard label="Ongoing" value={projects.filter(p => p.status === "Ongoing").length} accent="accent" />
          <StatCard label="Tender" value={projects.filter(p => p.status === "Tender").length} />
          <StatCard label="Completed" value={projects.filter(p => p.status === "Completed").length} accent="green" />
          <StatCard label="Contract Value" value={fmtINR(total)} accent="accent" />
        </div>

        <div className="border border-border rounded-sm bg-card overflow-hidden shadow-xs">
          {/* Table Header Filter Toolbar */}
          <div className="px-4 py-3 border-b border-border bg-muted/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Briefcase className="h-4 w-4 text-primary" />
              <span className="font-semibold text-sm text-foreground">Projects List</span>
              <span className="text-xs text-muted-foreground">({filteredProjects.length} of {projects.length})</span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              <div className="relative w-full sm:w-64">
                <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                <Input
                  placeholder="Search code, name, client..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-8 pl-8 text-xs bg-background"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <Filter className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="h-8 w-36 text-xs bg-background">
                    <SelectValue placeholder="All Statuses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="Ongoing">Ongoing</SelectItem>
                    <SelectItem value="Awarded">Awarded</SelectItem>
                    <SelectItem value="Tender">Tender</SelectItem>
                    <SelectItem value="Completed">Completed</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/30 border-b border-border">
                <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                  <th className="text-left px-4 py-2.5">
                    <ColumnFilterHeader label="Code" columnKey="code" data={projects} accessor={accessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="text-left px-4 py-2.5">
                    <ColumnFilterHeader label="Project Name" columnKey="name" data={projects} accessor={accessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="text-left px-4 py-2.5">
                    <ColumnFilterHeader label="Client" columnKey="client" data={projects} accessor={accessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="text-left px-4 py-2.5">
                    <ColumnFilterHeader label="Location" columnKey="location" data={projects} accessor={accessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="text-right px-4 py-2.5">
                    <ColumnFilterHeader label="Contract Value" columnKey="value" data={projects} accessor={accessor} state={colState} onStateChange={setColState} className="justify-end" />
                  </th>
                  <th className="text-left px-4 py-2.5">
                    <ColumnFilterHeader label="Start" columnKey="start" data={projects} accessor={accessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="text-left px-4 py-2.5">
                    <ColumnFilterHeader label="End" columnKey="end" data={projects} accessor={accessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="text-left px-4 py-2.5">
                    <ColumnFilterHeader label="Status" columnKey="status" data={projects} accessor={accessor} state={colState} onStateChange={setColState} />
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredProjects.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-sm text-muted-foreground">
                      No projects found matching the filter criteria.
                    </td>
                  </tr>
                ) : (
                  filteredProjects.map(p => (
                    <tr key={p.code} className="border-b border-border/60 hover:bg-accent/5 transition-colors">
                      <td className="px-4 py-3 mono text-xs text-primary font-bold">{p.code}</td>
                      <td className="px-4 py-3 font-medium text-foreground">{p.name}</td>
                      <td className="px-4 py-3 text-muted-foreground">{p.client}</td>
                      <td className="px-4 py-3 text-muted-foreground">{p.location}</td>
                      <td className="px-4 py-3 text-right tabular font-semibold">{fmtINR(p.value)}</td>
                      <td className="px-4 py-3 mono text-xs text-muted-foreground">{p.start}</td>
                      <td className="px-4 py-3 mono text-xs text-muted-foreground">{p.end}</td>
                      <td className="px-4 py-3"><StatusBadge status={p.status} /></td>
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
