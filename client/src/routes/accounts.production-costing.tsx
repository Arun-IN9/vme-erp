import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError } from "@/lib/db-errors";
import { PageHeader } from "@/components/PageHeader";
import { Factory, AlertCircle, CheckCircle2 } from "lucide-react";

export const Route = createFileRoute("/accounts/production-costing")({
  head: () => ({ meta: [{ title: "Production Costing & Variances · Precast ERP" }] }),
  component: ProductionCostingPage,
});

function ProductionCostingPage() {
  const { data: orders = [], isLoading } = useQuery({
    queryKey: ["production_orders_costing"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("production_orders_costing")
        .select("*, finished_good:item_master(item_code, item_name, unit_of_measure)")
        .order("created_at", { ascending: false });
      if (error) { reportLoadError("production order costing", error); throw error; }
      return data || [];
    },
  });

  return (
    <div className="space-y-6 max-w-6xl">
      <PageHeader
        title="Production Order Costing & Variance Analysis"
      />

      {isLoading ? (
        <div className="h-48 flex items-center justify-center text-zinc-400 font-medium">Loading production order costing...</div>
      ) : orders.length === 0 ? (
        <div className="bg-white border border-zinc-200 rounded-lg p-12 text-center text-zinc-400 text-sm">
          No production orders in costing lifecycle yet. Release orders to track WIP accumulators and variances.
        </div>
      ) : (
        <div className="border border-zinc-200 rounded-md overflow-hidden bg-white shadow-sm">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-zinc-100 border-b border-zinc-200 font-sans font-bold uppercase tracking-wider text-zinc-700">
              <tr>
                <th className="px-4 py-3">Order #</th>
                <th className="px-4 py-3">Finished Good</th>
                <th className="px-4 py-3 text-center">Status</th>
                <th className="px-4 py-3 text-right">Target Qty</th>
                <th className="px-4 py-3 text-right">Material (₹)</th>
                <th className="px-4 py-3 text-right">Labor (₹)</th>
                <th className="px-4 py-3 text-right">Overhead (₹)</th>
                <th className="px-4 py-3 text-right">Total WIP (₹)</th>
                <th className="px-4 py-3 text-right">Variance (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {orders.map((o: any) => {
                const totalWip = Number(o.actual_material_cost) + Number(o.actual_labor_cost) + Number(o.actual_overhead_cost);
                const totalVariance = Number(o.material_price_variance) + Number(o.material_usage_variance) + Number(o.labor_efficiency_variance) + Number(o.overhead_variance);
                
                return (
                  <tr key={o.id} className="hover:bg-zinc-50/50">
                    <td className="px-4 py-2.5 font-bold text-zinc-900 flex items-center gap-1.5">
                      <Factory className="h-3.5 w-3.5 text-zinc-500" />
                      {o.order_no}
                    </td>
                    <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900">
                      {o.finished_good?.item_name} ({o.finished_good?.item_code})
                    </td>
                    <td className="px-4 py-2.5 text-center font-sans">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        o.status === 'Closed' ? 'bg-zinc-100 text-zinc-700' :
                        o.status === 'Completed' ? 'bg-emerald-100 text-emerald-700' :
                        'bg-amber-100 text-amber-700'
                      }`}>
                        {o.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-sans font-medium">{o.target_quantity} {o.finished_good?.unit_of_measure}</td>
                    <td className="px-4 py-2.5 text-right">₹ {Number(o.actual_material_cost).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                    <td className="px-4 py-2.5 text-right">₹ {Number(o.actual_labor_cost).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                    <td className="px-4 py-2.5 text-right">₹ {Number(o.actual_overhead_cost).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                    <td className="px-4 py-2.5 text-right font-bold text-zinc-950 bg-zinc-50/50">₹ {totalWip.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                    <td className={`px-4 py-2.5 text-right font-bold ${
                      totalVariance === 0 ? 'text-zinc-400' : totalVariance > 0 ? 'text-rose-600' : 'text-emerald-600'
                    }`}>
                      {totalVariance === 0 ? "-" : `₹ ${totalVariance.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
