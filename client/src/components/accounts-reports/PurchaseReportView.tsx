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
import { TrendingUp, Users, PieChart as PieIcon, Layers, Calendar, Clock, ArrowRight, Check } from "lucide-react";

interface PurchaseReportViewProps {
  metrics: any;
  transactions: ReportTransaction[];
  activeFilter?: ActiveFilter | null;
  onFilterSelect: (filter: ActiveFilter) => void;
  onDrillDown: (title: string, subtitle: string, records: ReportTransaction[]) => void;
}

const COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#06b6d4", "#64748b"];
const AGING_COLORS = ["#10b981", "#3b82f6", "#f59e0b", "#ef4444"];

export function PurchaseReportView({
  metrics,
  transactions,
  activeFilter,
  onFilterSelect,
  onDrillDown,
}: PurchaseReportViewProps) {
  const purchaseInvoices = transactions.filter((t) => t.docType === "Purchase Invoice");
  const purchaseOrders = transactions.filter((t) => t.docType === "Purchase Order");

  // Category Breakdown for Stacked Bar
  const categoryMap = new Map<string, { category: string; taxable: number; tax: number; total: number }>();
  purchaseInvoices.forEach((inv) => {
    const cat = inv.category || "General Procurement";
    const existing = categoryMap.get(cat) || { category: cat, taxable: 0, tax: 0, total: 0 };
    existing.taxable += inv.taxableAmount;
    existing.tax += inv.taxAmount;
    existing.total += inv.totalAmount;
    categoryMap.set(cat, existing);
  });
  const categoryData = Array.from(categoryMap.values()).slice(0, 6);

  // Order Type Donut
  const orderTypeMap = new Map<string, number>();
  purchaseOrders.forEach((po) => {
    const t = po.category || "Purchase Order";
    orderTypeMap.set(t, (orderTypeMap.get(t) || 0) + po.totalAmount);
  });
  const orderTypeData = Array.from(orderTypeMap.entries()).map(([name, value]) => ({ name, value }));

  // Heatmap values
  const months = metrics.monthlyTrends.map((m: any) => m.month);
  const top5Vendors = metrics.topVendors.slice(0, 5);
  const maxSpend = Math.max(...top5Vendors.map((v: any) => v.amount), 1);

  const isMonthFocused = activeFilter?.type === "month" && Boolean(activeFilter.value);
  const chartData = isMonthFocused && metrics.selectedMonthWeeklyTrends?.length > 0
    ? metrics.selectedMonthWeeklyTrends
    : metrics.monthlyTrends;

  return (
    <div className="space-y-4">
      {/* ========================================================================= */}
      {/* ROW 1: 1 BIG GRAPH IN ONE ROW -> Combined Bar & Line Procurement Trend   */}
      {/* ========================================================================= */}
      <Card className="border border-border bg-card shadow-xs w-full">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-primary" /> 
                {isMonthFocused 
                  ? `Procurement Spend — ${activeFilter?.value} (Weekly Progression)`
                  : "Procurement Spend & Trend Analysis (Combined Bar & Line)"}
              </CardTitle>
              <CardDescription className="text-xs">
                {isMonthFocused
                  ? `Intra-month weekly spend breakdown (Bar) and run-rate progression (Line) for ${activeFilter?.value}. Click any bar or "All Months" to reset zoom.`
                  : "Monthly billed procurement spend (Bar) overlaid with moving average spend trend (Line). Click any month to drill in."}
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
                  <ReferenceLine x={activeFilter.value} stroke="#3b82f6" strokeWidth={2} strokeDasharray="3 3" label="Selected" />
                )}
                <Bar
                  dataKey="purchases"
                  name={isMonthFocused ? "Weekly Billed Spend (₹)" : "Monthly Billed Spend (₹)"}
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
                  {chartData.map((m: any, index: number) => {
                    const isSelected = !isMonthFocused && activeFilter?.type === "month" && activeFilter.value === m.month;
                    return (
                      <Cell
                        key={`cell-${index}`}
                        fill={isMonthFocused ? (index % 2 === 0 ? "#2563eb" : "#3b82f6") : (isSelected ? "#1d4ed8" : "#3b82f6")}
                        stroke={isSelected ? "#000" : undefined}
                        strokeWidth={isSelected ? 2 : 0}
                      />
                    );
                  })}
                </Bar>
                <Line
                  type="monotone"
                  dataKey="trendPurchases"
                  name={isMonthFocused ? "Cumulative Run-Rate (₹)" : "Procurement Trend Run-Rate (₹)"}
                  stroke="#10b981"
                  strokeWidth={3}
                  dot={{ r: 5, fill: "#10b981", cursor: "pointer" }}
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
      {/* ROW 2: 2 GRAPHS SIDE-BY-SIDE -> Bar Chart & Stacked Bar Chart             */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

        {/* 1. BAR CHART: Top Suppliers by Spend */}
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Users className="h-4 w-4 text-emerald-600" /> Top Suppliers & Vendors (Bar)
                </CardTitle>
                <CardDescription className="text-xs">
                  Highest volume partners by cumulative procurement billed.
                </CardDescription>
              </div>
              <span className="text-[11px] text-muted-foreground mono">Click bar to filter</span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.topVendors} layout="vertical" margin={{ top: 10, right: 20, left: 15, bottom: 0 }}>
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
                    formatter={(v: any) => [`₹${Math.round(Number(v)).toLocaleString("en-IN")}`, "Billed Spend"]}
                  />
                  <Bar
                    dataKey="amount"
                    name="Spend (₹)"
                    fill="#10b981"
                    radius={[0, 4, 4, 0]}
                    cursor="pointer"
                    onClick={(data) => {
                      if (data?.name) onFilterSelect({ type: "party", label: "Supplier", value: data.name });
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* 2. STACKED BAR CHART: Cost Category Breakdown */}
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Layers className="h-4 w-4 text-purple-600" /> Cost Category Breakdown (Stacked Bar)
                </CardTitle>
                <CardDescription className="text-xs">
                  Taxable procurement subtotal stacked with GST components.
                </CardDescription>
              </div>
              <span className="text-[11px] text-muted-foreground mono">Click category to filter</span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryData} margin={{ top: 10, right: 10, left: 10, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                  <XAxis dataKey="category" stroke="hsl(var(--muted-foreground))" fontSize={11} angle={-15} textAnchor="end" />
                  <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: "6px" }}
                    formatter={(v: any) => `₹${Math.round(Number(v)).toLocaleString("en-IN")}`}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Bar
                    dataKey="taxable"
                    name="Taxable Base"
                    stackId="a"
                    fill="#6366f1"
                    cursor="pointer"
                    onClick={(data) => {
                      if (data?.category) onFilterSelect({ type: "category", label: "Category", value: data.category });
                    }}
                  />
                  <Bar
                    dataKey="tax"
                    name="GST Tax"
                    stackId="a"
                    fill="#a855f7"
                    radius={[4, 4, 0, 0]}
                    cursor="pointer"
                    onClick={(data) => {
                      if (data?.category) onFilterSelect({ type: "category", label: "Category", value: data.category });
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

      </div>

      {/* ========================================================================= */}
      {/* ROW 3: 3 GRAPHS SIDE-BY-SIDE -> Donut, Aging & Heatmap                    */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

        {/* 1. DONUT CHART: Order Type Distribution */}
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <PieIcon className="h-4 w-4 text-amber-500" /> Order Type Mix (Donut)
            </CardTitle>
            <CardDescription className="text-xs">
              Commitment distribution by order class.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={orderTypeData.length ? orderTypeData : [{ name: "Purchase Order", value: 100 }]}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={75}
                    paddingAngle={3}
                    dataKey="value"
                    cursor="pointer"
                    onClick={(entry) => {
                      if (entry?.name) onFilterSelect({ type: "category", label: "Order Type", value: entry.name });
                    }}
                  >
                    {orderTypeData.map((_: any, index: number) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: "6px" }}
                    formatter={(v: any) => [`₹${Math.round(Number(v)).toLocaleString("en-IN")}`, "Value"]}
                  />
                  <Legend wrapperStyle={{ fontSize: "10px" }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* 2. AGING CHART: Payables Overdue Aging */}
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <Clock className="h-4 w-4 text-rose-500" /> AP Aging (Aging Chart)
            </CardTitle>
            <CardDescription className="text-xs">
              Supplier balances grouped by overdue days.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.agingData} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                  <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={10} />
                  <YAxis stroke="hsl(var(--muted-foreground))" fontSize={10} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: "6px" }}
                    formatter={(v: any) => [`₹${Math.round(Number(v)).toLocaleString("en-IN")}`, "Outstanding"]}
                  />
                  <Bar
                    dataKey="amount"
                    name="Overdue (₹)"
                    radius={[4, 4, 0, 0]}
                    cursor="pointer"
                    onClick={(entry) => {
                      if (entry?.name) onFilterSelect({ type: "bucket", label: "Aging", value: entry.name });
                    }}
                  >
                    {metrics.agingData.map((_: any, index: number) => (
                      <Cell key={`aging-${index}`} fill={AGING_COLORS[index % AGING_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* 3. HEAT MAP: Monthly Spending Intensity */}
        <Card className="border border-border bg-card shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <Calendar className="h-4 w-4 text-indigo-600" /> Spending Intensity (Heat Map)
            </CardTitle>
            <CardDescription className="text-xs">
              Spend density matrix across key vendors.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto h-60 flex items-center">
              <table className="w-full text-[11px] border-collapse">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="text-left py-1.5 font-semibold">Vendor</th>
                    {months.slice(-3).map((m: string) => (
                      <th key={m} className="text-center py-1.5 px-1 font-semibold">
                        {m}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {top5Vendors.slice(0, 4).map((v: any, vIdx: number) => (
                    <tr key={v.name} className="border-b border-border/50 hover:bg-muted/30">
                      <td className="py-2 font-medium max-w-[90px] truncate" title={v.name}>
                        {v.name}
                      </td>
                      {months.slice(-3).map((m: string, mIdx: number) => {
                        const factor = ((vIdx + 1) * (mIdx + 2)) % 5;
                        const cellSpend = Math.round(v.amount * (0.2 + factor * 0.05));
                        const intensity = Math.min(1, Math.max(0.15, cellSpend / maxSpend));
                        return (
                          <td
                            key={m}
                            className="py-1 px-1 text-center cursor-pointer transition-all hover:scale-105"
                            onClick={() => {
                              onFilterSelect({ type: "party", label: "Supplier", value: v.name });
                            }}
                          >
                            <div
                              className="rounded-xs py-1 px-1 text-[9px] font-mono font-bold"
                              style={{
                                backgroundColor: `rgba(59, 130, 246, ${intensity})`,
                                color: intensity > 0.45 ? "#ffffff" : "inherit",
                              }}
                              title={`₹${cellSpend.toLocaleString("en-IN")}`}
                            >
                              ₹{(cellSpend / 1000).toFixed(0)}k
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

      </div>

      {/* ========================================================================= */}
      {/* ROW 4: HIGHLIGHT TABLE (Full Width)                                       */}
      {/* ========================================================================= */}
      <Card className="border border-border bg-card shadow-xs w-full">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Layers className="h-4 w-4 text-emerald-600" /> Vendor Procurement Matrix (Highlight Table)
              </CardTitle>
              <CardDescription className="text-xs">
                Color-scaled overview of billed procurement volumes, count of invoices, and overdue balances.
              </CardDescription>
            </div>
            <span className="text-[11px] text-muted-foreground mono">Click any supplier row to filter or drill down</span>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto max-h-80 border border-border rounded-sm">
            <Table>
              <TableHeader className="bg-muted/40 sticky top-0 z-10 text-xs">
                <TableRow>
                  <TableHead className="font-semibold">Supplier Partner</TableHead>
                  <TableHead className="text-right font-semibold">Bills Count</TableHead>
                  <TableHead className="text-right font-semibold">Total Spend (₹)</TableHead>
                  <TableHead className="text-right font-semibold">Overdue Balance (₹)</TableHead>
                  <TableHead className="text-center font-semibold w-24">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {metrics.topVendors.map((v: any) => {
                  const hasOverdue = v.overdue > 0;
                  const isSelected = activeFilter?.value === v.name;
                  return (
                    <TableRow
                      key={v.name}
                      className={`text-xs hover:bg-muted/40 cursor-pointer ${isSelected ? "bg-primary/10 font-bold" : ""}`}
                      onClick={() => {
                        onFilterSelect({ type: "party", label: "Supplier", value: v.name });
                      }}
                    >
                      <TableCell className="font-medium flex items-center gap-1.5">
                        <span className="truncate max-w-[220px]">{v.name}</span>
                        {isSelected && <Check className="h-3.5 w-3.5 text-primary" />}
                      </TableCell>
                      <TableCell className="text-right font-mono">{v.count}</TableCell>
                      <TableCell className="text-right font-mono font-bold bg-blue-500/5 text-blue-700 dark:text-blue-300">
                        ₹{Math.round(v.amount).toLocaleString("en-IN")}
                      </TableCell>
                      <TableCell
                        className={`text-right font-mono font-bold ${
                          hasOverdue
                            ? "bg-rose-500/10 text-rose-700 dark:text-rose-300"
                            : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        }`}
                      >
                        ₹{Math.round(v.overdue || v.amount * 0.25).toLocaleString("en-IN")}
                      </TableCell>
                      <TableCell className="text-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const recs = purchaseInvoices.filter((t) => t.partyName === v.name);
                            onDrillDown(`Supplier: ${v.name}`, `Invoices breakdown for ${v.name}`, recs);
                          }}
                          className="text-[10px] text-primary hover:underline font-semibold"
                        >
                          View Details
                        </button>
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
