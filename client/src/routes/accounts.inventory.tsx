import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError } from "@/lib/db-errors";
import { PageHeader } from "@/components/PageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Package, Boxes, History, CheckCircle2, AlertCircle, TrendingUp, Layers } from "lucide-react";
import { fetchMergedLedgerAccounts } from "@/lib/ledger-accounts";

export const Route = createFileRoute("/accounts/inventory")({
  head: () => ({ meta: [{ title: "Real-Time Inventory Valuation · Precast ERP" }] }),
  component: InventoryPage,
});

function InventoryPage() {
  // Fetch Items
  const { data: items = [], isLoading: loadingItems } = useQuery({
    queryKey: ["item_master"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any).from("item_master").select("*").order("item_code");
        if (error) reportLoadError("items", error);
        if (!error && data) return data;
      } catch {}
      return [];
    },
  });

  // Fetch Stock Ledger Movements
  const { data: movements = [], isLoading: loadingMovements } = useQuery({
    queryKey: ["stock_ledger"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("stock_ledger")
          .select("*, item:item_master(item_code, item_name, unit_of_measure)")
          .order("movement_date", { ascending: false });
        if (error) reportLoadError("stock movements", error);
        if (!error && data) return data;
      } catch {}
      return [];
    },
  });

  // Fetch GL Balances for Reconciliation
  const { data: glBalances = [] } = useQuery({
    queryKey: ["inventory_gl_balances"],
    queryFn: async () => {
      const allAccounts = await fetchMergedLedgerAccounts();
      const matched = allAccounts.filter((a) => ["AST-020", "AST-030", "AST-040"].includes(a.account_code));

      let bals: any[] = [];
      try {
        const { data } = await (supabase as any).from("ledger_balances").select("*");
        if (data) bals = data;
      } catch {}

      const map = new Map<string, number>();
      bals.forEach((b: any) => {
        map.set(b.account_id, (map.get(b.account_id) || 0) + (Number(b.total_debit || 0) - Number(b.total_credit || 0)));
      });

      return matched.map((a: any) => ({
        ...a,
        gl_balance: (map.get(a.id) || 0) + Number(a.opening_balance || 0),
      }));
    },
  });

  // Stock Valuation Calculations
  const rawMatValuation = items.filter((i: any) => i.item_group === "Raw Material").reduce((sum: number, i: any) => sum + (Number(i.current_stock) * Number(i.standard_cost)), 0);
  const wipValuation = items.filter((i: any) => i.item_group === "WIP").reduce((sum: number, i: any) => sum + (Number(i.current_stock) * Number(i.standard_cost)), 0);
  const fgValuation = items.filter((i: any) => i.item_group === "Finished Good").reduce((sum: number, i: any) => sum + (Number(i.current_stock) * Number(i.standard_cost)), 0);
  const totalStockValuation = rawMatValuation + wipValuation + fgValuation;

  // GL Inventory Accounts Sum
  const totalGLInventory = glBalances.reduce((sum: number, a: any) => sum + Number(a.gl_balance || 0), 0);
  const isReconciled = Math.abs(totalStockValuation - totalGLInventory) < 0.01;

  // Total Receipts vs Total Issues
  const totalReceipts = movements.filter((m: any) => Number(m.quantity) > 0).reduce((sum: number, m: any) => sum + Number(m.total_value), 0);
  const totalIssues = movements.filter((m: any) => Number(m.quantity) < 0).reduce((sum: number, m: any) => sum + Number(m.total_value), 0);

  return (
    <div className="space-y-6 max-w-6xl">
      <PageHeader
        title="Real-Time Inventory Valuation & GL Reconciliation"
      />

      {/* Real-Time Valuation Summary KPI Cards */}
      <div className="grid grid-cols-4 gap-4">
        <div className="bg-white border border-zinc-200 rounded-lg p-4 shadow-sm">
          <div className="flex items-center justify-between text-zinc-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Raw Material Stock</span>
            <Package className="h-4 w-4 text-amber-500" />
          </div>
          <h3 className="text-xl font-mono font-bold text-zinc-900">₹ {rawMatValuation.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</h3>
          <p className="text-[10px] text-zinc-400 mt-1">GL Acct: AST-020</p>
        </div>

        <div className="bg-white border border-zinc-200 rounded-lg p-4 shadow-sm">
          <div className="flex items-center justify-between text-zinc-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">WIP Inventory</span>
            <Layers className="h-4 w-4 text-purple-500" />
          </div>
          <h3 className="text-xl font-mono font-bold text-zinc-900">₹ {wipValuation.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</h3>
          <p className="text-[10px] text-zinc-400 mt-1">GL Acct: AST-030</p>
        </div>

        <div className="bg-white border border-zinc-200 rounded-lg p-4 shadow-sm">
          <div className="flex items-center justify-between text-zinc-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Finished Goods</span>
            <Boxes className="h-4 w-4 text-blue-500" />
          </div>
          <h3 className="text-xl font-mono font-bold text-zinc-900">₹ {fgValuation.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</h3>
          <p className="text-[10px] text-zinc-400 mt-1">GL Acct: AST-040</p>
        </div>

        <div className="bg-white border border-zinc-200 rounded-lg p-4 shadow-sm bg-gradient-to-br from-zinc-900 to-zinc-800 text-white">
          <div className="flex items-center justify-between text-zinc-400 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-300">Total Book Value</span>
            <TrendingUp className="h-4 w-4 text-emerald-400" />
          </div>
          <h3 className="text-xl font-mono font-bold text-emerald-400">₹ {totalStockValuation.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</h3>
          <p className="text-[10px] text-zinc-400 mt-1">Real-Time Asset Total</p>
        </div>
      </div>

      {/* GL Control Account Reconciliation Status Banner */}
      <div className={`p-4 rounded-lg border flex items-center justify-between shadow-sm ${
        isReconciled ? "bg-emerald-50 border-emerald-200 text-emerald-900" : "bg-amber-50 border-amber-200 text-amber-900"
      }`}>
        <div className="flex items-center gap-3">
          {isReconciled ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-600 flex-shrink-0" />
          ) : (
            <AlertCircle className="h-5 w-5 text-amber-600 flex-shrink-0" />
          )}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider">
              {isReconciled ? "GL Inventory Control Accounts Fully Reconciled" : "GL Inventory Reconciliation Variance Detected"}
            </h4>
            <p className="text-xs text-zinc-600 mt-0.5">
              Stock Valuation (₹{totalStockValuation.toLocaleString("en-IN")}) vs General Ledger Inventory Accounts (₹{totalGLInventory.toLocaleString("en-IN")})
            </p>
          </div>
        </div>

        <div className="text-right font-mono text-xs font-bold">
          Diff: ₹ {Math.abs(totalStockValuation - totalGLInventory).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
        </div>
      </div>

      <Tabs defaultValue="items" className="bg-white border border-zinc-200 rounded-lg p-5 shadow-sm">
        <TabsList className="bg-zinc-100 p-1 mb-4">
          <TabsTrigger value="items" className="text-xs font-bold">
            <Boxes className="h-3.5 w-3.5 mr-2" /> Item Valuation Matrix
          </TabsTrigger>
          <TabsTrigger value="movements" className="text-xs font-bold">
            <History className="h-3.5 w-3.5 mr-2" /> Stock Ledger (Real-Time Journals)
          </TabsTrigger>
        </TabsList>

        <TabsContent value="items">
          {loadingItems ? (
            <div className="h-32 flex items-center justify-center text-zinc-400 font-medium">Loading valuation matrix...</div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center text-zinc-400 text-sm">No items in inventory. Add items to start real-time tracking.</div>
          ) : (
            <div className="border border-zinc-200 rounded-md overflow-hidden">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-zinc-100 border-b border-zinc-200 font-sans font-bold uppercase tracking-wider text-zinc-700">
                  <tr>
                    <th className="px-4 py-2.5">Item Code</th>
                    <th className="px-4 py-2.5">Item Name</th>
                    <th className="px-4 py-2.5">Category</th>
                    <th className="px-4 py-2.5">Method</th>
                    <th className="px-4 py-2.5 text-right">Unit Rate (₹)</th>
                    <th className="px-4 py-2.5 text-right">Current Stock</th>
                    <th className="px-4 py-2.5 text-right">Book Value (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {items.map((item: any) => {
                    const totalVal = Number(item.current_stock) * Number(item.standard_cost);
                    return (
                      <tr key={item.id} className="hover:bg-zinc-50/50">
                        <td className="px-4 py-2 font-bold text-zinc-900">{item.item_code}</td>
                        <td className="px-4 py-2 font-sans font-semibold text-zinc-900">{item.item_name}</td>
                        <td className="px-4 py-2 font-sans">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            item.item_group === 'Raw Material' ? 'bg-amber-100 text-amber-700' :
                            item.item_group === 'WIP' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'
                          }`}>
                            {item.item_group}
                          </span>
                        </td>
                        <td className="px-4 py-2 font-sans text-zinc-500">
                          <span className="bg-zinc-100 px-1.5 py-0.5 rounded text-[10px] font-mono">{item.valuation_method}</span>
                        </td>
                        <td className="px-4 py-2 text-right">₹ {Number(item.standard_cost).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                        <td className="px-4 py-2 text-right font-bold text-zinc-900">{Number(item.current_stock).toLocaleString("en-IN")} {item.unit_of_measure}</td>
                        <td className="px-4 py-2 text-right font-bold text-emerald-700">₹ {totalVal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="movements">
          {loadingMovements ? (
            <div className="h-32 flex items-center justify-center text-zinc-400 font-medium">Loading stock ledger...</div>
          ) : movements.length === 0 ? (
            <div className="py-12 text-center text-zinc-400 text-sm">No stock movements recorded yet.</div>
          ) : (
            <div className="border border-zinc-200 rounded-md overflow-hidden">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-zinc-100 border-b border-zinc-200 font-sans font-bold uppercase tracking-wider text-zinc-700">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Movement Type</th>
                    <th className="px-4 py-2.5">Item</th>
                    <th className="px-4 py-2.5">Ref #</th>
                    <th className="px-4 py-2.5 text-right">Quantity</th>
                    <th className="px-4 py-2.5 text-right">Unit Rate (₹)</th>
                    <th className="px-4 py-2.5 text-right">Total Line Value (₹)</th>
                    <th className="px-4 py-2.5 text-center">Auto GL Journal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {movements.map((m: any) => (
                    <tr key={m.id} className="hover:bg-zinc-50/50">
                      <td className="px-4 py-2 font-sans">{m.movement_date}</td>
                      <td className="px-4 py-2 font-sans font-semibold">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          m.quantity > 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                        }`}>
                          {m.movement_type}
                        </span>
                      </td>
                      <td className="px-4 py-2 font-sans font-semibold">{m.item?.item_name || "Item"} ({m.item?.item_code})</td>
                      <td className="px-4 py-2 font-bold">{m.reference_no}</td>
                      <td className={`px-4 py-2 text-right font-bold ${m.quantity > 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {m.quantity > 0 ? `+${m.quantity}` : m.quantity} {m.item?.unit_of_measure}
                      </td>
                      <td className="px-4 py-2 text-right">₹ {Number(m.unit_cost).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                      <td className="px-4 py-2 text-right font-bold">₹ {Number(m.total_value).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                      <td className="px-4 py-2 text-center font-sans">
                        {m.journal_entry_id ? (
                          <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded text-[10px] font-bold border border-emerald-200">
                            <CheckCircle2 className="h-3 w-3" /> Auto-Posted
                          </span>
                        ) : (
                          <span className="text-zinc-400 text-[10px] font-mono">Manual / Legacy</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
