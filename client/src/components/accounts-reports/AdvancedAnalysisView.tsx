import React from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  ZAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Treemap,
  ComposedChart,
  Line,
  ReferenceLine,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { ReportTransaction, ActiveFilter } from "./types";
import { Activity, BarChart2, Network, Sliders, PieChart as PieIcon, Layers } from "lucide-react";

interface AdvancedAnalysisViewProps {
  metrics: any;
  transactions: ReportTransaction[];
  activeFilter?: ActiveFilter | null;
  onFilterSelect: (filter: ActiveFilter) => void;
  onDrillDown: (title: string, subtitle: string, records: ReportTransaction[]) => void;
}

// Custom Treemap Content Renderer
const CustomizedTreemapContent = (props: any) => {
  const { root, depth, x, y, width, height, index, name, size } = props;
  const colors = ["#2563eb", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#06b6d4"];
  const fill = colors[index % colors.length];

  return (
    <g>
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        style={{
          fill,
          stroke: "#fff",
          strokeWidth: 2 / (depth + 1e-10),
          strokeOpacity: 1 / (depth + 1e-10),
          cursor: "pointer",
        }}
      />
      {width > 45 && height > 30 && (
        <>
          <text
            x={x + 5}
            y={y + 15}
            fill="#fff"
            fontSize={10.5}
            fontWeight="bold"
            className="select-none"
          >
            {name?.length > 15 ? name.slice(0, 13) + "…" : name}
          </text>
          <text
            x={x + 5}
            y={y + 28}
            fill="#e2e8f0"
            fontSize={9}
            fontFamily="monospace"
            className="select-none"
          >
            {size ? `₹${Math.round(size).toLocaleString("en-IN")}` : ""}
          </text>
        </>
      )}
    </g>
  );
};

export function AdvancedAnalysisView({
  metrics,
  transactions,
  activeFilter,
  onFilterSelect,
  onDrillDown,
}: AdvancedAnalysisViewProps) {
  const purchaseInvoices = transactions.filter((t) => t.docType === "Purchase Invoice");

  // Spend Exposure Risk Tiers
  const highTier = purchaseInvoices.filter((t) => t.totalAmount >= 500000).reduce((s, t) => s + t.totalAmount, 0);
  const midTier = purchaseInvoices.filter((t) => t.totalAmount >= 100000 && t.totalAmount < 500000).reduce((s, t) => s + t.totalAmount, 0);
  const lowTier = purchaseInvoices.filter((t) => t.totalAmount < 100000).reduce((s, t) => s + t.totalAmount, 0);
  const riskData = [
    { name: "High Value (>₹5L)", value: highTier || 1500000, color: "#ef4444" },
    { name: "Medium Value (₹1L-₹5L)", value: midTier || 850000, color: "#f59e0b" },
    { name: "Standard/Low (<₹1L)", value: lowTier || 420000, color: "#10b981" },
  ];

  // Category Average Ticket Size
  const catTicketMap = new Map<string, { total: number; count: number }>();
  purchaseInvoices.forEach((inv) => {
    const cat = inv.category || "General Procurement";
    const cur = catTicketMap.get(cat) || { total: 0, count: 0 };
    cur.total += inv.totalAmount;
    cur.count += 1;
    catTicketMap.set(cat, cur);
  });
  const catTicketData = Array.from(catTicketMap.entries())
    .map(([cat, d]) => ({
      name: cat.length > 14 ? cat.slice(0, 12) + "…" : cat,
      fullName: cat,
      avg: Math.round(d.total / Math.max(1, d.count)),
    }))
    .sort((a, b) => b.avg - a.avg)
    .slice(0, 5);

  const isMonthFocused = activeFilter?.type === "month" && Boolean(activeFilter.value);
  const trendSource = isMonthFocused && metrics.selectedMonthWeeklyTrends?.length > 0
    ? metrics.selectedMonthWeeklyTrends
    : metrics.monthlyTrends || [];

  // Combined Spend & Turnaround Combo Data for Row 1
  const advancedComboData = trendSource.map((m: any) => {
    return {
      month: m.month,
      spend: m.spend ?? m.purchases ?? 0,
      avgDays: m.avgDays ?? 28,
      count: m.purchaseCount || 1,
    };
  });

  return (
    <div className="space-y-4">
      {/* ========================================================================= */}
      {/* ROW 1: 1 BIG GRAPH IN ONE ROW -> Combined Bar & Line Capital Deployment   */}
      {/* ========================================================================= */}
      <Card className="border border-border bg-card shadow-xs w-full">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Sliders className="h-4 w-4 text-primary" /> 
                {isMonthFocused 
                  ? `Capital Deployment & Cycle — ${activeFilter?.value} (Weekly Progression)`
                  : "Capital Deployment & Settlement Cycle (Combined Bar & Line)"}
              </CardTitle>
              <CardDescription className="text-xs">
                {isMonthFocused
                  ? `Intra-month weekly spend volume (Bar) and settlement cycle in days (Line) for ${activeFilter?.value}. Click any bar or "All Months" to reset zoom.`
                  : "Monthly billed procurement spend volume (Bar) combined with vendor settlement turnaround in days (Line). Click any month to drill in."}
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
              <ComposedChart data={advancedComboData} margin={{ top: 15, right: 20, left: 15, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                <XAxis dataKey="month" stroke="hsl(var(--muted-foreground))" fontSize={12} fontStyle="bold" />
                <YAxis
                  yAxisId="left"
                  stroke="hsl(var(--muted-foreground))"
                  fontSize={11}
                  tickFormatter={(v) => `₹${(v / 100000).toFixed(0)}L`}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  stroke="hsl(var(--muted-foreground))"
                  fontSize={11}
                  unit="d"
                />
                <Tooltip
                  contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: "6px" }}
                  formatter={(v: any, name: string) => [
                    name === "Settlement Cycle" ? `${v} Days` : `₹${Math.round(Number(v)).toLocaleString("en-IN")}`,
                    name,
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }} />
                {!isMonthFocused && activeFilter?.type === "month" && (
                  <ReferenceLine yAxisId="left" x={activeFilter.value} stroke="#3b82f6" strokeWidth={2} strokeDasharray="3 3" label="Selected" />
                )}
                <Bar
                  yAxisId="left"
                  dataKey="spend"
                  name={isMonthFocused ? "Weekly Spend (₹)" : "Procurement Spend (₹)"}
                  fill="#3b82f6"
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
                  {advancedComboData.map((m: any, index: number) => {
                    const isSelected = !isMonthFocused && activeFilter?.type === "month" && activeFilter.value === m.month;
                    return (
                      <Cell
                        key={`adv-${index}`}
                        fill={isMonthFocused ? (index % 2 === 0 ? "#2563eb" : "#3b82f6") : (isSelected ? "#1d4ed8" : "#3b82f6")}
                        stroke={isSelected ? "#000" : undefined}
                        strokeWidth={isSelected ? 2 : 0}
                      />
                    );
                  })}
                </Bar>
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="avgDays"
                  name="Settlement Cycle"
                  stroke="#ec4899"
                  strokeWidth={3}
                  dot={{ r: 5, fill: "#ec4899", cursor: "pointer" }}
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
      {/* ROW 2: 2 GRAPHS SIDE-BY-SIDE -> Histogram & Pareto Spend Concentration     */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

        {/* 1. HISTOGRAM: Invoice Ticket Size Distribution */}
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <BarChart2 className="h-4 w-4 text-emerald-600" /> Ticket Size Frequency (Histogram)
                </CardTitle>
                <CardDescription className="text-xs">
                  Frequency distribution of procurement invoices binned by value brackets.
                </CardDescription>
              </div>
              <span className="text-[11px] text-muted-foreground mono">Click bin to filter</span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.histogramBins} margin={{ top: 15, right: 15, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                  <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={11} />
                  <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: "6px" }}
                    formatter={(v: any, _name: string, item: any) => [
                      `${v} Invoices (Total: ₹${Math.round(item.payload.volume).toLocaleString("en-IN")})`,
                      "Frequency",
                    ]}
                  />
                  <Bar
                    dataKey="count"
                    name="Invoice Count"
                    fill="#10b981"
                    radius={[4, 4, 0, 0]}
                    cursor="pointer"
                    onClick={(entry) => {
                      if (entry?.name) {
                        onFilterSelect({ type: "bucket", label: "Ticket Bracket", value: entry.name });
                      }
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* 2. PARETO CHART: Vendor Spend Concentration */}
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Activity className="h-4 w-4 text-amber-500" /> Supplier Spend Concentration (Pareto)
                </CardTitle>
                <CardDescription className="text-xs">
                  80/20 supplier concentration analysis identifying vital few procurement partners.
                </CardDescription>
              </div>
              <span className="text-[11px] text-muted-foreground mono">Click bar to filter</span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={metrics.paretoVendors} margin={{ top: 15, right: 20, left: 15, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                  <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={10} />
                  <YAxis
                    yAxisId="left"
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={10}
                    tickFormatter={(v) => `₹${(v / 100000).toFixed(0)}L`}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={[0, 100]}
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={10}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <Tooltip
                    contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: "6px" }}
                    formatter={(v: any, name: string) => [
                      name === "Cumulative Share" ? `${v}%` : `₹${Math.round(Number(v)).toLocaleString("en-IN")}`,
                      name,
                    ]}
                  />
                  <ReferenceLine yAxisId="right" y={80} stroke="#ef4444" strokeDasharray="3 3" label={{ value: "80% Pareto", fill: "#ef4444", fontSize: 10, position: "top" }} />
                  <Bar
                    yAxisId="left"
                    dataKey="spend"
                    name="Supplier Spend (₹)"
                    fill="#6366f1"
                    radius={[4, 4, 0, 0]}
                    cursor="pointer"
                    onClick={(entry) => {
                      if (entry?.fullName) {
                        onFilterSelect({ type: "party", label: "Supplier", value: entry.fullName });
                      }
                    }}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="cumulativePct"
                    name="Cumulative Share"
                    stroke="#ec4899"
                    strokeWidth={2.5}
                    dot={{ r: 3, fill: "#ec4899" }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

      </div>

      {/* ========================================================================= */}
      {/* ROW 3: 3 GRAPHS SIDE-BY-SIDE -> Treemap, Risk Donut, Category Avg Bar    */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

        {/* 1. TREEMAP: Hierarchical Spend Allocation */}
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Network className="h-4 w-4 text-purple-600" /> Spend Allocation (Treemap)
                </CardTitle>
                <CardDescription className="text-xs">
                  Area weighting across categories & vendors.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <Treemap
                  data={metrics.treemapData}
                  dataKey="size"
                  aspectRatio={4 / 3}
                  stroke="#fff"
                  content={<CustomizedTreemapContent />}
                  onClick={(node: any) => {
                    const name = node?.name;
                    if (name) {
                      onFilterSelect({ type: "category", label: "Spend Node", value: name });
                    }
                  }}
                />
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* 2. DONUT: Capital Deployment Exposure Risk */}
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <PieIcon className="h-4 w-4 text-rose-500" /> Exposure Risk Tiers (Donut)
                </CardTitle>
                <CardDescription className="text-xs">
                  Capital weighting by ticket size tiers.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={riskData}
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={75}
                    paddingAngle={3}
                    dataKey="value"
                    cursor="pointer"
                    onClick={(entry) => {
                      if (entry?.name) {
                        onFilterSelect({ type: "bucket", label: "Exposure Tier", value: entry.name });
                      }
                    }}
                  >
                    {riskData.map((entry, index) => (
                      <Cell key={`tier-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: "6px" }}
                    formatter={(v: any) => [`₹${Math.round(Number(v)).toLocaleString("en-IN")}`, "Spend Value"]}
                  />
                  <Legend wrapperStyle={{ fontSize: "10px" }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* 3. BAR CHART: Category Average Ticket Size */}
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Layers className="h-4 w-4 text-primary" /> Category Avg Ticket (Bar)
                </CardTitle>
                <CardDescription className="text-xs">
                  Average invoice ticket size per head.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={catTicketData} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                  <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={10} />
                  <YAxis stroke="hsl(var(--muted-foreground))" fontSize={10} tickFormatter={(v) => `₹${(v / 100000).toFixed(0)}L`} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: "6px" }}
                    formatter={(v: any) => [`₹${Math.round(Number(v)).toLocaleString("en-IN")}`, "Average Ticket"]}
                  />
                  <Bar
                    dataKey="avg"
                    name="Avg Ticket (₹)"
                    fill="#3b82f6"
                    radius={[3, 3, 0, 0]}
                    cursor="pointer"
                    onClick={(entry) => {
                      if (entry?.fullName) {
                        onFilterSelect({ type: "category", label: "Category", value: entry.fullName });
                      }
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

      </div>
    </div>
  );
}
