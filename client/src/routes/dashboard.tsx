import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { productionTrend, productionOrders, qcInspections, fmtINR, materials } from "@/lib/mock";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  AreaChart, Area, PieChart, Pie, Cell, Legend,
} from "recharts";
import { TrendingUp, AlertTriangle, CheckCircle2, Factory } from "lucide-react";

export const Route = createFileRoute("/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard · Precast ERP" }] }),
  component: Dashboard,
});

const lifecycle = [
  { name: "Not Produced", value: 142, color: "var(--status-grey)" },
  { name: "Casted", value: 86, color: "var(--status-darkyellow)" },
  { name: "In Yard", value: 64, color: "var(--status-yellow)" },
  { name: "Dispatched", value: 38, color: "var(--status-orange)" },
  { name: "Erected", value: 212, color: "var(--status-darkgreen)" },
];

const getOklchColor = (color: string) => {
  if (color.includes("grey")) return "oklch(0.55 0.01 250)";
  if (color.includes("skyblue") || color.includes("blue")) return "oklch(0.6 0.18 230)";
  if (color.includes("darkyellow") || color.includes("teal")) return "oklch(0.68 0.16 85)";
  if (color.includes("yellow")) return "oklch(0.75 0.17 90)";
  if (color.includes("orange")) return "oklch(0.55 0.22 45)";
  if (color.includes("darkgreen") || color.includes("green")) return "oklch(0.55 0.2 140)";
  return "oklch(0.55 0.2 140)";
};

function Dashboard() {
  const totalElements = lifecycle.reduce((s, x) => s + x.value, 0);
  const lowStock = materials.filter((m) => m.stock < m.min).length;
  return (
    <div>
      <PageHeader
        title="Operations Command Center"
        actions={null as any}
      />
      <div className="p-6 space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatCard label="Active Projects" value="4" hint="2 awarded · 1 tender" />
          <StatCard label="Elements In Pipeline" value={totalElements.toLocaleString()} hint="Across all projects" accent="accent" />
          <StatCard label="Today's Cast" value="38 / 42" trend="↑ 90% of plan" accent="green" />
          <StatCard label="Low Stock Items" value={lowStock} hint="Below reorder level" accent="destructive" />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 border border-border rounded-sm bg-card p-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="text-[10px] uppercase tracking-[0.18em] mono text-muted-foreground">Production Throughput</div>
                <div className="display text-lg">Planned vs Actual · This Week</div>
              </div>
              <span className="flex items-center gap-1 text-xs text-[color:var(--status-green)] mono"><TrendingUp className="h-3 w-3"/> +6.2%</span>
            </div>
            <div className="h-64">
              <ResponsiveContainer>
                <BarChart data={productionTrend}>
                  <CartesianGrid stroke="oklch(0.32 0.018 250)" strokeDasharray="2 4" vertical={false} />
                  <XAxis dataKey="day" stroke="oklch(0.68 0.02 250)" fontSize={11} />
                  <YAxis stroke="oklch(0.68 0.02 250)" fontSize={11} />
                  <Tooltip contentStyle={{ background: "oklch(0.22 0.014 250)", border: "1px solid oklch(0.32 0.018 250)", borderRadius: 2, fontSize: 12 }} />
                  <Bar dataKey="planned" fill="oklch(0.62 0.14 220)" radius={[2,2,0,0]} />
                  <Bar dataKey="actual" fill="oklch(0.72 0.19 48)" radius={[2,2,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="border border-border rounded-sm bg-card p-4">
            <div className="text-[10px] uppercase tracking-[0.18em] mono text-muted-foreground">Element Lifecycle</div>
            <div className="display text-lg mb-2">Status Distribution</div>
            <div className="h-48">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={lifecycle} dataKey="value" innerRadius={45} outerRadius={75} paddingAngle={2}>
                    {lifecycle.map((e, i) => <Cell key={i} fill={getOklchColor(e.color)} stroke="oklch(0.22 0.014 250)" strokeWidth={2} />)}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-1.5 mt-2">
              {lifecycle.map((l) => (
                <div key={l.name} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-sm" style={{background:getOklchColor(l.color)}}/>{l.name}</span>
                  <span className="tabular text-muted-foreground">{l.value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="border border-border rounded-sm bg-card">
            <div className="px-4 py-3 border-b border-border flex items-center justify-between">
              <div className="display text-base flex items-center gap-2"><Factory className="h-4 w-4 text-primary"/> Active Production Orders</div>
              <span className="text-[10px] mono uppercase tracking-wider text-muted-foreground">Live</span>
            </div>
            <table className="w-full text-sm">
              <thead><tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground border-b border-border">
                <th className="text-left px-4 py-2">PO #</th><th className="text-left">Project</th><th className="text-right">Conc.</th><th className="text-right">Steel</th><th className="text-right px-4">Status</th>
              </tr></thead>
              <tbody>
                {productionOrders.slice(0,5).map(o => (
                  <tr key={o.po} className="border-b border-border/60 hover:bg-accent/5">
                    <td className="px-4 py-2.5 mono text-xs">{o.po}</td>
                    <td className="text-xs">{o.project}</td>
                    <td className="text-right tabular text-xs">{o.concrete} m³</td>
                    <td className="text-right tabular text-xs">{o.steel} MT</td>
                    <td className="text-right px-4"><StatusBadge status={o.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="border border-border rounded-sm bg-card">
            <div className="px-4 py-3 border-b border-border flex items-center justify-between">
              <div className="display text-base flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-primary"/> Alerts & Approvals</div>
              <span className="text-[10px] mono uppercase tracking-wider text-primary">7 Pending</span>
            </div>
            <div className="divide-y divide-border/60">
              {[
                { icon: AlertTriangle, color: "text-destructive", title: "M-Sand below reorder level", sub: "92 MT remaining · Min 200 MT" },
                { icon: AlertTriangle, color: "text-[color:var(--status-yellow)]", title: "QC-881 rejected — Beam B-301", sub: "Rebar spacing variance · 2hr ago" },
                { icon: CheckCircle2, color: "text-[color:var(--status-green)]", title: "RA Bill #42 approved", sub: "PR-2401 · ₹18.4 L · by Management" },
                { icon: AlertTriangle, color: "text-primary", title: "Negative stock forecast", sub: "Steel 16mm runs out in 4 days" },
                { icon: CheckCircle2, color: "text-[color:var(--status-green)]", title: "Production Order PO-2511-012 completed", sub: "PR-2402 · 6 elements · 18.9 m³" },
              ].map((a,i) => (
                <div key={i} className="px-4 py-2.5 flex items-start gap-3 hover:bg-accent/5">
                  <a.icon className={`h-4 w-4 mt-0.5 ${a.color}`} />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{a.title}</div>
                    <div className="text-xs text-muted-foreground mono">{a.sub}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatCard label="Contract Value · Active" value={fmtINR(355_500_000)} hint="4 ongoing projects" />
          <StatCard label="Billed YTD" value={fmtINR(184_200_000)} accent="accent" />
          <StatCard label="Cost Variance" value="-2.4%" hint="Better than estimate" accent="green" />
          <StatCard label="Steel Density · Avg" value="118 kg/m³" hint="Design: 122 · Tender: 115" />
        </div>
      </div>
    </div>
  );
}
