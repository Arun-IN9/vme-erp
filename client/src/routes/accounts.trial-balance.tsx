import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState } from "react";
import { Scale, CheckCircle2, AlertCircle } from "lucide-react";
import { fetchMergedLedgerAccounts } from "@/lib/ledger-accounts";

export const Route = createFileRoute("/accounts/trial-balance")({
  head: () => ({ meta: [{ title: "Trial Balance · Precast ERP" }] }),
  component: TrialBalancePage,
});

type BalanceRow = {
  account_code: string;
  account_name: string;
  account_group: string;
  sub_group: string;
  account_type: "Debit" | "Credit";
  opening_balance: number;
  total_debit: number;
  total_credit: number;
  closing_debit: number;
  closing_credit: number;
};

function TrialBalancePage() {
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>("all");

  // Fetch Fiscal Periods
  const { data: periods = [] } = useQuery({
    queryKey: ["fiscal_periods"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any).from("fiscal_periods").select("*").order("start_date");
        if (!error && data) return data;
      } catch {}
      return [];
    },
  });

  // Fetch Balances
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["trial_balance_rows", selectedPeriodId],
    refetchOnMount: "always",
    queryFn: async () => {
      const accts = await fetchMergedLedgerAccounts();

      let balQuery = (supabase as any).from("ledger_balances").select("*");
      if (selectedPeriodId !== "all") {
        balQuery = balQuery.eq("period_id", selectedPeriodId);
      }
      const { data: bals, error: bErr } = await balQuery;
      if (bErr) throw bErr;

      const map = new Map<string, { dr: number; cr: number }>();
      (bals || []).forEach((b: any) => {
        const curr = map.get(b.account_id) || { dr: 0, cr: 0 };
        map.set(b.account_id, {
          dr: curr.dr + Number(b.total_debit || 0),
          cr: curr.cr + Number(b.total_credit || 0),
        });
      });

      const result: BalanceRow[] = accts.map((a: any) => {
        const b = map.get(a.id) || { dr: 0, cr: 0 };
        const op = Number(a.opening_balance || 0);
        let totalDr = b.dr;
        let totalCr = b.cr;

        if (a.account_type === "Debit") {
          totalDr += op;
        } else {
          totalCr += op;
        }

        const net = totalDr - totalCr;
        return {
          account_code: a.account_code,
          account_name: a.account_name,
          account_group: a.account_group,
          sub_group: a.sub_group,
          account_type: a.account_type,
          opening_balance: op,
          total_debit: b.dr,
          total_credit: b.cr,
          closing_debit: net > 0 ? net : 0,
          closing_credit: net < 0 ? Math.abs(net) : 0,
        };
      });

      return result;
    },
  });

  const grandTotalDebit = rows.reduce((sum, r) => sum + r.closing_debit, 0);
  const grandTotalCredit = rows.reduce((sum, r) => sum + r.closing_credit, 0);
  const isBalanced = Math.abs(grandTotalDebit - grandTotalCredit) < 0.01;

  return (
    <div className="p-3.5 sm:p-4 space-y-3 w-full">
      <div className="bg-card border border-border rounded-md p-4 sm:p-5 space-y-4 w-full">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-xs font-bold text-zinc-700 uppercase">Filter Period:</span>
            <Select value={selectedPeriodId} onValueChange={setSelectedPeriodId}>
              <SelectTrigger className="w-56 h-8 text-xs font-medium">
                <SelectValue placeholder="All Periods (Cumulative)" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Periods (Cumulative)</SelectItem>
                {periods.map((p: any) => (
                  <SelectItem key={p.id} value={p.id}>{p.period_name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className={`flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold ${
            isBalanced ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-rose-50 text-rose-700 border border-rose-200"
          }`}>
            {isBalanced ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" /> General Ledger is Balanced
              </>
            ) : (
              <>
                <AlertCircle className="h-4 w-4 text-rose-600" /> Out of Balance (Diff: ₹{Math.abs(grandTotalDebit - grandTotalCredit).toFixed(2)})
              </>
            )}
          </div>
        </div>

        {isLoading ? (
          <div className="h-48 flex items-center justify-center text-zinc-400 font-medium">Loading trial balance...</div>
        ) : (
          <div className="border border-zinc-200 rounded-md overflow-hidden">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-zinc-100 border-b border-zinc-200 font-sans font-bold uppercase tracking-wider text-zinc-700">
                <tr>
                  <th className="px-4 py-2.5 w-28">Code</th>
                  <th className="px-4 py-2.5">Account Name</th>
                  <th className="px-4 py-2.5 w-36">Group</th>
                  <th className="px-4 py-2.5 w-32 text-right">Debit (₹)</th>
                  <th className="px-4 py-2.5 w-32 text-right">Credit (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {rows.map((row) => (
                  <tr key={row.account_code} className="hover:bg-zinc-50/50">
                    <td className="px-4 py-2 font-bold text-zinc-900">{row.account_code}</td>
                    <td className="px-4 py-2 font-sans font-medium text-zinc-900">{row.account_name}</td>
                    <td className="px-4 py-2 font-sans text-zinc-500">{row.account_group} / {row.sub_group}</td>
                    <td className="px-4 py-2 text-right text-emerald-700 font-semibold">
                      {row.closing_debit > 0 ? `₹ ${row.closing_debit.toLocaleString("en-IN", { minimumFractionDigits: 2 })}` : "-"}
                    </td>
                    <td className="px-4 py-2 text-right text-blue-700 font-semibold">
                      {row.closing_credit > 0 ? `₹ ${row.closing_credit.toLocaleString("en-IN", { minimumFractionDigits: 2 })}` : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-zinc-100 border-t-2 border-zinc-300 font-bold font-sans">
                <tr>
                  <td colSpan={3} className="px-4 py-3 text-right text-zinc-800 uppercase tracking-wider">Grand Total:</td>
                  <td className="px-4 py-3 text-right font-mono text-sm text-emerald-800">
                    ₹ {grandTotalDebit.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-sm text-blue-800">
                    ₹ {grandTotalCredit.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
