import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { fmtINR } from "@/lib/mock";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FileText, Receipt, Search, Filter } from "lucide-react";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";

export const Route = createFileRoute("/client-billing")({
  head: () => ({ meta: [{ title: "Client Billing · Precast ERP" }] }),
  component: ClientBillingPage,
});

function ClientBillingPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  const bills = [
    { ra: "RA-042", project: "PR-2401", type: "Production", elements: 38, gross: 18400000, prev: 142000000, status: "Approved", date: "2025-11-06" },
    { ra: "RA-041", project: "PR-2310", type: "Erection", elements: 24, gross: 11200000, prev: 86000000, status: "Approved", date: "2025-10-30" },
    { ra: "RA-040", project: "PR-2402", type: "Dispatch", elements: 18, gross: 6800000, prev: 22000000, status: "In Production", date: "2025-10-25" },
    { ra: "RA-039", project: "PR-2401", type: "Production", elements: 42, gross: 19600000, prev: 122400000, status: "Approved", date: "2025-10-18" },
  ];

  const billAccessor = (b: (typeof bills)[0], key: string) => {
    if (key === "elements") return String(b.elements);
    if (key === "gross") return fmtINR(b.gross);
    if (key === "cumulative") return fmtINR(b.prev + b.gross);
    return String((b as any)[key] || "");
  };

  const filteredBills = useMemo(() => {
    const base = bills.filter((b) => {
      const matchStatus = statusFilter === "all" || b.status === statusFilter;
      const q = search.trim().toLowerCase();
      const matchSearch =
        !q ||
        [b.ra, b.project, b.type, b.date]
          .filter(Boolean)
          .some((v) => v.toLowerCase().includes(q));
      return matchStatus && matchSearch;
    });

    return applyColumnFilters(base, colState, billAccessor);
  }, [bills, search, statusFilter, colState]);

  return (
    <div>
      <PageHeader title="Client Billing — Running Account" />
      <div className="p-6 space-y-5">
        <div className="grid md:grid-cols-4 gap-3">
          <StatCard label="Billed YTD" value={fmtINR(184_200_000)} accent="accent" />
          <StatCard label="Collected" value={fmtINR(162_400_000)} accent="green" />
          <StatCard label="Outstanding" value={fmtINR(21_800_000)} />
          <StatCard label="Pending RAs" value={1} accent="destructive" />
        </div>

        <div className="border border-border rounded-sm bg-card overflow-hidden shadow-xs">
          {/* Table Header Filter Toolbar */}
          <div className="px-4 py-3 border-b border-border bg-muted/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Receipt className="h-4 w-4 text-primary" />
              <span className="font-semibold text-sm text-foreground">Running Account Bills</span>
              <span className="text-xs text-muted-foreground">({filteredBills.length} of {bills.length})</span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              <div className="relative w-full sm:w-56">
                <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                <Input
                  placeholder="Search RA #, project, type..."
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
                    <SelectItem value="Approved">Approved</SelectItem>
                    <SelectItem value="In Production">In Production</SelectItem>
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
                    <ColumnFilterHeader label="RA #" columnKey="ra" data={bills} accessor={billAccessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="px-4 py-2.5">
                    <ColumnFilterHeader label="Date" columnKey="date" data={bills} accessor={billAccessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="px-4 py-2.5">
                    <ColumnFilterHeader label="Project" columnKey="project" data={bills} accessor={billAccessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="px-4 py-2.5">
                    <ColumnFilterHeader label="Type" columnKey="type" data={bills} accessor={billAccessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="px-4 py-2.5 text-right">
                    <ColumnFilterHeader label="Elements" columnKey="elements" data={bills} accessor={billAccessor} state={colState} onStateChange={setColState} className="justify-end" />
                  </th>
                  <th className="px-4 py-2.5 text-right">
                    <ColumnFilterHeader label="This Bill" columnKey="gross" data={bills} accessor={billAccessor} state={colState} onStateChange={setColState} className="justify-end" />
                  </th>
                  <th className="px-4 py-2.5 text-right">
                    <ColumnFilterHeader label="Cumulative" columnKey="cumulative" data={bills} accessor={billAccessor} state={colState} onStateChange={setColState} className="justify-end" />
                  </th>
                  <th className="px-4 py-2.5">
                    <ColumnFilterHeader label="Status" columnKey="status" data={bills} accessor={billAccessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="px-4 py-2.5">Docs</th>
                </tr>
              </thead>
              <tbody>
                {filteredBills.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-sm text-muted-foreground">
                      No RA bills found matching the filter criteria.
                    </td>
                  </tr>
                ) : (
                  filteredBills.map((b) => (
                    <tr key={b.ra} className="border-b border-border/60 hover:bg-accent/5 transition-colors">
                      <td className="px-4 py-3 mono font-bold text-primary">{b.ra}</td>
                      <td className="px-4 py-3 mono text-xs text-muted-foreground">{b.date}</td>
                      <td className="px-4 py-3 mono text-xs font-semibold text-foreground">{b.project}</td>
                      <td className="px-4 py-3 text-xs">{b.type}</td>
                      <td className="px-4 py-3 text-right tabular font-bold">{b.elements}</td>
                      <td className="px-4 py-3 text-right tabular font-semibold text-foreground">{fmtINR(b.gross)}</td>
                      <td className="px-4 py-3 text-right tabular text-muted-foreground font-mono text-xs">{fmtINR(b.prev + b.gross)}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={b.status} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1 text-xs text-primary mono">
                          <FileText className="h-3.5 w-3.5" /> 6 attached
                        </div>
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
