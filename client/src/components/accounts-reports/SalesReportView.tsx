import React from "react";
import {
  ResponsiveContainer,
  LineChart,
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
  ComposedChart,
  ReferenceLine,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { ReportTransaction, ActiveFilter } from "./types";
import { TrendingUp, Users, PieChart as PieIcon, Layers, Target, Activity, GitFork } from "lucide-react";

interface SalesReportViewProps {
  metrics: any;
  transactions: ReportTransaction[];
  activeFilter?: ActiveFilter | null;
  onFilterSelect: (filter: ActiveFilter) => void;
  onDrillDown: (title: string, subtitle: string, records: ReportTransaction[]) => void;
}

const COLORS = ["#2563eb", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#06b6d4", "#64748b"];

export function SalesReportView({
  metrics,
  transactions,
  activeFilter,
  onFilterSelect,
  onDrillDown,
}: SalesReportViewProps) {
  const salesDocs = transactions.filter((t) => t.docType === "Sales Invoice" || t.docType === "RA Bill");

  // Stacked Bar Data
  const customerBreakdown = metrics.topCustomers.slice(0, 5).map((c: any) => {
    const taxable = c.amount * 0.85;
    const tax = c.amount * 0.15;
    return {
      name: c.name.length > 14 ? c.name.slice(0, 12) + "…" : c.name,
      fullName: c.name,
      taxable,
      tax,
      total: c.amount,
    };
  });

  // Donut Share
  const projectDonut = metrics.topCustomers.slice(0, 6).map((c: any) => ({
    name: c.name,
    value: c.amount,
  }));

  const isMonthFocused = activeFilter?.type === "month" && Boolean(activeFilter.value);
  const chartData = isMonthFocused && metrics.selectedMonthWeeklyTrends?.length > 0
    ? metrics.selectedMonthWeeklyTrends
    : metrics.monthlyTrends;

  return (
    <div className="space-y-4">
      {/* ========================================================================= */}
      {/* ROW 1: 1 BIG GRAPH IN ONE ROW -> Combined Bar & Line Sales Growth Trend  */}
      {/* ========================================================================= */}
      <Card className="border border-border bg-card shadow-xs w-full">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-primary" /> 
                {isMonthFocused 
                  ? `Sales Revenue & Billing — ${activeFilter?.value} (Weekly Progression)`
                  : "Sales Revenue & Growth Trend (Combined Bar & Line)"}
              </CardTitle>
              <CardDescription className="text-xs">
                {isMonthFocused
                  ? `Intra-month weekly client billing (Bar) and run-rate progression (Line) for ${activeFilter?.value}. Click any bar or "All Months" to reset zoom.`
                  : "Monthly certified client sales billing (Bar) combined with revenue run-rate trajectory (Line). Click any month to drill in."}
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
                  dataKey="sales"
                  name={isMonthFocused ? "Weekly Certified Sales (₹)" : "Monthly Certified Sales (₹)"}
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
                >
                  {chartData.map((m: any, index: number) => {
                    const isSelected = !isMonthFocused && activeFilter?.type === "month" && activeFilter.value === m.month;
                    return (
                      <Cell
                        key={`cell-${index}`}
                        fill={isMonthFocused ? (index % 2 === 0 ? "#059669" : "#10b981") : (isSelected ? "#047857" : "#10b981")}
                        stroke={isSelected ? "#000" : undefined}
                        strokeWidth={isSelected ? 2 : 0}
                      />
                    );
                  })}
                </Bar>
                <Line
                  type="monotone"
                  dataKey="trendSales"
                  name={isMonthFocused ? "Cumulative Run-Rate (₹)" : "Revenue Run-Rate Trajectory (₹)"}
                  stroke="#6366f1"
                  strokeWidth={3}
                  dot={{ r: 5, fill: "#6366f1", cursor: "pointer" }}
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

        {/* 1. BAR CHART: Revenue by Client */}
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Users className="h-4 w-4 text-blue-600" /> Revenue by Client (Bar)
                </CardTitle>
                <CardDescription className="text-xs">
                  Commercial sales volume grouped by client entity.
                </CardDescription>
              </div>
              <span className="text-[11px] text-muted-foreground mono">Click bar to filter</span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.topCustomers} layout="vertical" margin={{ top: 10, right: 20, left: 15, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" />
                  <XAxis
                    type="number"
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={11}
                    tickFormatter={(v) => `₹${(v / 100000).toFixed(0)}L`}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={11}
                    width={120}
                    tickFormatter={(v) => (v.length > 15 ? v.slice(0, 13) + "…" : v)}
                  />
                  <Tooltip
                    contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: "6px" }}
                    formatter={(v: any) => [`₹${Math.round(Number(v)).toLocaleString("en-IN")}`, "Certified Value"]}
                  />
                  <Bar
                    dataKey="amount"
                    name="Revenue (₹)"
                    fill="#3b82f6"
                    radius={[0, 4, 4, 0]}
                    cursor="pointer"
                    onClick={(data) => {
                      if (data?.name) onFilterSelect({ type: "party", label: "Client", value: data.name });
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* 2. WATERFALL CHART: Revenue & Collection Bridge */}
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <GitFork className="h-4 w-4 text-purple-600" /> Revenue & Collection Bridge (Waterfall)
            </CardTitle>
            <CardDescription className="text-xs">
              Sequential reconciliation from Billed Sales down to Outstanding AR.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.waterfallSales} margin={{ top: 15, right: 15, left: 15, bottom: 0 }}>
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
                  <Bar dataKey="base" stackId="a" fill="transparent" />
                  <Bar
                    dataKey="amount"
                    stackId="a"
                    radius={[4, 4, 0, 0]}
                    cursor="pointer"
                    onClick={(entry) => {
                      onDrillDown(`Bridge Component: ${entry.name}`, `Items contributing to ${entry.name}`, salesDocs);
                    }}
                  >
                    {metrics.waterfallSales.map((entry: any, index: number) => (
                      <Cell key={`wf-${index}`} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

      </div>

      {/* ========================================================================= */}
      {/* ROW 3: 3 GRAPHS SIDE-BY-SIDE -> Stacked Bar, Donut & Pareto               */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

        {/* 1. STACKED BAR: Sales Composition */}
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <Layers className="h-4 w-4 text-indigo-600" /> Sales Composition (Stacked Bar)
            </CardTitle>
            <CardDescription className="text-xs">
              Taxable base vs taxes for premier accounts.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={customerBreakdown} margin={{ top: 10, right: 10, left: 10, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                  <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={10} />
                  <YAxis stroke="hsl(var(--muted-foreground))" fontSize={10} tickFormatter={(v) => `₹${(v / 100000).toFixed(0)}L`} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: "6px" }}
                    formatter={(v: any) => `₹${Math.round(Number(v)).toLocaleString("en-IN")}`}
                  />
                  <Legend wrapperStyle={{ fontSize: "10px" }} />
                  <Bar
                    dataKey="taxable"
                    name="Taxable Base"
                    stackId="s"
                    fill="#3b82f6"
                    cursor="pointer"
                    onClick={(data) => {
                      if (data?.fullName) onFilterSelect({ type: "party", label: "Client", value: data.fullName });
                    }}
                  />
                  <Bar
                    dataKey="tax"
                    name="GST Tax"
                    stackId="s"
                    fill="#60a5fa"
                    radius={[4, 4, 0, 0]}
                    cursor="pointer"
                    onClick={(data) => {
                      if (data?.fullName) onFilterSelect({ type: "party", label: "Client", value: data.fullName });
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* 2. DONUT CHART: Revenue Share by Client */}
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <PieIcon className="h-4 w-4 text-emerald-600" /> Revenue Share (Donut)
            </CardTitle>
            <CardDescription className="text-xs">
              Revenue concentration across clients.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={projectDonut.length ? projectDonut : [{ name: "Standard Client", value: 100 }]}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={75}
                    paddingAngle={3}
                    dataKey="value"
                    cursor="pointer"
                    onClick={(entry) => {
                      if (entry?.name) onFilterSelect({ type: "party", label: "Client", value: entry.name });
                    }}
                  >
                    {projectDonut.map((_: any, index: number) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: "6px" }}
                    formatter={(v: any) => [`₹${Math.round(Number(v)).toLocaleString("en-IN")}`, "Revenue"]}
                  />
                  <Legend wrapperStyle={{ fontSize: "10px" }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* 3. PARETO CHART: 80/20 Client Concentration */}
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <Activity className="h-4 w-4 text-amber-500" /> 80/20 Pareto Curve (Pareto)
            </CardTitle>
            <CardDescription className="text-xs">
              Client concentration vs 80% rule line.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={metrics.paretoCustomers} margin={{ top: 10, right: 15, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                  <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={9} />
                  <YAxis
                    yAxisId="left"
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={9}
                    tickFormatter={(v) => `₹${(v / 100000).toFixed(0)}L`}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={[0, 100]}
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={9}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <Tooltip
                    contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: "6px" }}
                    formatter={(v: any, name: string) => [
                      name === "Cumulative Share" ? `${v}%` : `₹${Math.round(Number(v)).toLocaleString("en-IN")}`,
                      name,
                    ]}
                  />
                  <ReferenceLine yAxisId="right" y={80} stroke="#ef4444" strokeDasharray="3 3" />
                  <Bar
                    yAxisId="left"
                    dataKey="revenue"
                    name="Client Revenue (₹)"
                    fill="#3b82f6"
                    radius={[4, 4, 0, 0]}
                    cursor="pointer"
                    onClick={(entry) => {
                      if (entry?.fullName) onFilterSelect({ type: "party", label: "Client", value: entry.fullName });
                    }}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="cumulativePct"
                    name="Cumulative Share"
                    stroke="#f59e0b"
                    strokeWidth={2}
                    dot={{ r: 2, fill: "#f59e0b" }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

      </div>

      {/* ========================================================================= */}
      {/* ROW 4: BULLET CHART (Full Width) -> Actual vs Target per Project          */}
      {/* ========================================================================= */}
      <Card className="border border-border bg-card shadow-xs w-full">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-bold flex items-center gap-2">
            <Target className="h-4 w-4 text-rose-600" /> Project Actual Sales vs Target / Tender Budget (Bullet Chart)
          </CardTitle>
          <CardDescription className="text-xs">
            Performance comparison displaying actual billing achievements against project contract tender budgets.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {metrics.bulletData.map((b: any) => {
              const pct = Math.min(100, Math.round((b.actual / b.target) * 100));
              return (
                <div key={b.title} className="space-y-1.5 p-3 rounded-sm border border-border/60 bg-muted/20">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-foreground">{b.title}</span>
                    <div className="flex items-center gap-3">
                      <span className="text-muted-foreground font-mono">
                        Target: <strong className="text-foreground">₹{(b.target / 100000).toFixed(1)}L</strong>
                      </span>
                      <span className="text-muted-foreground font-mono">
                        Actual: <strong className="text-primary font-bold">₹{(b.actual / 100000).toFixed(1)}L</strong>
                      </span>
                      <span className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-bold ${pct >= 85 ? "bg-emerald-500/10 text-emerald-600" : "bg-amber-500/10 text-amber-600"}`}>
                        {pct}% Achieved
                      </span>
                    </div>
                  </div>

                  <div className="relative h-6 w-full bg-muted/60 rounded-sm overflow-hidden flex items-center">
                    <div className="absolute inset-0 flex">
                      <div className="w-[60%] bg-muted/40 border-r border-background" />
                      <div className="w-[25%] bg-muted/60 border-r border-background" />
                      <div className="w-[15%] bg-muted/80" />
                    </div>

                    <div
                      className="relative h-3.5 bg-primary rounded-xs transition-all duration-500 shadow-xs"
                      style={{ width: `${pct}%` }}
                    />

                    <div
                      className="absolute top-0 bottom-0 w-1 bg-rose-600 z-10"
                      style={{ left: "85%" }}
                      title={`Target Baseline: ₹${Math.round(b.target).toLocaleString("en-IN")}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
