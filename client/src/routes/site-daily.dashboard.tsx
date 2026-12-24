import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertCircle, TrendingUp, DollarSign, Package, Users, RefreshCw } from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as ChartTooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
} from "recharts";

export const Route = createFileRoute("/site-daily/dashboard")({
  head: () => ({ meta: [{ title: "Cost Tracking Dashboard · Precast ERP" }] }),
  component: SiteDashboardPage,
});

const COLORS = ["#6366f1", "#06b6d4", "#f59e0b", "#ec4899", "#10b981", "#8b5cf6"];

function SiteDashboardPage() {
  const [selectedSiteId, setSelectedSiteId] = useState("all");

  // QUERIES FOR DASHBOARD METRICS
  const { data: sites = [] } = useQuery({
    queryKey: ["dash_sites"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("site_master").select("*").eq("active", true).order("name");
      return data || [];
    }
  });

  const { data: reports = [], isLoading: reportsLoading } = useQuery({
    queryKey: ["dash_reports"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("view_site_daily_reports")
        .select("*, site:site_master(name)")
        .order("date");
      if (error) throw error;
      return data || [];
    }
  });

  const { data: purchases = [], isLoading: purchasesLoading } = useQuery({
    queryKey: ["dash_purchases"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("site_daily_purchases")
        .select("*, supplier:site_daily_suppliers(name), item:site_daily_items(item_name, unit:site_daily_units(name))");
      if (error) throw error;
      return data || [];
    }
  });

  const { data: issues = [] } = useQuery({
    queryKey: ["dash_issues"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("site_daily_store_issues")
        .select("*, item:site_daily_items(id, item_name, unit:site_daily_units(name))");
      if (error) throw error;
      return data || [];
    }
  });

  const { data: cashBook = [] } = useQuery({
    queryKey: ["dash_cash"],
    queryFn: async () => {
      const { data, error } = await supabase.from("site_daily_cash_book").select("*");
      if (error) throw error;
      return data || [];
    }
  });

  const { data: nmrLogs = [] } = useQuery({
    queryKey: ["dash_nmr"],
    queryFn: async () => {
      const { data } = await supabase.from("site_daily_nmr_reports").select("site_id, amount");
      return data || [];
    }
  });

  const { data: rateLogs = [] } = useQuery({
    queryKey: ["dash_rate"],
    queryFn: async () => {
      const { data } = await supabase.from("site_daily_rate_reports").select("site_id, amount");
      return data || [];
    }
  });

  const { data: machLogs = [] } = useQuery({
    queryKey: ["dash_machinery"],
    queryFn: async () => {
      const { data } = await supabase.from("site_daily_machinery_logs").select("site_id, amount");
      return data || [];
    }
  });

  const { data: storeLogs = [] } = useQuery({
    queryKey: ["dash_store"],
    queryFn: async () => {
      const { data } = await supabase.from("site_daily_store_issues").select("site_id, amount");
      return data || [];
    }
  });

  const { data: suppliers = [] } = useQuery({
    queryKey: ["dash_suppliers"],
    queryFn: async () => {
      const { data } = await supabase.from("site_daily_suppliers").select("*").eq("active", true);
      return data || [];
    }
  });

  const { data: items = [] } = useQuery({
    queryKey: ["dash_items"],
    queryFn: async () => {
      const { data } = await supabase.from("site_daily_items").select("*, unit:site_daily_units(name)").eq("active", true);
      return data || [];
    }
  });

  // KPI Calculations
  const filteredReports = selectedSiteId === "all" 
    ? reports 
    : reports.filter((r: any) => r.site_id === selectedSiteId);

  const totalCost = filteredReports.reduce((sum, r: any) => sum + Number(r.total_costs || 0), 0);
  const totalErected = filteredReports.reduce((sum, r: any) => sum + Number(r.elements_erected || 0), 0);
  
  // Cash Book Balance
  const filteredCash = selectedSiteId === "all" 
    ? cashBook 
    : cashBook.filter((c: any) => c.site_id === selectedSiteId);
  const cashClosing = filteredCash.reduce((sum, c: any) => sum + Number(c.amount_dt || 0) - Number(c.amount_cr || 0), 0);

  // Outstanding Supplier Balances (always across all sites or filtered by site)
  const filteredPurchases = selectedSiteId === "all" 
    ? purchases 
    : purchases.filter((p: any) => p.site_id === selectedSiteId);
  const totalOutstanding = filteredPurchases.reduce((sum, p: any) => sum + Number(p.balance_to_pay || 0), 0);

  // 1. Cost per Element Trend Data
  const trendData = filteredReports.map((r: any) => ({
    date: r.date,
    costPerElement: Number(r.cost_per_element || 0),
    siteName: (r.site as any)?.name || "Site",
    totalCost: Number(r.total_costs || 0),
    erected: Number(r.elements_erected || 0),
  }));

  // 2. Cost Breakdown Data
  const getBreakdownData = () => {
    let nmrSum = 0;
    let rateSum = 0;
    let machSum = 0;
    let consSum = 0;

    if (selectedSiteId === "all") {
      nmrSum = nmrLogs.reduce((sum, l) => sum + Number(l.amount), 0);
      rateSum = rateLogs.reduce((sum, l) => sum + Number(l.amount), 0);
      machSum = machLogs.reduce((sum, l) => sum + Number(l.amount), 0);
      consSum = storeLogs.reduce((sum, l) => sum + Number(l.amount), 0);
    } else {
      nmrSum = nmrLogs.filter(l => l.site_id === selectedSiteId).reduce((sum, l) => sum + Number(l.amount), 0);
      rateSum = rateLogs.filter(l => l.site_id === selectedSiteId).reduce((sum, l) => sum + Number(l.amount), 0);
      machSum = machLogs.filter(l => l.site_id === selectedSiteId).reduce((sum, l) => sum + Number(l.amount), 0);
      consSum = storeLogs.filter(l => l.site_id === selectedSiteId).reduce((sum, l) => sum + Number(l.amount), 0);
    }

    const total = nmrSum + rateSum + machSum + consSum;
    if (total === 0) return [];

    return [
      { name: "NMR Labour", value: nmrSum },
      { name: "Piece-Rate Labour", value: rateSum },
      { name: "Machinery Rental", value: machSum },
      { name: "Consumables Consumption", value: consSum }
    ].filter(item => item.value > 0);
  };

  const breakdownData = getBreakdownData();

  // 3. Stock on Hand Calculation
  const stockOnHand = items.map((it: any) => {
    const totalPurchased = purchases
      .filter((p: any) => p.item_id === it.id && (selectedSiteId === "all" || p.site_id === selectedSiteId))
      .reduce((sum, p) => sum + Number(p.qty), 0);

    const totalIssued = issues
      .filter((iss: any) => iss.item_id === it.id && (selectedSiteId === "all" || iss.site_id === selectedSiteId))
      .reduce((sum, iss) => sum + Number(iss.qty), 0);

    return {
      id: it.id,
      name: it.item_name,
      category: it.category,
      unit: it.unit?.name || "Nos",
      purchased: totalPurchased,
      issued: totalIssued,
      balance: totalPurchased - totalIssued
    };
  }).filter(stock => stock.purchased > 0);

  // 4. Supplier Outstanding Balances Grouping
  const supplierBalances = suppliers.map((sup: any) => {
    const outstanding = purchases
      .filter((p: any) => p.supplier_id === sup.id && (selectedSiteId === "all" || p.site_id === selectedSiteId))
      .reduce((sum, p) => sum + Number(p.balance_to_pay || 0), 0);

    return {
      id: sup.id,
      name: sup.name,
      gst: sup.gst_details || "-",
      outstanding
    };
  }).filter(sup => sup.outstanding > 0).sort((a, b) => b.outstanding - a.outstanding);

  // 5. Cash Book Closing Balances per Site Bar Chart Data
  const siteCashData = sites.map((s: any) => {
    const balance = cashBook
      .filter((c: any) => c.site_id === s.id)
      .reduce((sum, c) => sum + Number(c.amount_dt || 0) - Number(c.amount_cr || 0), 0);

    return {
      name: s.name,
      balance
    };
  });

  return (
    <div className="flex flex-col min-h-screen">
      <PageHeader title="Site Daily Reports Dashboard" subtitle="Real-time financial metrics, stock valuation, and labor utilization across construction sites." />

      {/* Selector and Filter Top Bar */}
      <div className="p-6 pb-2">
        <div className="bg-card border border-border p-4 rounded-sm flex flex-col sm:flex-row gap-4 items-center justify-between shadow-sm">
          <div className="space-y-1">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Filter Site Location</label>
            <Select value={selectedSiteId} onValueChange={setSelectedSiteId}>
              <SelectTrigger className="w-56 h-9 font-medium text-[13px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Sites (Cumulative)</SelectItem>
                {sites.map((s: any) => (
                  <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="text-xs text-muted-foreground italic">
            Dashboard data refreshes dynamically. All figures are in Indian Rupees (INR).
          </div>
        </div>
      </div>

      {/* KPI Stats Grid */}
      <div className="p-6 pt-2 pb-2 grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="shadow-sm border-border">
          <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
            <CardTitle className="text-[11px] uppercase tracking-wider font-bold text-muted-foreground mono">Total Cost Incurred</CardTitle>
            <DollarSign className="w-4 h-4 text-indigo-500 dark:text-indigo-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-black text-foreground">₹ {totalCost.toLocaleString("en-IN")}</div>
            <p className="text-[10px] text-muted-foreground mt-1">Sum of all cost registers</p>
          </CardContent>
        </Card>

        <Card className="shadow-sm border-border">
          <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
            <CardTitle className="text-[11px] uppercase tracking-wider font-bold text-muted-foreground mono">Elements Erected</CardTitle>
            <TrendingUp className="w-4 h-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-black text-foreground">{totalErected} units</div>
            <p className="text-[10px] text-muted-foreground mt-1">Manual site entries cumulative</p>
          </CardContent>
        </Card>

        <Card className="shadow-sm border-border">
          <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
            <CardTitle className="text-[11px] uppercase tracking-wider font-bold text-muted-foreground mono">Cash Closing Balance</CardTitle>
            <DollarSign className="w-4 h-4 text-teal-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-black text-green-600 dark:text-green-400">₹ {cashClosing.toLocaleString("en-IN")}</div>
            <p className="text-[10px] text-muted-foreground mt-1">Cash in hand balance per site</p>
          </CardContent>
        </Card>

        <Card className="shadow-sm border-border">
          <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
            <CardTitle className="text-[11px] uppercase tracking-wider font-bold text-muted-foreground mono">Supplier Liability</CardTitle>
            <AlertCircle className="w-4 h-4 text-amber-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-black text-red-600 dark:text-red-400">₹ {totalOutstanding.toLocaleString("en-IN")}</div>
            <p className="text-[10px] text-muted-foreground mt-1">Unpaid material balances</p>
          </CardContent>
        </Card>
      </div>

      {/* Charts Section */}
      <div className="p-6 pt-2 pb-2 grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Trend Chart */}
        <Card className="lg:col-span-2 shadow-sm border-border">
          <CardHeader className="border-b border-border bg-muted/5">
            <CardTitle className="text-sm font-semibold">Cost Per Element Trend Analysis</CardTitle>
            <CardDescription>Visualizes efficiency of erection costs over time.</CardDescription>
          </CardHeader>
          <CardContent className="pt-6 h-[300px]">
            {reportsLoading ? (
              <div className="flex h-full items-center justify-center text-muted-foreground text-sm"><RefreshCw className="h-6 w-6 animate-spin mr-2" /> Loading chart…</div>
            ) : trendData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-muted-foreground text-sm italic">No data logged to render trend chart.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendData} margin={{ top: 5, right: 30, left: 10, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <ChartTooltip formatter={(val) => `₹ ${Number(val).toFixed(2)}`} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line type="monotone" dataKey="costPerElement" name="Cost per Precast Element" stroke="#6366f1" strokeWidth={2.5} activeDot={{ r: 8 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Cost Breakdown Pie Chart */}
        <Card className="shadow-sm border-border">
          <CardHeader className="border-b border-border bg-muted/5">
            <CardTitle className="text-sm font-semibold">Cost Breakdown</CardTitle>
            <CardDescription>NMR Labour vs Rate Labour vs Machinery vs Consumables.</CardDescription>
          </CardHeader>
          <CardContent className="pt-6 h-[300px] flex flex-col justify-between">
            {reportsLoading ? (
              <div className="flex h-full items-center justify-center text-muted-foreground text-sm"><RefreshCw className="h-6 w-6 animate-spin mr-2" /> Loading…</div>
            ) : breakdownData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-muted-foreground text-sm italic">No cost log entries recorded yet.</div>
            ) : (
              <>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={breakdownData}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={80}
                        paddingAngle={4}
                        dataKey="value"
                      >
                        {breakdownData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <ChartTooltip formatter={(val) => `₹ ${Number(val).toLocaleString()}`} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-1.5 text-xs">
                  {breakdownData.map((item, index) => (
                    <div key={item.name} className="flex justify-between items-center px-1">
                      <div className="flex items-center gap-1.5 font-medium">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: COLORS[index % COLORS.length] }} />
                        <span>{item.name}</span>
                      </div>
                      <span className="font-bold text-foreground">₹ {item.value.toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Grid of Tables (Stock on Hand, Outstanding Supplier, Cash per Site) */}
      <div className="p-6 pt-2 grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Stock on Hand Table */}
        <Card className="shadow-sm border-border lg:col-span-1">
          <CardHeader className="border-b border-border bg-muted/5">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Package className="h-4 w-4 text-primary" />
              Stock on Hand by Item
            </CardTitle>
            <CardDescription>Available purchased balances per item.</CardDescription>
          </CardHeader>
          <CardContent className="p-0 overflow-y-auto max-h-[300px]">
            <table className="w-full text-left text-[12px]">
              <thead className="bg-muted/40 sticky top-0 border-b border-border text-[9px] uppercase tracking-wider mono text-muted-foreground font-semibold">
                <tr>
                  <th className="px-4 py-2.5">Item</th>
                  <th className="px-4 py-2.5">Purchased</th>
                  <th className="px-4 py-2.5">Issued</th>
                  <th className="px-4 py-2.5">Balance</th>
                </tr>
              </thead>
              <tbody>
                {stockOnHand.length === 0 ? (
                  <tr><td colSpan={4} className="px-4 py-8 text-center text-muted-foreground italic">No stock records found.</td></tr>
                ) : stockOnHand.map(stock => (
                  <tr key={stock.id} className="border-b border-border/40 hover:bg-accent/5">
                    <td className="px-4 py-2.5 font-medium text-foreground">{stock.name}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{stock.purchased} {stock.unit}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{stock.issued} {stock.unit}</td>
                    <td className={`px-4 py-2.5 font-bold ${stock.balance <= 0 ? 'text-red-500 dark:text-red-400' : 'text-green-600 dark:text-green-400'}`}>
                      {stock.balance} {stock.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>

        {/* Outstanding Supplier Balances */}
        <Card className="shadow-sm border-border lg:col-span-1">
          <CardHeader className="border-b border-border bg-muted/5">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" />
              Outstanding Supplier Balances
            </CardTitle>
            <CardDescription>Credits payable grouped by materials vendor.</CardDescription>
          </CardHeader>
          <CardContent className="p-0 overflow-y-auto max-h-[300px]">
            <table className="w-full text-left text-[12px]">
              <thead className="bg-muted/40 sticky top-0 border-b border-border text-[9px] uppercase tracking-wider mono text-muted-foreground font-semibold">
                <tr>
                  <th className="px-4 py-2.5">Supplier Name</th>
                  <th className="px-4 py-2.5">GST Details</th>
                  <th className="px-4 py-2.5 text-right">Outstanding</th>
                </tr>
              </thead>
              <tbody>
                {supplierBalances.length === 0 ? (
                  <tr><td colSpan={3} className="px-4 py-8 text-center text-muted-foreground italic">No outstanding balances.</td></tr>
                ) : supplierBalances.map(sup => (
                  <tr key={sup.id} className="border-b border-border/40 hover:bg-accent/5">
                    <td className="px-4 py-2.5 font-medium text-foreground">{sup.name}</td>
                    <td className="px-4 py-2.5 text-muted-foreground text-xs">{sup.gst}</td>
                    <td className="px-4 py-2.5 text-right font-bold text-red-600 dark:text-red-400">
                      ₹ {sup.outstanding.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>

        {/* Cash balances per Site Bar Chart */}
        <Card className="shadow-sm border-border lg:col-span-1">
          <CardHeader className="border-b border-border bg-muted/5">
            <CardTitle className="text-sm font-semibold">Cash Book Balances per Site</CardTitle>
            <CardDescription>Current closing cash balance for each site location.</CardDescription>
          </CardHeader>
          <CardContent className="pt-6 h-[250px]">
            {siteCashData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-muted-foreground text-sm italic">No cash entries logged.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={siteCashData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 9 }} />
                  <YAxis tick={{ fontSize: 9 }} />
                  <ChartTooltip formatter={(val) => `₹ ${Number(val).toLocaleString()}`} />
                  <Bar dataKey="balance" name="Cash Closing Balance" fill="#0d9488" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
