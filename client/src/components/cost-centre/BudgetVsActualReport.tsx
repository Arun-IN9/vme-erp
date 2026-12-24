import React, { useState } from "react";
import { CostCentreTreeNode, costCentreApi } from "@/lib/cost-centre-api";
import { 
  TrendingUp, 
  Search, 
  FileSpreadsheet, 
  CheckCircle2, 
  AlertTriangle, 
  ShieldAlert, 
  ArrowUpRight 
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { exportRowsToExcel } from "@/lib/excel";

interface Props {
  tree: CostCentreTreeNode[];
  onOpenRevisionModal: (node: any) => void;
}

export const BudgetVsActualReport: React.FC<Props> = ({
  tree,
  onOpenRevisionModal
}) => {
  const [levelFilter, setLevelFilter] = useState<string>("all");
  const [ragFilter, setRagFilter] = useState<string>("all");
  const [search, setSearch] = useState("");

  // Flatten tree into list for report table
  const flattenedList: CostCentreTreeNode[] = [];
  const traverse = (nodes: CostCentreTreeNode[]) => {
    nodes.forEach(n => {
      flattenedList.push(n);
      if (n.children && n.children.length > 0) traverse(n.children);
    });
  };
  traverse(tree);

  const filtered = flattenedList.filter(row => {
    if (levelFilter !== "all" && row.level.toString() !== levelFilter) return false;
    if (ragFilter !== "all" && row.metrics.rag_status !== ragFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return row.name.toLowerCase().includes(q) || row.code.toLowerCase().includes(q) || row.path.toLowerCase().includes(q);
    }
    return true;
  });

  const handleExport = () => {
    const exportData = filtered.map(r => ({
      "Cost Centre Code": r.code,
      "Name": r.name,
      "Level": `L${r.level}`,
      "Type": r.centre_type,
      "Base Budget (₹)": r.base_budget,
      "Revised Budget (₹)": r.revised_budget || r.base_budget,
      "Actual Spent (₹)": r.metrics.total_expense,
      "Variance Remaining (₹)": r.metrics.budget_variance,
      "Utilized %": `${r.metrics.spent_percentage}%`,
      "RAG Status": r.metrics.rag_status
    }));

    const columns = [
      { header: "Cost Centre Code", key: "Cost Centre Code" as const },
      { header: "Name", key: "Name" as const },
      { header: "Level", key: "Level" as const },
      { header: "Type", key: "Type" as const },
      { header: "Base Budget (₹)", key: "Base Budget (₹)" as const },
      { header: "Revised Budget (₹)", key: "Revised Budget (₹)" as const },
      { header: "Actual Spent (₹)", key: "Actual Spent (₹)" as const },
      { header: "Variance Remaining (₹)", key: "Variance Remaining (₹)" as const },
      { header: "Utilized %", key: "Utilized %" as const },
      { header: "RAG Status", key: "RAG Status" as const },
    ];

    exportRowsToExcel(exportData, columns, "Budget_vs_Actual_Variance_Report.xlsx");
  };

  return (
    <div className="space-y-4">
      {/* Filter Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 bg-card p-3 rounded-lg border border-border">
        <div className="flex items-center gap-3 flex-1 flex-wrap">
          <div className="relative max-w-xs">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search Cost Centre..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-8 h-8 text-xs w-[220px]"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-xs text-muted-foreground">Level:</span>
            <select
              value={levelFilter}
              onChange={e => setLevelFilter(e.target.value)}
              className="h-8 px-2 text-xs rounded border border-border bg-background"
            >
              <option value="all">All Levels</option>
              <option value="0">L0 - Work Order</option>
              <option value="1">L1 - Profit Centres / Towers</option>
              <option value="2">L2 - Stages</option>
              <option value="3">L3 - Leaf Elements</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-xs text-muted-foreground">Variance RAG:</span>
            <select
              value={ragFilter}
              onChange={e => setRagFilter(e.target.value)}
              className="h-8 px-2 text-xs rounded border border-border bg-background"
            >
              <option value="all">All Statuses</option>
              <option value="GREEN">Green (&lt;85% Spent)</option>
              <option value="AMBER">Amber (85% - 100% Spent)</option>
              <option value="RED">Red (&gt;100% Over Budget)</option>
            </select>
          </div>
        </div>

        <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs font-semibold" onClick={handleExport}>
          <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> Export Variance Matrix
        </Button>
      </div>

      {/* Variance Matrix Table */}
      <div className="bg-card border border-border rounded-lg overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/60 border-b border-border text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
              <tr>
                <th className="py-3 px-3">Cost Centre & Path</th>
                <th className="py-3 px-2 text-center">Level</th>
                <th className="py-3 px-3 text-right">Base Budget</th>
                <th className="py-3 px-3 text-right">Revised Budget</th>
                <th className="py-3 px-3 text-right">Actual Incurred</th>
                <th className="py-3 px-3 text-right">Variance Remaining</th>
                <th className="py-3 px-3 text-center">Utilized %</th>
                <th className="py-3 px-3 text-center">RAG Status</th>
                <th className="py-3 px-2 text-center w-[80px]">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-muted-foreground italic">
                    No cost centres matching current filter criteria.
                  </td>
                </tr>
              ) : (
                filtered.map(row => {
                  const m = row.metrics;
                  let ragBadge = "bg-emerald-50 text-emerald-700 border-emerald-200";
                  if (m.rag_status === "AMBER") ragBadge = "bg-amber-50 text-amber-700 border-amber-200";
                  if (m.rag_status === "RED") ragBadge = "bg-rose-50 text-rose-700 border-rose-200";

                  return (
                    <tr key={row.id} className="hover:bg-muted/40 transition">
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-foreground">{row.name}</div>
                        <div className="font-mono text-[10px] text-muted-foreground">{row.path}</div>
                      </td>

                      <td className="py-2.5 px-2 text-center">
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                          L{row.level}
                        </span>
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono text-muted-foreground">
                        ₹ {row.base_budget.toLocaleString("en-IN")}
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono font-bold text-foreground">
                        ₹ {(row.revised_budget || row.base_budget).toLocaleString("en-IN")}
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-600 dark:text-rose-400">
                        ₹ {m.total_expense.toLocaleString("en-IN")}
                      </td>

                      <td className={`py-2.5 px-3 text-right font-mono font-bold ${
                        m.budget_variance >= 0 ? "text-emerald-600" : "text-rose-600"
                      }`}>
                        {m.budget_variance >= 0 ? `₹ ${m.budget_variance.toLocaleString("en-IN")}` : `- ₹ ${Math.abs(m.budget_variance).toLocaleString("en-IN")}`}
                      </td>

                      <td className="py-2.5 px-3 text-center">
                        <div className="flex flex-col items-center gap-1">
                          <span className="font-mono font-bold text-[11px] text-foreground">{m.spent_percentage}%</span>
                          <div className="w-16 bg-muted rounded-full h-1.5 overflow-hidden">
                            <div 
                              className={`h-full ${m.rag_status === "RED" ? "bg-rose-500" : m.rag_status === "AMBER" ? "bg-amber-500" : "bg-emerald-500"}`} 
                              style={{ width: `${Math.min(m.spent_percentage, 100)}%` }} 
                            />
                          </div>
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${ragBadge}`}>
                          {m.rag_status}
                        </span>
                      </td>

                      <td className="py-2.5 px-2 text-center">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-1.5 text-xs text-primary hover:bg-primary/10"
                          onClick={() => onOpenRevisionModal(row)}
                          title="Revise Budget"
                        >
                          Revise
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
