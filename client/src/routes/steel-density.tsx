import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, StatCard } from "@/components/PageHeader";

export const Route = createFileRoute("/steel-density")({
  head: () => ({ meta: [{ title: "Steel Density · Precast ERP" }] }),
  component: () => {
    const rows = [
      { el:"Wall · L1", tender:108, design:115, actual:118 },
      { el:"Slab · L2", tender:95, design:102, actual:101 },
      { el:"Beam · L3", tender:148, design:156, actual:162 },
      { el:"Column · L1", tender:182, design:188, actual:186 },
      { el:"Stair · L2", tender:88, design:92, actual:90 },
    ];
    return (
      <div>
        <PageHeader title="Steel Density Analysis" />
        <div className="p-6 space-y-5">
          <div className="grid md:grid-cols-3 gap-3">
            <StatCard label="Tender Density · Avg" value="115 kg/m³" />
            <StatCard label="Design Density · Avg" value="122 kg/m³" accent="accent" />
            <StatCard label="Actual Density · Avg" value="118 kg/m³" accent="green" hint="Below design" />
          </div>
          <div className="border border-border rounded-sm bg-card overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-muted/30 border-b border-border"><tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                <th className="text-left px-4 py-2.5">Element Group</th><th className="text-right">Tender (kg/m³)</th><th className="text-right">Design (kg/m³)</th><th className="text-right">Actual (kg/m³)</th><th className="text-right px-4">Δ vs Tender</th>
              </tr></thead>
              <tbody>{rows.map(r=>{
                const v = r.actual-r.tender;
                return (
                  <tr key={r.el} className="border-b border-border/60 hover:bg-accent/5">
                    <td className="px-4 py-2.5 font-medium">{r.el}</td>
                    <td className="text-right tabular">{r.tender}</td>
                    <td className="text-right tabular">{r.design}</td>
                    <td className="text-right tabular text-primary font-semibold">{r.actual}</td>
                    <td className={`text-right tabular px-4 ${v>0?"text-destructive":"text-[color:var(--status-green)]"}`}>{v>0?"+":""}{v}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        </div>
      </div>
    );
  },
});
