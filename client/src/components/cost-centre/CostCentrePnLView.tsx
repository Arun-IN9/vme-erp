import React, { useState } from "react";
import { 
  CostCentreTreeNode, 
  CostLedgerTransaction, 
  costCentreApi 
} from "@/lib/cost-centre-api";
import { 
  TrendingUp, 
  DollarSign, 
  PieChart, 
  Building2, 
  Layers, 
  Percent, 
  ArrowUpRight, 
  ArrowDownRight, 
  FileSpreadsheet, 
  CheckCircle2, 
  AlertTriangle 
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { exportRowsToExcel } from "@/lib/excel";

interface Props {
  tree: CostCentreTreeNode[];
  onSelectNodeForLedger: (nodeId: string) => void;
}

export const CostCentrePnLView: React.FC<Props> = ({
  tree,
  onSelectNodeForLedger
}) => {
  const [selectedWOId, setSelectedWOId] = useState<string>(tree[0]?.id || "");
  const selectedWO = tree.find(t => t.id === selectedWOId) || tree[0];

  const allTransactions = costCentreApi.getTransactions();

  if (!selectedWO) {
    return (
      <div className="py-12 text-center text-muted-foreground text-xs">
        No Work Order data available for P&L analysis.
      </div>
    );
  }

  const m = selectedWO.metrics;
  const towers = selectedWO.children.filter(c => c.centre_type === "PROFIT_CENTRE");
  const pools = selectedWO.children.filter(c => c.is_allocation_pool);

  // Group transactions for this Work Order by Accounting Head Category
  const woTransactions = allTransactions.filter(t => t.cost_centre_path.startsWith(selectedWO.path));
  
  const categorySpendMap: Record<string, number> = {};
  let totalCatSpend = 0;
  woTransactions.forEach(t => {
    if (t.transaction_type === "DEBIT") {
      const cat = t.accounting_head_category || "OTHER_EXPENSES";
      categorySpendMap[cat] = (categorySpendMap[cat] || 0) + t.amount;
      totalCatSpend += t.amount;
    }
  });

  const categories = Object.entries(categorySpendMap).map(([cat, amount]) => ({
    category: cat,
    amount,
    percentage: totalCatSpend > 0 ? Math.round((amount / totalCatSpend) * 1000) / 10 : 0
  })).sort((a, b) => b.amount - a.amount);

  const handleExportPnL = () => {
    const exportRows = towers.map(t => {
      const tm = t.metrics;
      return {
        "Tower / Profit Centre": t.name,
        "Code": t.code,
        "RA Revenue (₹)": tm.total_revenue,
        "Total Expenses (₹)": tm.total_expense,
        "Net Profit / Loss (₹)": tm.net_profit_loss,
        "Profit Margin (%)": `${tm.margin_percentage}%`,
        "Approved Budget (₹)": tm.total_budget,
        "Budget Spent (%)": `${tm.spent_percentage}%`
      };
    });

    const columns = [
      { header: "Tower / Profit Centre", key: "Tower / Profit Centre" as const },
      { header: "Code", key: "Code" as const },
      { header: "RA Revenue (₹)", key: "RA Revenue (₹)" as const },
      { header: "Total Expenses (₹)", key: "Total Expenses (₹)" as const },
      { header: "Net Profit / Loss (₹)", key: "Net Profit / Loss (₹)" as const },
      { header: "Profit Margin (%)", key: "Profit Margin (%)" as const },
      { header: "Approved Budget (₹)", key: "Approved Budget (₹)" as const },
      { header: "Budget Spent (%)", key: "Budget Spent (%)" as const },
    ];

    exportRowsToExcel(exportRows, columns, `PnL_Report_${selectedWO.code}.xlsx`);
  };

  return (
    <div className="space-y-6">
      {/* Top Work Order Selector & Export */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-card p-3 rounded-lg border border-border">
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-muted-foreground">Work Order:</span>
          <select
            value={selectedWO.id}
            onChange={e => setSelectedWOId(e.target.value)}
            className="h-8 px-2.5 text-xs font-bold rounded border border-border bg-background text-foreground"
          >
            {tree.map(wo => (
              <option key={wo.id} value={wo.id}>
                [{wo.code}] {wo.name}
              </option>
            ))}
          </select>
        </div>

        <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs font-semibold" onClick={handleExportPnL}>
          <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> Export P&L Excel
        </Button>
      </div>

      {/* KPI Headline Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* Total RA Invoiced Revenue */}
        <div className="p-4 bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 rounded-lg shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <span>RA Invoiced Revenue</span>
            <DollarSign className="h-4 w-4" />
          </div>
          <div className="text-xl font-bold font-mono text-emerald-800 dark:text-emerald-200 mt-2">
            ₹ {m.total_revenue.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1">
            Client Progress Billing & Advances
          </div>
        </div>

        {/* Total Incurred Cost */}
        <div className="p-4 bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800 rounded-lg shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">
            <span>Executed Costs Spent</span>
            <ArrowDownRight className="h-4 w-4" />
          </div>
          <div className="text-xl font-bold font-mono text-rose-800 dark:text-rose-200 mt-2">
            ₹ {m.total_expense.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">
            Yard + Logistics + Site Costs
          </div>
        </div>

        {/* Net Profit & Margin */}
        <div className={`p-4 rounded-lg border shadow-sm ${
          m.net_profit_loss >= 0 
            ? "bg-sky-50/50 dark:bg-sky-950/20 border-sky-200 dark:border-sky-800" 
            : "bg-rose-50/50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800"
        }`}>
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400">
            <span>Net Gross Margin</span>
            <Percent className="h-4 w-4" />
          </div>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-xl font-bold font-mono text-sky-900 dark:text-sky-200">
              ₹ {m.net_profit_loss.toLocaleString("en-IN")}
            </span>
            <span className={`text-xs font-bold px-1.5 py-0.5 rounded ${m.margin_percentage >= 20 ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
              {m.margin_percentage}%
            </span>
          </div>
          <div className="text-[11px] text-sky-600 dark:text-sky-400 mt-1">
            {m.net_profit_loss >= 0 ? "Positive Project Return" : "Operating at Deficit"}
          </div>
        </div>

        {/* Project Budget Variance */}
        <div className="p-4 bg-muted/40 border border-border rounded-lg shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-muted-foreground">
            <span>Approved Budget</span>
            <Building2 className="h-4 w-4" />
          </div>
          <div className="text-xl font-bold font-mono text-foreground mt-2">
            ₹ {m.total_budget.toLocaleString("en-IN")}
          </div>
          <div className="text-[11px] text-muted-foreground mt-1 flex items-center gap-1 font-mono">
            {m.spent_percentage}% Utilized • ₹ {m.budget_variance.toLocaleString("en-IN")} Left
          </div>
        </div>
      </div>

      {/* Level 1 Tower-by-Tower Profitability Matrix */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
            <Building2 className="h-4 w-4 text-primary" />
            Tower / Profit Centre Performance Breakdown (Level 1)
          </h3>
          <span className="text-xs text-muted-foreground">{towers.length} Profit Centres Active</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {towers.map(t => {
            const tm = t.metrics;
            const stages = t.children;

            return (
              <div key={t.id} className="bg-card border border-border rounded-lg p-5 shadow-sm space-y-4">
                <div className="flex items-start justify-between border-b border-border pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                        {t.code}
                      </span>
                      <h4 className="font-bold text-sm text-foreground">{t.name}</h4>
                    </div>
                    {t.description && (
                      <p className="text-[11px] text-muted-foreground mt-0.5">{t.description}</p>
                    )}
                  </div>

                  <div className="text-right">
                    <div className={`font-mono text-sm font-bold ${tm.net_profit_loss >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                      ₹ {tm.net_profit_loss.toLocaleString("en-IN")}
                    </div>
                    <span className="text-[10px] font-bold text-muted-foreground">
                      Margin: {tm.margin_percentage}%
                    </span>
                  </div>
                </div>

                {/* Performance Metrics Grid */}
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="bg-muted/30 p-2 rounded">
                    <div className="text-[10px] text-muted-foreground uppercase font-semibold">RA Revenue</div>
                    <div className="font-mono font-bold text-emerald-600 mt-0.5">₹ {tm.total_revenue.toLocaleString("en-IN")}</div>
                  </div>
                  <div className="bg-muted/30 p-2 rounded">
                    <div className="text-[10px] text-muted-foreground uppercase font-semibold">Executed Cost</div>
                    <div className="font-mono font-bold text-rose-600 mt-0.5">₹ {tm.total_expense.toLocaleString("en-IN")}</div>
                  </div>
                  <div className="bg-muted/30 p-2 rounded">
                    <div className="text-[10px] text-muted-foreground uppercase font-semibold">Budget (₹)</div>
                    <div className="font-mono font-bold text-foreground mt-0.5">₹ {tm.total_budget.toLocaleString("en-IN")}</div>
                  </div>
                </div>

                {/* Functional Stages Breakdown under this Tower */}
                <div className="space-y-2 pt-1">
                  <div className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                    Functional Stages Cost Drill-down
                  </div>

                  <div className="space-y-2">
                    {stages.map(stg => {
                      const sm = stg.metrics;
                      const stageShareOfTower = tm.total_expense > 0 ? Math.round((sm.total_expense / tm.total_expense) * 100) : 0;

                      return (
                        <div key={stg.id} className="p-2 bg-muted/20 border border-border/60 rounded-md text-xs space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-medium text-foreground">{stg.name}</span>
                            <span className="font-mono font-bold text-rose-600">
                              ₹ {sm.total_expense.toLocaleString("en-IN")} ({stageShareOfTower}%)
                            </span>
                          </div>

                          <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
                            <div className="bg-primary h-full" style={{ width: `${Math.min(stageShareOfTower, 100)}%` }} />
                          </div>

                          <div className="flex justify-between text-[10px] text-muted-foreground">
                            <span>Budget: ₹ {sm.total_budget.toLocaleString("en-IN")}</span>
                            <span className="font-semibold">{sm.spent_percentage}% Spent</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 flex justify-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs text-sky-600 hover:text-sky-700 hover:bg-sky-50"
                    onClick={() => onSelectNodeForLedger(t.id)}
                  >
                    View Tower Ledger Transactions →
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Accounting Head / Cost Element Category Breakdown */}
      <div className="bg-card border border-border rounded-lg p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
            <PieChart className="h-4 w-4 text-primary" />
            Cost Elements & Accounting Categories Distribution
          </h3>
          <span className="text-xs font-mono font-bold text-foreground">
            Total Spend: ₹ {totalCatSpend.toLocaleString("en-IN")}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {categories.map(c => (
            <div key={c.category} className="p-3 bg-muted/30 border border-border rounded-lg space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-foreground">{c.category.replace(/_/g, ' ')}</span>
                <span className="font-mono font-bold text-rose-600">
                  ₹ {c.amount.toLocaleString("en-IN")} ({c.percentage}%)
                </span>
              </div>
              <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                <div className="bg-primary h-full" style={{ width: `${Math.min(c.percentage, 100)}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
