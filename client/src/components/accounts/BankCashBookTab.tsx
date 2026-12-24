import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError } from "@/lib/db-errors";

/**
 * Bank & Cash Book: read-only list of journal lines on bank and cash ledgers.
 * Entries are made in Bank Vouchers, which posts the journal.
 * To be confirmed with the accounts team; which ledgers count as bank/cash is only this list.
 */
const BANK_CASH_GROUPS = ["Bank Accounts", "Bank OD A/c", "Cash-in-Hand", "Cash & Bank"];
const ROW_LIMIT = 500;

export function BankCashBookTab() {
  const { data: lines = [], isLoading, isError } = useQuery({
    queryKey: ["bank_cash_book_lines"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("journal_lines")
        .select("id, debit_amount, credit_amount, created_at, entry:journal_entries!inner(entry_date, entry_no, narration, status), account:ledger_accounts!inner(account_name, sub_group), cost_centre:cost_centre_master(cost_centre)")
        .in("account.sub_group", BANK_CASH_GROUPS)
        .neq("entry.status", "Draft")
        .order("created_at", { ascending: false })
        .limit(ROW_LIMIT);
      if (error) {
        reportLoadError("bank and cash entries", error);
        throw error;
      }
      return (data || []) as any[];
    },
  });

  const money = (v: any) => (Number(v) > 0 ? `₹ ${Number(v).toLocaleString("en-IN")}` : "-");

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        Read-only, latest {ROW_LIMIT} entries. To add a payment or receipt, use{" "}
        <Link to="/accounts/bank-vouchers" className="font-semibold text-primary underline">Bank Vouchers</Link>.
      </p>
      <div className="overflow-x-auto border border-zinc-200 rounded-lg bg-white dark:bg-slate-950 shadow-sm">
        {isLoading ? (
          <div className="p-8 text-center text-muted-foreground">Loading bank and cash entries...</div>
        ) : isError ? (
          <div className="p-8 text-center text-red-700 dark:text-red-400">Bank and cash entries could not be loaded.</div>
        ) : lines.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground italic">No transactions recorded.</div>
        ) : (
          <table className="w-full text-[13px] text-left">
            <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-700 font-bold uppercase tracking-wider text-[9px]">
              <tr>
                <th className="px-4 py-3 border-r border-zinc-200 w-32">Date</th>
                <th className="px-4 py-3 border-r border-zinc-200">Account</th>
                <th className="px-4 py-3 border-r border-zinc-200">Cost Centre</th>
                <th className="px-4 py-3 border-r border-zinc-200 w-44">Journal No.</th>
                <th className="px-4 py-3 border-r border-zinc-200">Narration</th>
                <th className="px-4 py-3 border-r border-zinc-200 text-right w-36">Receipt (Dr)</th>
                <th className="px-4 py-3 text-right w-36">Payment (Cr)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 text-zinc-800 font-mono text-[12px]">
              {lines.map((row) => (
                <tr key={row.id} className="hover:bg-zinc-50 transition-colors">
                  <td className="px-4 py-2.5 font-sans border-r border-zinc-200">{row.entry?.entry_date}</td>
                  <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900 border-r border-zinc-200">{row.account?.account_name}</td>
                  <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-600">{row.cost_centre?.cost_centre || "-"}</td>
                  <td className="px-4 py-2.5 border-r border-zinc-200 font-semibold">{row.entry?.entry_no || "-"}</td>
                  <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-500 text-xs">{row.entry?.narration || "-"}</td>
                  <td className="px-4 py-2.5 text-right border-r border-zinc-200 text-green-700 dark:text-green-400 font-bold">{money(row.debit_amount)}</td>
                  <td className="px-4 py-2.5 text-right text-red-700 dark:text-red-400 font-bold">{money(row.credit_amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
