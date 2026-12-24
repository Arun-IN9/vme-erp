import React, { useState } from "react";
import { CostCentreTreeNode, costCentreApi } from "@/lib/cost-centre-api";
import { DEFAULT_ACCOUNTING_HEADS } from "@/lib/precast-templates-data";
import { 
  BarChart3, 
  Layers, 
  Building2, 
  FileSpreadsheet, 
  ArrowRight, 
  Percent, 
  CheckCircle2 
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { exportRowsToExcel } from "@/lib/excel";

interface Props {
  tree: CostCentreTreeNode[];
}

export const CrossCentreAnalytics: React.FC<Props> = ({ tree }) => {
  const [selectedWOId, setSelectedWOId] = useState<string>(tree[0]?.id || "");
  const selectedWO = tree.find(t => t.id === selectedWOId) || tree[0];

  const transactions = costCentreApi.getTransactions();

  if (!selectedWO) {
    return <div className="p-6 text-center text-xs text-muted-foreground">No data available for comparative analytics.</div>;
  }

  const towers = selectedWO.children.filter(c => c.centre_type === "PROFIT_CENTRE");

  // Accounting heads aggregation
  const headSpendMap: Record<string, { name: string; category: string; amount: number; count: number }> = {};
  transactions
    .filter(t => t.cost_centre_path.startsWith(selectedWO.path) && t.transaction_type === "DEBIT")
    .forEach(t => {
      const headId = t.accounting_head_id || "unknown";
      if (!headSpendMap[headId]) {
        headSpendMap[headId] = {
          name: t.accounting_head_name || "Direct Expense",
          category: t.accounting_head_category || "GENERAL",
          amount: 0,
          count: 0
        };
      }
      headSpendMap[headId].amount += t.amount;
      headSpendMap[headId].count += 1;
    });

  const headList = Object.entries(headSpendMap).map(([id, data]) => ({
    id,
    ...data
  })).sort((a, b) => b.amount - a.amount);

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="bg-card p-4 rounded-lg border border-border flex items-center justify-between">
        <div className="flex items-center gap-3">
          <BarChart3 className="h-5 w-5 text-primary" />
          <div>
            <h3 className="font-bold text-sm text-foreground">Cross-Centre & Tower Benchmark Analytics</h3>
            <p className="text-xs text-muted-foreground">Side-by-side cost driver comparisons and accounting head ledger concentration.</p>
          </div>
        </div>

        <select
          value={selectedWO.id}
          onChange={e => setSelectedWOId(e.target.value)}
          className="h-8 px-2.5 text-xs font-bold rounded border border-border bg-background"
        >
          {tree.map(wo => (
            <option key={wo.id} value={wo.id}>
              [{wo.code}] {wo.name}
            </option>
          ))}
        </select>
      </div>

      {/* Side-by-Side Tower Comparative Cards */}
      <div className="space-y-3">
        <h4 className="text-xs font-bold text-foreground uppercase tracking-wider">
          Tower-by-Tower Structural Cost Benchmark
        </h4>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {towers.map(tower => {
            const tm = tower.metrics;
            const area = tower.quantity || 1;
            const costPerUnit = tm.total_expense > 0 ? Math.round(tm.total_expense / area) : 0;
            const revPerUnit = tm.total_revenue > 0 ? Math.round(tm.total_revenue / area) : 0;

            return (
              <div key={tower.id} className="bg-card border border-border rounded-lg p-5 space-y-4 shadow-sm">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <div>
                    <span className="font-mono text-xs font-bold text-primary">{tower.code}</span>
                    <h5 className="font-bold text-sm text-foreground">{tower.name}</h5>
                    <div className="text-[11px] text-muted-foreground">Built-up Metric: {area.toLocaleString()} m² precast structure</div>
                  </div>

                  <div className="text-right">
                    <div className="text-xs font-bold text-muted-foreground uppercase">Cost Intensity</div>
                    <div className="font-mono text-sm font-bold text-rose-600">₹ {costPerUnit.toLocaleString("en-IN")} / m²</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 bg-muted/30 rounded border border-border/50">
                    <span className="text-[10px] text-muted-foreground uppercase font-bold">Revenue Rate</span>
                    <div className="font-mono font-bold text-emerald-600 text-sm mt-0.5">₹ {revPerUnit.toLocaleString("en-IN")} / m²</div>
                  </div>

                  <div className="p-2.5 bg-muted/30 rounded border border-border/50">
                    <span className="text-[10px] text-muted-foreground uppercase font-bold">Net Margin Rate</span>
                    <div className="font-mono font-bold text-sky-600 text-sm mt-0.5">
                      ₹ {Math.round((tm.net_profit_loss) / area).toLocaleString("en-IN")} / m² ({tm.margin_percentage}%)
                    </div>
                  </div>
                </div>

                {/* Sub-stages drilldown */}
                <div className="space-y-1.5 pt-1">
                  <div className="text-[10px] uppercase font-bold text-muted-foreground">Stage Cost Share</div>
                  {tower.children.map(stg => (
                    <div key={stg.id} className="flex justify-between text-xs font-mono py-1 border-b border-border/40">
                      <span className="text-foreground font-sans">{stg.name}</span>
                      <span className="font-bold text-rose-600">₹ {stg.metrics.total_expense.toLocaleString("en-IN")}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Accounting Head Concentration Table */}
      <div className="bg-card border border-border rounded-lg overflow-hidden shadow-sm space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold text-foreground uppercase tracking-wider">
            Accounting Heads & Cost Element Ledger Aggregation
          </h4>
          <span className="text-xs text-muted-foreground">{headList.length} Active Heads Tagged</span>
        </div>

        <table className="w-full text-xs">
          <thead className="bg-muted/60 border-b border-border text-[10px] uppercase font-bold text-muted-foreground">
            <tr>
              <th className="py-2.5 px-3 text-left">Cost Element / Head</th>
              <th className="py-2.5 px-3 text-left">Category</th>
              <th className="py-2.5 px-3 text-center">Transactions</th>
              <th className="py-2.5 px-3 text-right">Total Debit Spent (₹)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {headList.map(h => (
              <tr key={h.id} className="hover:bg-muted/30 transition">
                <td className="py-2.5 px-3 font-semibold text-foreground">{h.name}</td>
                <td className="py-2.5 px-3">
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-muted text-muted-foreground">
                    {h.category.replace(/_/g, ' ')}
                  </span>
                </td>
                <td className="py-2.5 px-3 text-center font-mono">{h.count}</td>
                <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-600">
                  ₹ {h.amount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
