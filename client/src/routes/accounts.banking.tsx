import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { BankCashBookTab } from "@/components/accounts/BankCashBookTab";
import { reportLoadError } from "@/lib/db-errors";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useState } from "react";
import { Plus, BadgeIndianRupee, ShieldAlert } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";

export const Route = createFileRoute("/accounts/banking")({
  head: () => ({ meta: [{ title: "Banking & BGs · Precast ERP" }] }),
  component: BankingLedgerPage,
});

type CostCentre = { id: string; cost_centre_id: string; cost_centre: string; project_id: string | null };

function BankingLedgerPage() {
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState("bgs");

  // Dialog triggers
  const [bgOpen, setBgOpen] = useState(false);

  // Core Master queries
  const { data: costCentres = [] } = useQuery({
    queryKey: ["cost_centres_list"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("cost_centre_master").select("id, cost_centre_id, cost_centre, project_id").order("cost_centre");
      if (error) { reportLoadError("cost centres", error); throw error; }
      return (data || []) as CostCentre[];
    }
  });

  // Queries for banking lists
  const { data: bankGuarantees = [], isLoading: loadingBGs } = useQuery({
    queryKey: ["bank_guarantees"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("bank_guarantees").select("*, cost_centre:cost_centre_master(cost_centre)").order("expiry_date");
      if (error) { reportLoadError("bank guarantees", error); throw error; }
      return data || [];
    }
  });

  // BG Form State
  const [bgNo, setBgNo] = useState("");
  const [bgType, setBgType] = useState("Performance BG");
  const [bgCCId, setBgCCId] = useState("");
  const [bgAmt, setBgAmt] = useState("0");
  const [bgBank, setBgBank] = useState("");
  const [bgIssueDate, setBgIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [bgExpiryDate, setBgExpiryDate] = useState(new Date(Date.now() + 365*24*60*60*1000).toISOString().slice(0, 10));
  const [bgCharges, setBgCharges] = useState("0");
  const [bgRemarks, setBgRemarks] = useState("");

  // Mutators
  const createBGMut = useMutation({
    mutationFn: async () => {
      const cc = costCentres.find(c => c.id === bgCCId);
      const payload = {
        bg_no: bgNo,
        bg_type: bgType,
        cost_centre_id: bgCCId || null,
        project_id: cc?.project_id || null,
        amount: Number(bgAmt) || 0,
        issuing_bank: bgBank,
        issue_date: bgIssueDate,
        expiry_date: bgExpiryDate,
        bank_charges: Number(bgCharges) || 0,
        status: "Active",
        remarks: bgRemarks || null
      };

      const { error } = await (supabase as any).from("bank_guarantees").insert(payload);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["bank_guarantees"] });
      toast.success("Bank Guarantee registered successfully");
      setBgOpen(false);
      resetBgForm();
    },
    onError: (e: Error) => toast.error(e.message)
  });

  const resetBgForm = () => {
    setBgNo(""); setBgCCId(""); setBgAmt("0"); setBgBank(""); setBgCharges("0"); setBgRemarks("");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Banking Ledger & Bank Guarantees"
        actions={
          <div className="flex items-center gap-2">
            {activeTab === "bgs" && (
              <Button size="sm" className="gap-1.5" onClick={() => { resetBgForm(); setBgOpen(true); }}>
                <Plus className="h-3.5 w-3.5" /> Register BG
              </Button>
            )}
          </div>
        }
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="bg-zinc-100 p-1 border border-zinc-200 rounded-lg">
          <TabsTrigger value="bgs" className="text-xs px-4">Bank Guarantees (EMD, Performance BGs)</TabsTrigger>
          <TabsTrigger value="ledger" className="text-xs px-4">Bank & Cash Book Entries</TabsTrigger>
        </TabsList>

        {/* TAB 1: BANK GUARANTEES */}
        <TabsContent value="bgs" className="mt-4">
          <div className="overflow-x-auto border border-zinc-200 rounded-lg bg-white dark:bg-slate-950 shadow-sm">
            {loadingBGs ? (
              <div className="p-8 text-center text-muted-foreground">Loading bank guarantees...</div>
            ) : bankGuarantees.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground italic">No bank guarantees registered.</div>
            ) : (
              <table className="w-full text-[13px] text-left">
                <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-700 font-bold uppercase tracking-wider text-[9px]">
                  <tr>
                    <th className="px-4 py-3 border-r border-zinc-200 w-36">BG Number</th>
                    <th className="px-4 py-3 border-r border-zinc-200 w-36">Type</th>
                    <th className="px-4 py-3 border-r border-zinc-200">Cost Centre</th>
                    <th className="px-4 py-3 border-r border-zinc-200">Issuing Bank</th>
                    <th className="px-4 py-3 border-r border-zinc-200 text-right w-36">BG Value</th>
                    <th className="px-4 py-3 border-r border-zinc-200 text-right w-32">Charges</th>
                    <th className="px-4 py-3 border-r border-zinc-200 w-36">Expiry Date</th>
                    <th className="px-4 py-3 w-28 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 text-zinc-800 font-mono text-[12px]">
                  {bankGuarantees.map((row: any) => {
                    const expiry = new Date(row.expiry_date);
                    const daysLeft = Math.ceil((expiry.getTime() - Date.now()) / (1000 * 3600 * 24));
                    const isExpiringSoon = daysLeft > 0 && daysLeft <= 30;
                    return (
                      <tr key={row.id} className="hover:bg-zinc-50 transition-colors">
                        <td className="px-4 py-2.5 font-bold text-zinc-900 border-r border-zinc-200">{row.bg_no}</td>
                        <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-600">{row.bg_type}</td>
                        <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900 border-r border-zinc-200">{row.cost_centre?.cost_centre || "Factory General"}</td>
                        <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-600">{row.issuing_bank}</td>
                        <td className="px-4 py-2.5 text-right border-r border-zinc-200">₹ {row.amount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                        <td className="px-4 py-2.5 text-right border-r border-zinc-200 text-zinc-500">₹ {row.bank_charges.toLocaleString("en-IN")}</td>
                        <td className="px-4 py-2.5 border-r border-zinc-200 font-semibold">
                          <div className="flex items-center gap-1.5">
                            <span>{row.expiry_date}</span>
                            {isExpiringSoon && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-400 animate-pulse">
                                <ShieldAlert className="h-3 w-3 mr-0.5" /> Expiring
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-1.5 text-center font-sans">
                          <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold ${
                            row.status === "Active" ? "bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-400 border border-green-200" : "bg-zinc-100 text-zinc-500"
                          }`}>{row.status}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </TabsContent>

        {/* TAB 2: BANK TRANSACTIONS LEDGER */}
        <TabsContent value="ledger" className="mt-4">
          <BankCashBookTab />
        </TabsContent>
      </Tabs>

      {/* REGISTER BG DIALOG */}
      <Dialog open={bgOpen} onOpenChange={setBgOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BadgeIndianRupee className="h-5 w-5 text-zinc-500" />
              <span>Register Bank Guarantee</span>
            </DialogTitle>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-4 py-4">
            <div className="space-y-1 col-span-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Tag to Cost Centre (Required)</label>
              <Select value={bgCCId} onValueChange={setBgCCId}>
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="Select target cost center" />
                </SelectTrigger>
                <SelectContent>
                  {costCentres.map(c => (
                    <SelectItem key={c.id} value={c.id}>{c.cost_centre} ({c.cost_centre_id})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">BG Number</label>
              <Input placeholder="e.g. 5040BG2026-01" value={bgNo} onChange={(e) => setBgNo(e.target.value)} className="h-9 font-mono" />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">BG Type</label>
              <Select value={bgType} onValueChange={setBgType}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="EMD">Earnest Money Deposit (EMD)</SelectItem>
                  <SelectItem value="Performance BG">Performance BG</SelectItem>
                  <SelectItem value="Advance BG">Advance BG</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">BG Amount (INR)</label>
              <Input type="number" value={bgAmt} onChange={(e) => setBgAmt(e.target.value)} className="h-9 font-mono" />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Issuing Bank</label>
              <Input placeholder="e.g. HDFC Bank Ltd" value={bgBank} onChange={(e) => setBgBank(e.target.value)} className="h-9" />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Issue Date</label>
              <Input type="date" value={bgIssueDate} onChange={(e) => setBgIssueDate(e.target.value)} className="h-9 font-mono" />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Expiry Date</label>
              <Input type="date" value={bgExpiryDate} onChange={(e) => setBgExpiryDate(e.target.value)} className="h-9 font-mono" />
            </div>

            <div className="space-y-1 col-span-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Bank Commission / Charges</label>
              <Input type="number" value={bgCharges} onChange={(e) => setBgCharges(e.target.value)} className="h-9 font-mono" />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setBgOpen(false)}>Cancel</Button>
            <Button onClick={() => createBGMut.mutate()} disabled={createBGMut.isPending || !bgNo || !bgBank || !bgCCId}>Register BG</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
