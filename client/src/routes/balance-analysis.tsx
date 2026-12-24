import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { Progress } from "@/components/ui/progress";
import { fmtINR } from "@/lib/mock";

export const Route = createFileRoute("/balance-analysis")({
  head: () => ({ meta: [{ title: "Balance Analysis · Precast ERP" }] }),
  component: () => {
    const rows = [
      { proj: "PR-2401 Marina Bay Tower", done: 142, total: 248, conc: 384, steel: 46.2, cost: 18_400_000 },
      { proj: "PR-2402 Metro Depot Phase 2", done: 86, total: 124, conc: 168, steel: 22.4, cost: 9_200_000 },
      { proj: "PR-2310 Hospital Wing C", done: 220, total: 286, conc: 198, steel: 28.6, cost: 11_800_000 },
    ];
    return (
      <div>
        <PageHeader title="Balance Project Analysis" />
        <div className="p-6 space-y-5">
          <div className="grid md:grid-cols-4 gap-3">
            <StatCard label="Remaining Concrete" value="750 m³" accent="accent" />
            <StatCard label="Remaining Steel" value="97.2 MT" />
            <StatCard label="Remaining Cost" value={fmtINR(39_400_000)} accent="destructive" />
            <StatCard label="Pending Elements" value={310} />
          </div>
          <div className="space-y-3">
            {rows.map(r=>{
              const pct = Math.round(r.done/r.total*100);
              return (
                <div key={r.proj} className="border border-border rounded-sm bg-card p-4">
                  <div className="flex items-center justify-between mb-2">
                    <div className="font-semibold">{r.proj}</div>
                    <div className="text-xs mono text-muted-foreground">{r.done} / {r.total} elements · {pct}%</div>
                  </div>
                  <Progress value={pct} className="h-1.5" />
                  <div className="grid grid-cols-3 gap-4 mt-3 text-xs">
                    <div><div className="mono uppercase text-[10px] text-muted-foreground tracking-wider">Remaining Concrete</div><div className="tabular text-base font-semibold mt-0.5">{r.conc} m³</div></div>
                    <div><div className="mono uppercase text-[10px] text-muted-foreground tracking-wider">Remaining Steel</div><div className="tabular text-base font-semibold mt-0.5">{r.steel} MT</div></div>
                    <div><div className="mono uppercase text-[10px] text-muted-foreground tracking-wider">Remaining Cost</div><div className="tabular text-base font-semibold mt-0.5 text-primary">{fmtINR(r.cost)}</div></div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  },
});
