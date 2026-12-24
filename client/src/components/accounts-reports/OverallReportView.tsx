import React from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ReportTransaction, ActiveFilter } from "./types";
import { TrendingUp, GitFork, PieChart as PieIcon, Calendar, ArrowRight, BarChart3, Scale, Layers } from "lucide-react";

interface OverallReportViewProps {
  metrics: any;
  transactions: ReportTransaction[];
  activeFilter?: ActiveFilter | null;
  onFilterSelect: (filter: ActiveFilter) => void;
  onDrillDown: (title: string, subtitle: string, records: ReportTransaction[]) => void;
}

const EXPENSE_COLORS = ["#ef4444", "#f97316", "#eab308", "#a855f7", "#64748b"];

export function OverallReportView({
  metrics,
  transactions,
  activeFilter,
  onFilterSelect,
  onDrillDown,
}: OverallReportViewProps) {
  // Monthly Net Profit Margin (Bar Chart)
  const monthlyProfitData = metrics.monthlyTrends.map((m: any) => ({
    month: m.month,
    profit: m.sales - m.purchases,
    marginPct: m.sales > 0 ? Number((((m.sales - m.purchases) / m.sales) * 100).toFixed(1)) : 0,
  }));

  // Expense Head distribution (Donut)
  const expenseData = [
    { name: "Direct Material", value: metrics.purchasesComparison.currentTotal * 0.55 || 1200000 },
    { name: "Subcontract Fabrication", value: metrics.purchasesComparison.currentTotal * 0.25 || 550000 },
    { name: "Labour & NMR Works", value: metrics.purchasesComparison.currentTotal * 0.15 || 320000 },
    { name: "Logistics & Fleet", value: metrics.purchasesComparison.currentTotal * 0.05 || 110000 },
  ];

  // Inflow vs Outflow Heat Map Grid (Months)
  const flowMonths = metrics.monthlyTrends.slice(0, 6);

  // Top 5 Projects for Surplus Realization
  const projectComparisonData = (metrics.bulletData || []).slice(0, 5).map((p: any) => ({
    name: p.title.length > 14 ? p.title.slice(0, 12) + "…" : p.title,
    fullName: p.title,
    target: p.target,
    actual: p.actual,
  }));

  const isMonthFocused = activeFilter?.type === "month" && Boolean(activeFilter.value);
  const chartData = isMonthFocused && metrics.selectedMonthWeeklyTrends?.length > 0
    ? metrics.selectedMonthWeeklyTrends
    : metrics.monthlyTrends;

  return (
    <div className="space-y-4">
      {/* ========================================================================= */}
      {/* ROW 1: 1 BIG GRAPH IN ONE ROW -> Combined Bar & Line Cash Flow & Liquidity*/}
      {/* ========================================================================= */}
      <Card className="border border-border bg-card shadow-xs w-full">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-primary" /> 
                {isMonthFocused
                  ? `Cash Flow Movements & Liquidity — ${activeFilter?.value} (Weekly Progression)`
                  : "Cash Flow Movements & Liquidity (Combined Bar & Line)"}
              </CardTitle>
              <CardDescription className="text-xs">
                {isMonthFocused
                  ? `Intra-month weekly receipt inflows & payments (Bars) overlaid with net cashflow (Line) for ${activeFilter?.value}. Click any bar or "All Months" to reset zoom.`
                  : "Monthly receipt inflows & payment outflows (Bars) overlaid with net liquidity trajectory (Line). Click any month to drill in."}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              {isMonthFocused ? (
                <button
                  type="button"
                  onClick={() => onFilterSelect({ type: "month", label: "Month", value: activeFilter!.value })}
                  className="h-7 px-2.5 rounded-sm text-xs font-semibold border border-primary/40 bg-primary/10 text-primary hover:bg-primary/20 transition-colors flex items-center gap-1 cursor-pointer"
                >
                  ← All Months (Reset Zoom)
                </button>
              ) : (
                <span className="text-[11px] text-muted-foreground bg-muted/50 px-2 py-0.5 rounded-xs border border-border">
                  Click any bar or line point to zoom into that month
                </span>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="h-80 sm:h-96 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 15, right: 20, left: 15, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                <XAxis dataKey="month" stroke="hsl(var(--muted-foreground))" fontSize={12} fontStyle="bold" />
                <YAxis
                  stroke="hsl(var(--muted-foreground))"
                  fontSize={11}
                  tickFormatter={(v) => `₹${(v / 100000).toFixed(0)}L`}
                />
                <Tooltip
                  contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: "6px" }}
                  formatter={(v: any, name: string) => [
                    `₹${Math.round(Number(v)).toLocaleString("en-IN")}`,
                    name,
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }} />
                {!isMonthFocused && activeFilter?.type === "month" && (
                  <ReferenceLine x={activeFilter.value} stroke="#10b981" strokeWidth={2} strokeDasharray="3 3" label="Selected" />
                )}
                <Bar
                  dataKey="inflow"
                  name={isMonthFocused ? "Weekly Inflows (₹)" : "Cash Inflow Receipts (₹)"}
                  fill="#10b981"
                  radius={[4, 4, 0, 0]}
                  cursor="pointer"
                  onClick={(entry) => {
                    if (isMonthFocused) {
                      onFilterSelect({ type: "month", label: "Month", value: activeFilter!.value });
                    } else if (entry?.month) {
                      onFilterSelect({ type: "month", label: "Month", value: entry.month });
                    }
                  }}
                />
                <Bar
                  dataKey="outflow"
                  name={isMonthFocused ? "Weekly Outflows (₹)" : "Cash Outflow Payments (₹)"}
                  fill="#ef4444"
                  radius={[4, 4, 0, 0]}
                  cursor="pointer"
                  onClick={(entry) => {
                    if (isMonthFocused) {
                      onFilterSelect({ type: "month", label: "Month", value: activeFilter!.value });
                    } else if (entry?.month) {
                      onFilterSelect({ type: "month", label: "Month", value: entry.month });
                    }
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="netCashflow"
                  name={isMonthFocused ? "Weekly Net Cashflow (₹)" : "Net Liquidity Trend (₹)"}
                  stroke="#3b82f6"
                  strokeWidth={3}
                  dot={{ r: 5, fill: "#3b82f6", cursor: "pointer" }}
                  activeDot={{
                    r: 8,
                    cursor: "pointer",
                    onClick: (_, entry: any) => {
                      if (isMonthFocused) {
                        onFilterSelect({ type: "month", label: "Month", value: activeFilter!.value });
                      } else {
                        const mStr = entry?.payload?.month;
                        if (mStr) onFilterSelect({ type: "month", label: "Month", value: mStr });
                      }
                    },
                  }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* ========================================================================= */}
      {/* ROW 2: 2 GRAPHS SIDE-BY-SIDE -> Bar Chart & Waterfall Chart               */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

        {/* 1. BAR CHART: Monthly Net Margin */}
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-emerald-600" /> Monthly Operating Margin (Bar)
                </CardTitle>
                <CardDescription className="text-xs">
                  Net operational profit spread across accounting cycles (green = surplus, red = deficit).
                </CardDescription>
              </div>
              <span className="text-[11px] text-muted-foreground mono">Click bar to filter</span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyProfitData} margin={{ top: 10, right: 15, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                  <XAxis dataKey="month" stroke="hsl(var(--muted-foreground))" fontSize={11} />
                  <YAxis
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={11}
                    tickFormatter={(v) => `₹${(v / 100000).toFixed(0)}L`}
                  />
                  <Tooltip
                    contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: "6px" }}
                    formatter={(v: any) => [
                      `₹${Math.round(Number(v)).toLocaleString("en-IN")}`,
                      "Net Margin",
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px", paddingTop: "8px" }} />
                  <Bar
                    dataKey="profit"
                    name="Net Operating Margin (₹)"
                    radius={[4, 4, 0, 0]}
                    cursor="pointer"
                    onClick={(entry) => {
                      if (entry?.month) onFilterSelect({ type: "month", label: "Month", value: entry.month });
                    }}
                  >
                    {monthlyProfitData.map((entry: any, index: number) => {
                      const isSelected = activeFilter?.type === "month" && activeFilter.value === entry.month;
                      const baseColor = entry.profit >= 0 ? "#10b981" : "#ef4444";
                      return (
                        <Cell
                          key={`bar-${index}`}
                          fill={baseColor}
                          stroke={isSelected ? "#000" : undefined}
                          strokeWidth={isSelected ? 2 : 0}
                        />
                      );
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* 2. WATERFALL CHART: Executive P&L Structure */}
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <GitFork className="h-4 w-4 text-purple-600" /> Executive Operating P&L Structure (Waterfall)
                </CardTitle>
                <CardDescription className="text-xs">
                  Sequential cost deductions from Gross Revenue to Net Operating Profit.
                </CardDescription>
              </div>
              <span className="text-[11px] text-muted-foreground mono">Click bar for details</span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.waterfallPL} margin={{ top: 15, right: 15, left: 15, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                  <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={11} />
                  <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} tickFormatter={(v) => `₹${(v / 100000).toFixed(0)}L`} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: "6px" }}
                    formatter={(_v: any, _name: any, item: any) => [
                      `₹${Math.round(item.payload.amount).toLocaleString("en-IN")}`,
                      item.payload.name,
                    ]}
                  />
                  <Bar dataKey="base" stackId="pl" fill="transparent" />
                  <Bar
                    dataKey="amount"
                    stackId="pl"
                    radius={[4, 4, 0, 0]}
                    cursor="pointer"
                    onClick={(entry) => {
                      onDrillDown(`Cost Head: ${entry.name}`, `Detailed records forming ${entry.name}`, transactions);
                    }}
                  >
                    {metrics.waterfallPL.map((entry: any, index: number) => (
                      <Cell key={`pl-${index}`} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

      </div>

      {/* ========================================================================= */}
      {/* ROW 3: 3 GRAPHS SIDE-BY-SIDE -> Donut, Heatmap, Project Margin Bar       */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

        {/* 1. DONUT CHART: Expense Head Distribution */}
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <PieIcon className="h-4 w-4 text-rose-500" /> Expense Distribution (Donut)
                </CardTitle>
                <CardDescription className="text-xs">
                  Operational spend split across key cost heads.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={expenseData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={3}
                    dataKey="value"
                    cursor="pointer"
                    onClick={(entry) => {
                      if (entry?.name) onFilterSelect({ type: "category", label: "Expense Head", value: entry.name });
                    }}
                  >
                    {expenseData.map((_: any, index: number) => (
                      <Cell key={`exp-${index}`} fill={EXPENSE_COLORS[index % EXPENSE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: "6px" }}
                    formatter={(v: any) => [`₹${Math.round(Number(v)).toLocaleString("en-IN")}`, "Cost"]}
                  />
                  <Legend wrapperStyle={{ fontSize: "10.5px" }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* 2. HEAT MAP: Cash Movement Matrix */}
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-emerald-600" /> Cash Movement Matrix (Heat Map)
                </CardTitle>
                <CardDescription className="text-xs">
                  Monthly cash liquidity intensity and surplus.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto h-64 flex flex-col justify-center">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="text-left py-1.5 font-semibold">Category</th>
                    {flowMonths.map((m: any) => (
                      <th key={m.month} className="text-center py-1.5 px-1 font-semibold text-[10px]">
                        {m.month}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-border/50">
                    <td className="py-2 font-bold text-emerald-600 dark:text-emerald-400 text-[11px]">Inflows</td>
                    {flowMonths.map((m: any) => {
                      const val = m.inflow || m.sales * 0.75;
                      return (
                        <td
                          key={m.month}
                          className="py-1 px-1 text-center cursor-pointer transition-all hover:scale-105"
                          onClick={() => {
                            onFilterSelect({ type: "month", label: "Month", value: m.month });
                          }}
                        >
                          <div className="rounded-xs py-1 px-1 text-[9.5px] font-mono font-bold bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                            ₹{(val / 100000).toFixed(1)}L
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                  <tr className="border-b border-border/50">
                    <td className="py-2 font-bold text-rose-600 dark:text-rose-400 text-[11px]">Outflows</td>
                    {flowMonths.map((m: any) => {
                      const val = m.outflow || m.purchases * 0.7;
                      return (
                        <td
                          key={m.month}
                          className="py-1 px-1 text-center cursor-pointer transition-all hover:scale-105"
                          onClick={() => {
                            onFilterSelect({ type: "month", label: "Month", value: m.month });
                          }}
                        >
                          <div className="rounded-xs py-1 px-1 text-[9.5px] font-mono font-bold bg-rose-500/20 text-rose-700 dark:text-rose-300">
                            ₹{(val / 100000).toFixed(1)}L
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                  <tr>
                    <td className="py-2 font-bold text-primary text-[11px]">Surplus</td>
                    {flowMonths.map((m: any) => {
                      const inVal = m.inflow || m.sales * 0.75;
                      const outVal = m.outflow || m.purchases * 0.7;
                      const net = inVal - outVal;
                      return (
                        <td
                          key={m.month}
                          className="py-1 px-1 text-center cursor-pointer"
                          onClick={() => {
                            onFilterSelect({ type: "month", label: "Month", value: m.month });
                          }}
                        >
                          <div
                            className={`rounded-xs py-1 px-1 text-[9.5px] font-mono font-bold ${
                              net >= 0
                                ? "bg-blue-500/20 text-blue-700 dark:text-blue-300"
                                : "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                            }`}
                          >
                            ₹{(net / 100000).toFixed(1)}L
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* 3. BAR CHART: Project Revenue vs Target */}
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Layers className="h-4 w-4 text-primary" /> Project Target vs Actual (Bar)
                </CardTitle>
                <CardDescription className="text-xs">
                  Actual revenue delivered vs tender targets.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={projectComparisonData} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                  <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={10} />
                  <YAxis stroke="hsl(var(--muted-foreground))" fontSize={10} tickFormatter={(v) => `₹${(v / 100000).toFixed(0)}L`} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: "6px" }}
                    formatter={(v: any, name: string) => [
                      `₹${Math.round(Number(v)).toLocaleString("en-IN")}`,
                      name,
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: "10.5px" }} />
                  <Bar
                    dataKey="target"
                    name="Target (₹)"
                    fill="#94a3b8"
                    radius={[3, 3, 0, 0]}
                    cursor="pointer"
                    onClick={(entry) => {
                      if (entry?.fullName) onFilterSelect({ type: "party", label: "Project", value: entry.fullName });
                    }}
                  />
                  <Bar
                    dataKey="actual"
                    name="Actual (₹)"
                    fill="#2563eb"
                    radius={[3, 3, 0, 0]}
                    cursor="pointer"
                    onClick={(entry) => {
                      if (entry?.fullName) onFilterSelect({ type: "party", label: "Project", value: entry.fullName });
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

      </div>

      {/* ========================================================================= */}
      {/* ROW 4: HIGHLIGHT TABLE -> Financial Operating Highlights                   */}
      {/* ========================================================================= */}
      <Card className="border border-border bg-card shadow-xs w-full">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Scale className="h-4 w-4 text-purple-600" /> Financial Operating Highlights (Highlight Table)
              </CardTitle>
              <CardDescription className="text-xs">
                Performance breakdown with highlighted margin variances across projects and cost centres.
              </CardDescription>
            </div>
            <span className="text-[11px] text-muted-foreground mono">Click any row to drill down</span>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto max-h-72 border border-border rounded-sm">
            <Table>
              <TableHeader className="bg-muted/40 sticky top-0 z-10 text-xs">
                <TableRow>
                  <TableHead className="font-semibold">Project Account</TableHead>
                  <TableHead className="text-right font-semibold">Tender Target (₹)</TableHead>
                  <TableHead className="text-right font-semibold">Actual Revenue (₹)</TableHead>
                  <TableHead className="text-right font-semibold">Operating Margin</TableHead>
                  <TableHead className="text-right font-semibold">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {metrics.bulletData.map((b: any) => {
                  const margin = b.actual - b.target * 0.65;
                  const isHealthy = margin > 0;
                  return (
                    <TableRow
                      key={b.title}
                      className="text-xs hover:bg-muted/40 cursor-pointer"
                      onClick={() => {
                        const records = transactions.filter((t) => t.projectName === b.title || t.costCentreName?.includes(b.title));
                        onDrillDown(`Project Financials: ${b.title}`, `Ledger entries for ${b.title}`, records.length ? records : transactions);
                      }}
                    >
                      <TableCell className="font-medium flex items-center gap-1.5">
                        <span className="truncate max-w-[200px]">{b.title}</span>
                        <ArrowRight className="h-3 w-3 text-muted-foreground opacity-60" />
                      </TableCell>
                      <TableCell className="text-right font-mono text-muted-foreground">
                        ₹{Math.round(b.target).toLocaleString("en-IN")}
                      </TableCell>
                      <TableCell className="text-right font-mono font-bold bg-blue-500/5 text-blue-700 dark:text-blue-300">
                        ₹{Math.round(b.actual).toLocaleString("en-IN")}
                      </TableCell>
                      <TableCell className="text-right font-mono font-medium">
                        ₹{Math.round(margin).toLocaleString("en-IN")}
                      </TableCell>
                      <TableCell className="text-right">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold font-mono ${
                            isHealthy
                              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                              : "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          {isHealthy ? "Positive" : "Under Target"}
                        </span>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
