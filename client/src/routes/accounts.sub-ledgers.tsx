import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError } from "@/lib/db-errors";
import { PageHeader } from "@/components/PageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Users, Building2, CreditCard } from "lucide-react";

export const Route = createFileRoute("/accounts/sub-ledgers")({
  head: () => ({ meta: [{ title: "Sub-Ledgers (AP / AR) · Precast ERP" }] }),
  component: SubLedgersPage,
});

function SubLedgersPage() {
  // Fetch Vendor Sub-Ledger Entries
  const { data: vendorEntries = [], isLoading: loadingVendors } = useQuery({
    queryKey: ["vendor_sub_ledger"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("vendor_sub_ledger")
        .select("*, vendor:subcontractor_master(name)")
        .order("entry_date", { ascending: false });
      if (error) { reportLoadError("vendor ledger", error); throw error; }
      return data || [];
    },
  });

  // Fetch Customer Sub-Ledger Entries
  const { data: customerEntries = [], isLoading: loadingCustomers } = useQuery({
    queryKey: ["customer_sub_ledger"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("customer_sub_ledger")
        .select("*, project:project_master(name)")
        .order("entry_date", { ascending: false });
      if (error) { reportLoadError("customer ledger", error); throw error; }
      return data || [];
    },
  });

  const totalAP = vendorEntries.reduce((sum: number, e: any) => sum + Number(e.credit - e.debit), 0);
  const totalAR = customerEntries.reduce((sum: number, e: any) => sum + Number(e.debit - e.credit), 0);

  return (
    <div className="space-y-6 max-w-6xl">
      <PageHeader
        title="Sub-Ledgers (Accounts Payable / Receivable)"
      />

      <div className="grid grid-cols-2 gap-4">
        <div className="bg-white border border-zinc-200 rounded-lg p-4 flex items-center justify-between shadow-sm">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-zinc-500">Total Accounts Payable (AP)</p>
            <h3 className="text-2xl font-mono font-bold text-rose-600 mt-1">₹ {totalAP.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">Reconciled with GL AP Control Account</p>
          </div>
          <div className="h-10 w-10 bg-rose-50 rounded-full flex items-center justify-center border border-rose-100">
            <Building2 className="h-5 w-5 text-rose-600" />
          </div>
        </div>

        <div className="bg-white border border-zinc-200 rounded-lg p-4 flex items-center justify-between shadow-sm">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-zinc-500">Total Accounts Receivable (AR)</p>
            <h3 className="text-2xl font-mono font-bold text-emerald-600 mt-1">₹ {totalAR.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">Reconciled with GL AR Control Account</p>
          </div>
          <div className="h-10 w-10 bg-emerald-50 rounded-full flex items-center justify-center border border-emerald-100">
            <Users className="h-5 w-5 text-emerald-600" />
          </div>
        </div>
      </div>

      <Tabs defaultValue="ap" className="bg-white border border-zinc-200 rounded-lg p-5">
        <TabsList className="bg-zinc-100 p-1 mb-4">
          <TabsTrigger value="ap" className="text-xs font-bold">
            <CreditCard className="h-3.5 w-3.5 mr-2" /> Vendor Sub-Ledger (AP)
          </TabsTrigger>
          <TabsTrigger value="ar" className="text-xs font-bold">
            <Users className="h-3.5 w-3.5 mr-2" /> Customer Sub-Ledger (AR)
          </TabsTrigger>
        </TabsList>

        <TabsContent value="ap">
          {loadingVendors ? (
            <div className="h-32 flex items-center justify-center text-zinc-400 font-medium">Loading AP sub-ledger...</div>
          ) : vendorEntries.length === 0 ? (
            <div className="py-12 text-center text-zinc-400 text-sm">No vendor sub-ledger entries found.</div>
          ) : (
            <div className="border border-zinc-200 rounded-md overflow-hidden">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-zinc-100 border-b border-zinc-200 font-sans font-bold uppercase tracking-wider text-zinc-700">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Vendor Name</th>
                    <th className="px-4 py-2.5">Doc Type</th>
                    <th className="px-4 py-2.5">Doc #</th>
                    <th className="px-4 py-2.5 text-right">Debit (₹)</th>
                    <th className="px-4 py-2.5 text-right">Credit (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {vendorEntries.map((e: any) => (
                    <tr key={e.id} className="hover:bg-zinc-50/50">
                      <td className="px-4 py-2 font-sans">{e.entry_date}</td>
                      <td className="px-4 py-2 font-sans font-semibold text-zinc-900">{e.vendor?.name || "Unknown Vendor"}</td>
                      <td className="px-4 py-2 font-sans">
                        <span className="bg-zinc-100 px-2 py-0.5 rounded text-[10px] font-bold text-zinc-700">{e.document_type}</span>
                      </td>
                      <td className="px-4 py-2 font-bold">{e.document_no}</td>
                      <td className="px-4 py-2 text-right text-emerald-700">₹ {Number(e.debit).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                      <td className="px-4 py-2 text-right text-rose-700">₹ {Number(e.credit).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="ar">
          {loadingCustomers ? (
            <div className="h-32 flex items-center justify-center text-zinc-400 font-medium">Loading AR sub-ledger...</div>
          ) : customerEntries.length === 0 ? (
            <div className="py-12 text-center text-zinc-400 text-sm">No customer sub-ledger entries found.</div>
          ) : (
            <div className="border border-zinc-200 rounded-md overflow-hidden">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-zinc-100 border-b border-zinc-200 font-sans font-bold uppercase tracking-wider text-zinc-700">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Project / Customer</th>
                    <th className="px-4 py-2.5">Doc Type</th>
                    <th className="px-4 py-2.5">Doc #</th>
                    <th className="px-4 py-2.5 text-right">Debit (₹)</th>
                    <th className="px-4 py-2.5 text-right">Credit (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {customerEntries.map((e: any) => (
                    <tr key={e.id} className="hover:bg-zinc-50/50">
                      <td className="px-4 py-2 font-sans">{e.entry_date}</td>
                      <td className="px-4 py-2 font-sans font-semibold text-zinc-900">{e.project?.name || "Project Client"}</td>
                      <td className="px-4 py-2 font-sans">
                        <span className="bg-zinc-100 px-2 py-0.5 rounded text-[10px] font-bold text-zinc-700">{e.document_type}</span>
                      </td>
                      <td className="px-4 py-2 font-bold">{e.document_no}</td>
                      <td className="px-4 py-2 text-right text-emerald-700">₹ {Number(e.debit).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                      <td className="px-4 py-2 text-right text-rose-700">₹ {Number(e.credit).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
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
