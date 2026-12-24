import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError } from "@/lib/db-errors";
import { PageHeader } from "@/components/PageHeader";
import { Layers, Cpu } from "lucide-react";

export const Route = createFileRoute("/accounts/bom")({
  head: () => ({ meta: [{ title: "Bill of Materials (BOM) & Costing · Precast ERP" }] }),
  component: BomPage,
});

function BomPage() {
  const { data: boms = [], isLoading } = useQuery({
    queryKey: ["bom_master"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("bom_master")
        .select("*, finished_good:item_master(item_code, item_name, unit_of_measure), items:bom_items(*, component:item_master(item_code, item_name, unit_of_measure)), routing:routing_operations(*)")
        .order("created_at", { ascending: false });
      if (error) { reportLoadError("bills of materials", error); throw error; }
      return data || [];
    },
  });

  return (
    <div className="space-y-6 max-w-6xl">
      <PageHeader
        title="Bill of Materials (BOM) & Routing"
      />

      {isLoading ? (
        <div className="h-48 flex items-center justify-center text-zinc-400 font-medium">Loading BOM master data...</div>
      ) : boms.length === 0 ? (
        <div className="bg-white border border-zinc-200 rounded-lg p-12 text-center text-zinc-400 text-sm">
          No Bill of Materials created yet. Define BOMs to perform standard cost roll-ups.
        </div>
      ) : (
        <div className="space-y-6">
          {boms.map((bom: any) => (
            <div key={bom.id} className="bg-white border border-zinc-200 rounded-lg p-6 space-y-4 shadow-sm">
              <div className="flex items-center justify-between border-b border-zinc-200 pb-4">
                <div>
                  <h3 className="text-base font-bold text-zinc-900 flex items-center gap-2">
                    <Layers className="h-5 w-5 text-blue-600" />
                    {bom.finished_good?.item_name} ({bom.finished_good?.item_code})
                    <span className="text-xs font-semibold bg-zinc-100 px-2 py-0.5 rounded border border-zinc-200 text-zinc-700">
                      {bom.bom_version}
                    </span>
                  </h3>
                  <p className="text-xs text-zinc-500 mt-0.5">{bom.description || "Standard Production BOM"}</p>
                </div>

                <div className="text-right">
                  <span className="text-[11px] font-bold text-zinc-500 uppercase tracking-wider">Total Standard Cost</span>
                  <p className="text-2xl font-mono font-bold text-emerald-600">₹ {Number(bom.total_standard_cost).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</p>
                </div>
              </div>

              {/* Component Material Breakdown */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-zinc-700 uppercase tracking-wider">Raw Material Components</h4>
                <div className="border border-zinc-200 rounded-md overflow-hidden">
                  <table className="w-full text-left text-xs font-mono">
                    <thead className="bg-zinc-100 border-b border-zinc-200 font-sans font-bold uppercase tracking-wider text-zinc-700">
                      <tr>
                        <th className="px-4 py-2">Component Item</th>
                        <th className="px-4 py-2">UOM</th>
                        <th className="px-4 py-2 text-right">Qty Req.</th>
                        <th className="px-4 py-2 text-right">Standard Rate (₹)</th>
                        <th className="px-4 py-2 text-right">Total Component Cost (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200">
                      {bom.items?.map((item: any) => (
                        <tr key={item.id} className="hover:bg-zinc-50/50">
                          <td className="px-4 py-1.5 font-sans font-semibold text-zinc-900">{item.component?.item_name} ({item.component?.item_code})</td>
                          <td className="px-4 py-1.5 font-sans text-zinc-500">{item.component?.unit_of_measure}</td>
                          <td className="px-4 py-1.5 text-right font-bold text-zinc-900">{item.quantity_required}</td>
                          <td className="px-4 py-1.5 text-right">₹ {Number(item.unit_cost).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                          <td className="px-4 py-1.5 text-right font-bold text-emerald-700">₹ {Number(item.total_cost).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Routing Operations Breakdown */}
              {bom.routing && bom.routing.length > 0 && (
                <div className="space-y-2 pt-2">
                  <h4 className="text-xs font-bold text-zinc-700 uppercase tracking-wider flex items-center gap-1.5">
                    <Cpu className="h-3.5 w-3.5 text-zinc-500" /> Routing & Operation Overhead
                  </h4>
                  <div className="border border-zinc-200 rounded-md overflow-hidden">
                    <table className="w-full text-left text-xs font-mono">
                      <thead className="bg-zinc-100 border-b border-zinc-200 font-sans font-bold uppercase tracking-wider text-zinc-700">
                        <tr>
                          <th className="px-4 py-2">Seq</th>
                          <th className="px-4 py-2">Operation Name</th>
                          <th className="px-4 py-2 text-right">Std Labor Hrs</th>
                          <th className="px-4 py-2 text-right">Labor Rate (₹)</th>
                          <th className="px-4 py-2 text-right">Overhead Rate (₹)</th>
                          <th className="px-4 py-2 text-right">Operation Total (₹)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-200">
                        {bom.routing.map((op: any) => (
                          <tr key={op.id} className="hover:bg-zinc-50/50">
                            <td className="px-4 py-1.5 font-bold text-zinc-400">{op.operation_sequence}</td>
                            <td className="px-4 py-1.5 font-sans font-semibold text-zinc-900">{op.operation_name}</td>
                            <td className="px-4 py-1.5 text-right">{op.standard_labor_hours} hrs</td>
                            <td className="px-4 py-1.5 text-right">₹ {Number(op.standard_labor_rate).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                            <td className="px-4 py-1.5 text-right">₹ {Number(op.standard_overhead_rate).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                            <td className="px-4 py-1.5 text-right font-bold text-blue-700">₹ {Number(op.total_operation_cost).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
