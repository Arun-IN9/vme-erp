import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TrendingUp, PieChart, FileText } from "lucide-react";
import { fetchMergedLedgerAccounts } from "@/lib/ledger-accounts";

export const Route = createFileRoute("/accounts/financial-reports")({
  head: () => ({ meta: [{ title: "Financial & Costing Statements · Precast ERP" }] }),
  component: FinancialReportsPage,
});

function FinancialReportsPage() {
  const { data: accounts = [], isLoading } = useQuery({
    queryKey: ["ledger_accounts"],
    queryFn: () => fetchMergedLedgerAccounts(),
  });

  const { data: balances = [] } = useQuery({
    queryKey: ["ledger_balances"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("ledger_balances").select("*");
      if (error) throw error;
      return data || [];
    },
  });

  // Calculate Group Totals
  const balMap = new Map<string, number>();
  balances.forEach((b: any) => {
    const net = Number(b.total_debit || 0) - Number(b.total_credit || 0);
    balMap.set(b.account_id, (balMap.get(b.account_id) || 0) + net);
  });

  const revenueAccts = accounts.filter((a: any) => a.account_group === "Revenue");
  const expenseAccts = accounts.filter((a: any) => a.account_group === "Expense");
  const assetAccts = accounts.filter((a: any) => a.account_group === "Asset");
  const liabilityAccts = accounts.filter((a: any) => a.account_group === "Liability");
  const equityAccts = accounts.filter((a: any) => a.account_group === "Equity");

  const totalRevenue = revenueAccts.reduce((sum: number, a: any) => sum + Math.abs(balMap.get(a.id) || Number(a.opening_balance || 0)), 0);
  const totalExpense = expenseAccts.reduce((sum: number, a: any) => sum + Math.abs(balMap.get(a.id) || Number(a.opening_balance || 0)), 0);
  const netProfit = totalRevenue - totalExpense;

  const totalAssets = assetAccts.reduce((sum: number, a: any) => sum + Math.abs(balMap.get(a.id) || Number(a.opening_balance || 0)), 0);
  const totalLiabilities = liabilityAccts.reduce((sum: number, a: any) => sum + Math.abs(balMap.get(a.id) || Number(a.opening_balance || 0)), 0);
  const totalEquity = equityAccts.reduce((sum: number, a: any) => sum + Math.abs(balMap.get(a.id) || Number(a.opening_balance || 0)), 0) + netProfit;

  return (
    <div className="space-y-6 max-w-6xl">
      <PageHeader
        title="Financial Statements & Costing Reports"
      />

      <Tabs defaultValue="pnl" className="bg-white border border-zinc-200 rounded-lg p-5 shadow-sm">
        <TabsList className="bg-zinc-100 p-1 mb-6">
          <TabsTrigger value="pnl" className="text-xs font-bold">
            <TrendingUp className="h-3.5 w-3.5 mr-2" /> Profit & Loss Statement
          </TabsTrigger>
          <TabsTrigger value="balance-sheet" className="text-xs font-bold">
            <PieChart className="h-3.5 w-3.5 mr-2" /> Balance Sheet
          </TabsTrigger>
        </TabsList>

        {/* Profit & Loss Tab */}
        <TabsContent value="pnl">
          {isLoading ? (
            <div className="h-48 flex items-center justify-center text-zinc-400 font-medium">Generating Profit & Loss Statement...</div>
          ) : (
            <div className="space-y-6 max-w-3xl">
              {/* Revenue */}
              <div className="border border-zinc-200 rounded-md overflow-hidden">
                <div className="bg-green-50 px-4 py-2.5 border-b border-zinc-200 flex justify-between items-center">
                  <h4 className="font-bold text-sm text-green-900 uppercase">Revenue / Income</h4>
                  <span className="font-mono font-bold text-green-900 text-sm">₹ {totalRevenue.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                </div>
                <table className="w-full text-xs font-mono">
                  <tbody className="divide-y divide-zinc-200">
                    {revenueAccts.map((a: any) => {
                      const val = Math.abs(balMap.get(a.id) || Number(a.opening_balance || 0));
                      return (
                        <tr key={a.id} className="hover:bg-zinc-50/50">
                          <td className="px-4 py-2 font-bold text-zinc-900">{a.account_code}</td>
                          <td className="px-4 py-2 font-sans font-medium">{a.account_name} ({a.sub_group})</td>
                          <td className="px-4 py-2 text-right font-bold">₹ {val.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Expenses */}
              <div className="border border-zinc-200 rounded-md overflow-hidden">
                <div className="bg-amber-50 px-4 py-2.5 border-b border-zinc-200 flex justify-between items-center">
                  <h4 className="font-bold text-sm text-amber-900 uppercase">Operating Expenses & COGS</h4>
                  <span className="font-mono font-bold text-amber-900 text-sm">₹ {totalExpense.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                </div>
                <table className="w-full text-xs font-mono">
                  <tbody className="divide-y divide-zinc-200">
                    {expenseAccts.map((a: any) => {
                      const val = Math.abs(balMap.get(a.id) || Number(a.opening_balance || 0));
                      return (
                        <tr key={a.id} className="hover:bg-zinc-50/50">
                          <td className="px-4 py-2 font-bold text-zinc-900">{a.account_code}</td>
                          <td className="px-4 py-2 font-sans font-medium">{a.account_name} ({a.sub_group})</td>
                          <td className="px-4 py-2 text-right font-bold">₹ {val.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Net Profit Summary */}
              <div className={`p-4 rounded-lg border flex items-center justify-between font-bold text-base ${
                netProfit >= 0 ? 'bg-emerald-100 text-emerald-950 border-emerald-300' : 'bg-rose-100 text-rose-950 border-rose-300'
              }`}>
                <span>Net Profit / (Loss)</span>
                <span className="font-mono text-xl">₹ {netProfit.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
              </div>
            </div>
          )}
        </TabsContent>

        {/* Balance Sheet Tab */}
        <TabsContent value="balance-sheet">
          {isLoading ? (
            <div className="h-48 flex items-center justify-center text-zinc-400 font-medium">Generating Balance Sheet...</div>
          ) : (
            <div className="grid grid-cols-2 gap-6">
              {/* Assets */}
              <div className="border border-zinc-200 rounded-md overflow-hidden space-y-0">
                <div className="bg-blue-50 px-4 py-2.5 border-b border-zinc-200 flex justify-between items-center">
                  <h4 className="font-bold text-sm text-blue-900 uppercase">Assets</h4>
                  <span className="font-mono font-bold text-blue-900 text-sm">₹ {totalAssets.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                </div>
                <table className="w-full text-xs font-mono">
                  <tbody className="divide-y divide-zinc-200">
                    {assetAccts.map((a: any) => {
                      const val = Math.abs(balMap.get(a.id) || Number(a.opening_balance || 0));
                      return (
                        <tr key={a.id} className="hover:bg-zinc-50/50">
                          <td className="px-4 py-2 font-bold text-zinc-900">{a.account_code}</td>
                          <td className="px-4 py-2 font-sans font-medium">{a.account_name}</td>
                          <td className="px-4 py-2 text-right font-bold">₹ {val.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Liabilities & Equity */}
              <div className="space-y-6">
                <div className="border border-zinc-200 rounded-md overflow-hidden">
                  <div className="bg-purple-50 px-4 py-2.5 border-b border-zinc-200 flex justify-between items-center">
                    <h4 className="font-bold text-sm text-purple-900 uppercase">Liabilities</h4>
                    <span className="font-mono font-bold text-purple-900 text-sm">₹ {totalLiabilities.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                  </div>
                  <table className="w-full text-xs font-mono">
                    <tbody className="divide-y divide-zinc-200">
                      {liabilityAccts.map((a: any) => {
                        const val = Math.abs(balMap.get(a.id) || Number(a.opening_balance || 0));
                        return (
                          <tr key={a.id} className="hover:bg-zinc-50/50">
                            <td className="px-4 py-2 font-bold text-zinc-900">{a.account_code}</td>
                            <td className="px-4 py-2 font-sans font-medium">{a.account_name}</td>
                            <td className="px-4 py-2 text-right font-bold">₹ {val.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="border border-zinc-200 rounded-md overflow-hidden">
                  <div className="bg-zinc-100 px-4 py-2.5 border-b border-zinc-200 flex justify-between items-center">
                    <h4 className="font-bold text-sm text-zinc-900 uppercase">Equity & Retained Earnings</h4>
                    <span className="font-mono font-bold text-zinc-900 text-sm">₹ {totalEquity.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                  </div>
                  <table className="w-full text-xs font-mono">
                    <tbody className="divide-y divide-zinc-200">
                      {equityAccts.map((a: any) => {
                        const val = Math.abs(balMap.get(a.id) || Number(a.opening_balance || 0));
                        return (
                          <tr key={a.id} className="hover:bg-zinc-50/50">
                            <td className="px-4 py-2 font-bold text-zinc-900">{a.account_code}</td>
                            <td className="px-4 py-2 font-sans font-medium">{a.account_name}</td>
                            <td className="px-4 py-2 text-right font-bold">₹ {val.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                          </tr>
                        );
                      })}
                      <tr className="bg-zinc-50/80 font-bold">
                        <td className="px-4 py-2 text-zinc-900">RE-001</td>
                        <td className="px-4 py-2 font-sans">Current Period Net Profit</td>
                        <td className="px-4 py-2 text-right text-emerald-700">₹ {netProfit.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
