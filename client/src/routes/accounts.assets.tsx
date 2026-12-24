import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError } from "@/lib/db-errors";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState } from "react";
import { Plus, Warehouse } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";

export const Route = createFileRoute("/accounts/assets")({
  head: () => ({ meta: [{ title: "Fixed Assets · Precast ERP" }] }),
  component: FixedAssetsPage,
});

type FixedAsset = {
  id: string;
  asset_name: string;
  asset_category: string;
  purchase_cost: number;
  purchase_date: string;
  companies_act_dep_rate: number;
  income_tax_dep_rate: number;
  status: string;
};

type CostCentre = { id: string; cost_centre_id: string; cost_centre: string; project_id: string | null };

function FixedAssetsPage() {
  const qc = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);

  // Form State
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Plant & Machinery");
  const [cost, setCost] = useState("0");
  const [pDate, setPDate] = useState(new Date().toISOString().slice(0, 10));
  const [coActRate, setCoActRate] = useState("15");
  const [itActRate, setItActRate] = useState("15");
  const [ccId, setCCId] = useState("");

  // Queries for masters
  const { data: costCentres = [] } = useQuery({
    queryKey: ["cost_centres_list"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("cost_centre_master").select("id, cost_centre_id, cost_centre, project_id").order("cost_centre");
      if (error) throw error;
      return (data || []) as CostCentre[];
    }
  });

  const { data: assets = [], isLoading } = useQuery({
    queryKey: ["fixed_assets"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("fixed_assets").select("*, cost_centre:cost_centre_master(cost_centre)").order("purchase_date", { ascending: false });
      if (error) { reportLoadError("fixed assets", error); throw error; }
      return (data || []) as (FixedAsset & { cost_centre?: { cost_centre: string } })[];
    }
  });

  const createMut = useMutation({
    mutationFn: async () => {
      const cc = costCentres.find(c => c.id === ccId);
      const payload = {
        asset_name: name,
        asset_category: category,
        purchase_cost: Number(cost) || 0,
        purchase_date: pDate,
        companies_act_dep_rate: Number(coActRate) || 0,
        income_tax_dep_rate: Number(itActRate) || 0,
        cost_centre_id: ccId || null,
        project_id: cc?.project_id || null,
        status: "Active"
      };

      const { error } = await (supabase as any).from("fixed_assets").insert(payload);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["fixed_assets"] });
      toast.success("Fixed Asset registered successfully");
      setIsOpen(false);
      resetForm();
    },
    onError: (e: Error) => toast.error(e.message)
  });

  const resetForm = () => {
    setName(""); setCost("0"); setCoActRate("15"); setItActRate("15"); setCCId("");
  };

  const handleCategoryChange = (cat: string) => {
    setCategory(cat);
    if (cat === "Buildings") {
      setCoActRate("5");
      setItActRate("10");
    } else if (cat === "Plant & Machinery") {
      setCoActRate("15");
      setItActRate("15");
    } else if (cat === "Vehicles") {
      setCoActRate("30");
      setItActRate("30");
    } else if (cat === "Office Equipment") {
      setCoActRate("10");
      setItActRate("15");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fixed Asset Registry"
        actions={
          <Button size="sm" className="gap-1.5" onClick={() => { resetForm(); setIsOpen(true); }}>
            <Plus className="h-3.5 w-3.5" /> Capitalize Asset
          </Button>
        }
      />

      <div className="overflow-x-auto border border-zinc-200 rounded-lg bg-white dark:bg-slate-950 shadow-sm">
        {isLoading ? (
          <div className="p-8 text-center text-muted-foreground">Loading asset register...</div>
        ) : assets.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground italic">No capitalized fixed assets logged.</div>
        ) : (
          <table className="w-full text-[13px] text-left">
            <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-700 font-bold uppercase tracking-wider text-[9px]">
              <tr>
                <th className="px-4 py-3 border-r border-zinc-200">Asset Name</th>
                <th className="px-4 py-3 border-r border-zinc-200 w-44">Category</th>
                <th className="px-4 py-3 border-r border-zinc-200 w-44">Cost Centre</th>
                <th className="px-4 py-3 border-r border-zinc-200 w-36">Capitalization Date</th>
                <th className="px-4 py-3 border-r border-zinc-200 text-right w-36">Purchase Cost</th>
                <th className="px-4 py-3 border-r border-zinc-200 text-right w-32">Dep. Rate (Co Act)</th>
                <th className="px-4 py-3 border-r border-zinc-200 text-right w-32">Dep. Rate (IT Act)</th>
                <th className="px-4 py-3 w-28 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 text-zinc-800 font-mono text-[12px]">
              {assets.map((row) => (
                <tr key={row.id} className="hover:bg-zinc-50 transition-colors">
                  <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900 border-r border-zinc-200">{row.asset_name}</td>
                  <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-600">{row.asset_category}</td>
                  <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-600">{row.cost_centre?.cost_centre || "Factory General"}</td>
                  <td className="px-4 py-2.5 font-sans border-r border-zinc-200">{row.purchase_date}</td>
                  <td className="px-4 py-2.5 text-right border-r border-zinc-200 font-bold text-zinc-950">₹ {row.purchase_cost.toLocaleString("en-IN")}</td>
                  <td className="px-4 py-2.5 text-right border-r border-zinc-200 text-zinc-600">{row.companies_act_dep_rate}%</td>
                  <td className="px-4 py-2.5 text-right border-r border-zinc-200 text-zinc-600">{row.income_tax_dep_rate}%</td>
                  <td className="px-4 py-1.5 text-center font-sans">
                    <span className="inline-flex px-2 py-0.5 rounded text-[10px] font-bold bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-400 border border-green-200">
                      {row.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* CREATE ASSET DIALOG */}
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Warehouse className="h-5 w-5 text-zinc-500" />
              <span>Capitalize Fixed Asset</span>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Asset Name</label>
              <Input placeholder="e.g. 50T Overhead Crane" value={name} onChange={(e) => setName(e.target.value)} className="h-9" />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Category</label>
              <Select value={category} onValueChange={handleCategoryChange}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Plant & Machinery">Plant & Machinery</SelectItem>
                  <SelectItem value="Buildings">Buildings (Factory/Offices)</SelectItem>
                  <SelectItem value="Vehicles">Vehicles & Transit Mixers</SelectItem>
                  <SelectItem value="Office Equipment">Office Equipment & IT Assets</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Tag to Cost Centre (Required)</label>
              <Select value={ccId} onValueChange={setCCId}>
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="Select target cost center" />
                </SelectTrigger>
                <SelectContent>
                  {costCentres.map(c => (
                    <SelectItem key={c.id} value={c.id}>{c.cost_centre}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Purchase Cost (INR)</label>
                <Input type="number" value={cost} onChange={(e) => setCost(e.target.value)} className="h-9 font-mono" />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Acquisition Date</label>
                <Input type="date" value={pDate} onChange={(e) => setPDate(e.target.value)} className="h-9 font-mono" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-2 border-t border-zinc-200">
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Companies Act Rate (%)</label>
                <Input type="number" value={coActRate} onChange={(e) => setCoActRate(e.target.value)} className="h-9 font-mono" />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Income Tax Rate (%)</label>
                <Input type="number" value={itActRate} onChange={(e) => setItActRate(e.target.value)} className="h-9 font-mono" />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsOpen(false)}>Cancel</Button>
            <Button onClick={() => createMut.mutate()} disabled={createMut.isPending || !name || !cost || !ccId}>Capitalize</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
