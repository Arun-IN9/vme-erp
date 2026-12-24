import { createFileRoute } from "@tanstack/react-router";
import type * as React from "react";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { rebar } from "@/lib/mock";

export const Route = createFileRoute("/bbs")({
  head: () => ({ meta: [{ title: "BBS · Precast ERP" }] }),
  component: () => {
    const totalWt = rebar.reduce((s,r)=>s+r.weight,0);
    const totalQty = rebar.reduce((s,r)=>s+r.qty,0);
    return (
      <div>
        <PageHeader title="Bar Bending Schedule" />
        <div className="p-6 space-y-5">
          <div className="grid md:grid-cols-4 gap-3">
            <StatCard label="Total Bars" value={totalQty} />
            <StatCard label="Total Weight" value={`${totalWt.toFixed(1)} kg`} accent="accent" />
            <StatCard label="Unique Shapes" value={rebar.length} />
            <StatCard label="Avg Length" value={`${(rebar.reduce((s,r)=>s+r.length,0)/rebar.length).toFixed(0)} mm`} />
          </div>
          <div className="border border-border rounded-sm bg-card overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-muted/30 border-b border-border"><tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                <th className="text-left px-4 py-2.5">Bar Mark</th><th className="text-left">Shape Code</th><th className="text-center">Shape</th><th className="text-right">Ø (mm)</th><th className="text-right">Length (mm)</th><th className="text-right">Qty</th><th className="text-right px-4">Weight (kg)</th>
              </tr></thead>
              <tbody>{rebar.map(r=>(
                <tr key={r.bar} className="border-b border-border/60 hover:bg-accent/5">
                  <td className="px-4 py-3 mono text-primary">{r.bar}</td>
                  <td className="mono text-xs">{r.shape}</td>
                  <td><ShapeIcon code={r.shape}/></td>
                  <td className="text-right tabular">{r.dia}</td>
                  <td className="text-right tabular">{r.length}</td>
                  <td className="text-right tabular">{r.qty}</td>
                  <td className="text-right tabular px-4">{r.weight}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      </div>
    );
  },
});

function ShapeIcon({code}:{code:string}) {
  const shapes: Record<string, React.ReactNode> = {
    "00": <line x1="6" y1="16" x2="58" y2="16" stroke="currentColor" strokeWidth="2"/>,
    "21": <polyline points="6,22 14,10 50,10 58,22" fill="none" stroke="currentColor" strokeWidth="2"/>,
    "37": <polyline points="6,22 12,10 30,10 30,22" fill="none" stroke="currentColor" strokeWidth="2"/>,
    "51": <polyline points="6,22 6,10 58,10 58,22" fill="none" stroke="currentColor" strokeWidth="2"/>,
    "13": <rect x="10" y="8" width="44" height="16" fill="none" stroke="currentColor" strokeWidth="2"/>,
  };
  return <svg viewBox="0 0 64 32" className="h-7 w-16 mx-auto text-primary">{shapes[code] ?? shapes["00"]}</svg>;
}
