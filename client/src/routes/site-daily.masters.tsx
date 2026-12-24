import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState } from "react";
import { Pencil, Plus, Search, Eye, EyeOff, UserCheck, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/site-daily/masters")({
  head: () => ({ meta: [{ title: "Site Daily Masters · Precast ERP" }] }),
  component: SiteMastersPage,
});

// Helper component for Master list shell
type MasterShellProps = {
  title: string;
  onAdd: () => void;
  search: string;
  setSearch: (s: string) => void;
  showInactive: boolean;
  setShowInactive: (b: boolean) => void;
  children: React.ReactNode;
};

function MasterShell({ title, onAdd, search, setSearch, showInactive, setShowInactive, children }: MasterShellProps) {
  return (
    <div className="bg-card border border-border rounded-sm overflow-hidden shadow-sm">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center p-4 border-b border-border gap-3 bg-muted/10">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder={`Search ${title.toLowerCase()}…`}
            className="pl-9 h-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 h-9"
            onClick={() => setShowInactive(!showInactive)}
          >
            {showInactive ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            {showInactive ? "Show Active Only" : "Include Inactive"}
          </Button>
          <Button size="sm" className="gap-1.5 h-9 bg-primary text-primary-foreground hover:bg-primary/90" onClick={onAdd}>
            <Plus className="h-4 w-4" /> New Entry
          </Button>
        </div>
      </div>
      <div className="overflow-x-auto min-h-[250px]">
        {children}
      </div>
    </div>
  );
}

function SiteMastersPage() {
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState("designations");
  
  // Search & Filters
  const [search, setSearch] = useState("");
  const [showInactive, setShowInactive] = useState(false);

  // Edit / Add Modal States
  const [isOpen, setIsOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form states per master
  // 1. Site Master
  const [siteName, setSiteName] = useState("");
  const [siteLoc, setSiteLoc] = useState("");
  const [siteStatus, setSiteStatus] = useState("Active");
  // Engineer Assignment
  const [assignSiteId, setAssignSiteId] = useState<string | null>(null);
  const [selectedEngId, setSelectedEngId] = useState("");

  // 2. Designation
  const [desName, setDesName] = useState("");

  // 4. NMR Labour
  const [nmrConId, setNmrConId] = useState("");
  const [nmrName, setNmrName] = useState("");
  const [nmrDesId, setNmrDesId] = useState("");
  const [nmrRate, setNmrRate] = useState<number | "">("");

  // 5. Unit
  const [unitName, setUnitName] = useState("");

  // 6. Rate
  const [rateWork, setRateWork] = useState("");
  const [rateUnitId, setRateUnitId] = useState("");
  const [rateVal, setRateVal] = useState<number | "">("");

  // 7. Machinery
  const [machSupId, setMachSupId] = useState("");
  const [machType, setMachType] = useState("");
  const [machMonthly, setMachMonthly] = useState<number | "">("");
  const [machBilling, setMachBilling] = useState("hours");
  const [machUnits, setMachUnits] = useState<number | "">("");

  // 8. Supplier
  const [supName, setSupName] = useState("");
  const [supGst, setSupGst] = useState("");
  const [supAddress, setSupAddress] = useState("");

  // 9. Item
  const [itemName, setItemName] = useState("");
  const [itemUnitId, setItemUnitId] = useState("");
  const [itemRate, setItemRate] = useState<number | "">("");
  const [itemCat, setItemCat] = useState("");

  // 10. Accounting Head
  const [accName, setAccName] = useState("");

  // Queries for dropdown selection
  const { data: dbSites = [] } = useQuery({ queryKey: ["site_master"], queryFn: async () => { const { data } = await (supabase as any).from("site_master").select("*").order("name"); return data || []; } });
  const { data: dbContractors = [] } = useQuery({ queryKey: ["subcontractor_master"], queryFn: async () => { const { data } = await (supabase as any).from("subcontractor_master").select("*").order("company_name"); return data || []; } });
  const { data: dbDesignations = [] } = useQuery({ queryKey: ["site_daily_designations"], queryFn: async () => { const { data } = await supabase.from("site_daily_designations").select("*").order("name"); return data || []; } });
  const { data: dbUnits = [] } = useQuery({ queryKey: ["site_daily_units"], queryFn: async () => { const { data } = await supabase.from("site_daily_units").select("*").order("name"); return data || []; } });
  const { data: dbSuppliers = [] } = useQuery({ queryKey: ["site_daily_suppliers"], queryFn: async () => { const { data } = await supabase.from("site_daily_suppliers").select("*").order("name"); return data || []; } });
  
  const { data: dbAssignments = [] } = useQuery({
    queryKey: ["site_daily_site_engineers"],
    queryFn: async () => {
      const { data } = await supabase.from("site_daily_site_engineers").select("*, site:site_master(name)");
      return data || [];
    }
  });

  // Dynamic Query based on Active Tab
  const { data: records = [], isLoading } = useQuery({
    queryKey: ["site_daily_masters", activeTab],
    queryFn: async () => {
      let query: any;
      if (activeTab === "sites") query = (supabase as any).from("site_master").select("*").order("name");
      else if (activeTab === "designations") query = supabase.from("site_daily_designations").select("*").order("name");
      else if (activeTab === "nmr") query = supabase.from("site_daily_nmr_labour").select("*, contractor:subcontractor_master(company_name), designation:site_daily_designations(name)").order("worker_name");
      else if (activeTab === "units") query = supabase.from("site_daily_units").select("*").order("name");
      else if (activeTab === "rates") query = supabase.from("site_daily_rates").select("*, unit:site_daily_units(name)").order("type_of_work");
      else if (activeTab === "machinery") query = supabase.from("site_daily_machinery").select("*, supplier:subcontractor_master(company_name)").order("machinery_type");
      else if (activeTab === "suppliers") query = supabase.from("site_daily_suppliers").select("*").order("name");
      else if (activeTab === "items") query = supabase.from("site_daily_items").select("*, unit:site_daily_units(name)").order("item_name");
      else if (activeTab === "accounting") query = supabase.from("site_daily_accounting_heads").select("*").order("name");

      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    }
  });

  // MUTATIONS (Create & Update)
  const resetForm = () => {
    setEditingId(null);
    setSiteName(""); setSiteLoc(""); setSiteStatus("Active");
    setDesName("");
    setNmrConId(""); setNmrName(""); setNmrDesId(""); setNmrRate("");
    setUnitName("");
    setRateWork(""); setRateUnitId(""); setRateVal("");
    setMachSupId(""); setMachType(""); setMachMonthly(""); setMachBilling("hours"); setMachUnits("");
    setSupName(""); setSupGst(""); setSupAddress("");
    setItemName(""); setItemUnitId(""); setItemRate(""); setItemCat("");
    setAccName("");
  };

  const getTableName = (tab: string) => {
    switch (tab) {
      case "sites": return "site_master";
      case "designations": return "site_daily_designations";
      case "nmr": return "site_daily_nmr_labour";
      case "units": return "site_daily_units";
      case "rates": return "site_daily_rates";
      case "machinery": return "site_daily_machinery";
      case "suppliers": return "site_daily_suppliers";
      case "items": return "site_daily_items";
      case "accounting": return "site_daily_accounting_heads";
      default: return "";
    }
  };

  const saveMutation = useMutation({
    mutationFn: async (payload: any) => {
      const table = getTableName(activeTab);
      if (editingId) {
        const { error } = await supabase.from(table as any).update(payload).eq("id", editingId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from(table as any).insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["site_daily_masters", activeTab] });
      // Invalidate dependencies
      if (activeTab === "designations") qc.invalidateQueries({ queryKey: ["site_daily_designations"] });
      if (activeTab === "units") qc.invalidateQueries({ queryKey: ["site_daily_units"] });
      toast.success(editingId ? "Master entry updated" : "Master entry created");
      setIsOpen(false);
      resetForm();
    },
    onError: (e: any) => {
      toast.error("Error saving: " + e.message);
    }
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) => {
      const table = getTableName(activeTab);
      const payload = { active };
      const { error } = await supabase.from(table as any).update(payload as any).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["site_daily_masters", activeTab] });
      toast.success("Status updated");
    },
    onError: (e: any) => {
      toast.error(e.message);
    }
  });

  const assignEngMutation = useMutation({
    mutationFn: async ({ siteId, userId }: { siteId: string; userId: string }) => {
      const { error } = await supabase.from("site_daily_site_engineers").insert({ site_id: siteId, user_id: userId });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["site_daily_site_engineers"] });
      toast.success("Engineer assigned successfully");
      setSelectedEngId("");
    },
    onError: (e: any) => {
      toast.error("Assignment failed: " + e.message);
    }
  });

  const removeEngMutation = useMutation({
    mutationFn: async ({ siteId, userId }: { siteId: string; userId: string }) => {
      const { error } = await supabase.from("site_daily_site_engineers").delete().eq("site_id", siteId).eq("user_id", userId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["site_daily_site_engineers"] });
      toast.success("Engineer assignment removed");
    },
    onError: (e: any) => {
      toast.error(e.message);
    }
  });

  const handleEdit = (row: any) => {
    setEditingId(row.id);
    if (activeTab === "sites") {
      setSiteName(row.name); setSiteLoc(row.location || ""); setSiteStatus(row.status);
    } else if (activeTab === "designations") {
      setDesName(row.name);
    } else if (activeTab === "nmr") {
      setNmrConId(row.contractor_id || ""); setNmrName(row.worker_name); setNmrDesId(row.designation_id || ""); setNmrRate(row.rate_8hrs);
    } else if (activeTab === "units") {
      setUnitName(row.name);
    } else if (activeTab === "rates") {
      setRateWork(row.type_of_work); setRateUnitId(row.unit_id || ""); setRateVal(row.rate_unit);
    } else if (activeTab === "machinery") {
      setMachSupId(row.supplier_id || ""); setMachType(row.machinery_type); setMachMonthly(row.monthly_rate); setMachBilling(row.billing_type); setMachUnits(row.no_of_billing_units_per_month);
    } else if (activeTab === "suppliers") {
      setSupName(row.name); setSupGst(row.gst_details || ""); setSupAddress(row.address || "");
    } else if (activeTab === "items") {
      setItemName(row.item_name); setItemUnitId(row.unit_id || ""); setItemRate(row.default_rate_unit); setItemCat(row.category);
    } else if (activeTab === "accounting") {
      setAccName(row.name);
    }
    setIsOpen(true);
  };

  const handleSave = () => {
    let payload: any = {};
    if (activeTab === "sites") {
      if (!siteName) { toast.error("Site name is required"); return; }
      payload = { name: siteName, location: siteLoc, status: siteStatus };
    } else if (activeTab === "designations") {
      if (!desName) { toast.error("Designation name is required"); return; }
      payload = { name: desName };
    } else if (activeTab === "nmr") {
      if (!nmrName || !nmrConId || !nmrDesId || (editingId && nmrRate === "")) { toast.error("All NMR fields are required"); return; }
      payload = { contractor_id: nmrConId, worker_name: nmrName, designation_id: nmrDesId, rate_8hrs: editingId ? Number(nmrRate) : 0 };
    } else if (activeTab === "units") {
      if (!unitName) { toast.error("Unit name is required"); return; }
      payload = { name: unitName };
    } else if (activeTab === "rates") {
      if (!rateWork || !rateUnitId || (editingId && rateVal === "")) { toast.error("All Rate fields are required"); return; }
      payload = { type_of_work: rateWork, unit_id: rateUnitId, rate_unit: editingId ? Number(rateVal) : 0 };
    } else if (activeTab === "machinery") {
      if (!machSupId || !machType) { toast.error("All Machinery fields are required"); return; }
      payload = { supplier_id: machSupId, machinery_type: machType, monthly_rate: 0, billing_type: 'hours', no_of_billing_units_per_month: 1 };
    } else if (activeTab === "suppliers") {
      if (!supName) { toast.error("Supplier name is required"); return; }
      payload = { name: supName, gst_details: supGst, address: supAddress };
    } else if (activeTab === "items") {
      if (!itemName || !itemUnitId || itemRate === "" || !itemCat) { toast.error("All Item fields are required"); return; }
      payload = { item_name: itemName, unit_id: itemUnitId, default_rate_unit: Number(itemRate), category: itemCat };
    } else if (activeTab === "accounting") {
      if (!accName) { toast.error("Accounting head name is required"); return; }
      payload = { name: accName };
    }

    saveMutation.mutate(payload);
  };

  const handleDeactivate = (id: string, currentActive: boolean) => {
    toggleActiveMutation.mutate({ id, active: !currentActive });
  };

  // Filter local rows by search query + showInactive
  const getFilteredRows = () => {
    let filtered = records;
    if (!showInactive) {
      filtered = filtered.filter((r: any) => r.active !== false);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      filtered = filtered.filter((r: any) => {
        if (activeTab === "sites") return r.name.toLowerCase().includes(q) || (r.location && r.location.toLowerCase().includes(q));
        if (activeTab === "designations") return r.name.toLowerCase().includes(q);
        if (activeTab === "nmr") return r.worker_name.toLowerCase().includes(q) || (r.contractor?.company_name && r.contractor.company_name.toLowerCase().includes(q));
        if (activeTab === "units") return r.name.toLowerCase().includes(q);
        if (activeTab === "rates") return r.type_of_work.toLowerCase().includes(q);
        if (activeTab === "machinery") return r.machinery_type.toLowerCase().includes(q) || (r.supplier?.company_name && r.supplier.company_name.toLowerCase().includes(q));
        if (activeTab === "suppliers") return r.name.toLowerCase().includes(q) || (r.gst_details && r.gst_details.toLowerCase().includes(q));
        if (activeTab === "items") return r.item_name.toLowerCase().includes(q) || r.category.toLowerCase().includes(q);
        if (activeTab === "accounting") return r.name.toLowerCase().includes(q);
        return false;
      });
    }
    return filtered;
  };

  const filteredData = getFilteredRows();

  return (
    <div className="flex flex-col min-h-screen">
      <PageHeader title="Site Costing Masters" actions={<></>} />
      <div className="p-6 space-y-6">
        <Tabs value={activeTab} onValueChange={(t) => { setActiveTab(t); setSearch(""); resetForm(); }} className="w-full">
          <TabsList className="flex flex-wrap w-full justify-start h-auto bg-muted/60 p-1 border border-border/80 gap-1 rounded-md">
            <TabsTrigger className="text-xs md:text-sm h-8" value="designations">2. Designations</TabsTrigger>
            <TabsTrigger className="text-xs md:text-sm h-8" value="nmr">3. NMR Workers</TabsTrigger>
            <TabsTrigger className="text-xs md:text-sm h-8" value="units">4. Units</TabsTrigger>
            <TabsTrigger className="text-xs md:text-sm h-8" value="machinery">6. Machinery</TabsTrigger>
            <TabsTrigger className="text-xs md:text-sm h-8" value="suppliers">7. Supplier Master</TabsTrigger>
            <TabsTrigger className="text-xs md:text-sm h-8" value="items">8. Item Master</TabsTrigger>
            <TabsTrigger className="text-xs md:text-sm h-8" value="accounting">9. Accounting Heads</TabsTrigger>
          </TabsList>

          {/* DESIGNATIONS TAB */}
          <TabsContent value="designations" className="mt-4">
            <MasterShell title="Designations" onAdd={() => { resetForm(); setIsOpen(true); }} search={search} setSearch={setSearch} showInactive={showInactive} setShowInactive={setShowInactive}>
              <table className="w-full text-[13px] text-left">
                <thead className="bg-muted/40 border-b border-border font-medium text-muted-foreground uppercase text-[10px] tracking-wider mono">
                  <tr>
                    <th className="px-4 py-3">Designation</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 w-[150px]">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr><td colSpan={3} className="px-4 py-8 text-center">Loading designations…</td></tr>
                  ) : filteredData.length === 0 ? (
                    <tr><td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">No designations found.</td></tr>
                  ) : filteredData.map((row: any) => (
                    <tr key={row.id} className="border-b border-border/50 hover:bg-accent/5 transition-colors">
                      <td className="px-4 py-3 font-semibold text-primary">{row.name}</td>
                      <td className="px-4 py-3"><Badge variant={row.active ? "default" : "destructive"}>{row.active ? "Active" : "Inactive"}</Badge></td>
                      <td className="px-4 py-3 flex gap-2">
                        <Button size="icon" variant="ghost" className="h-8 w-8 text-blue-600 dark:text-blue-400" onClick={() => handleEdit(row)}><Pencil className="h-4 w-4" /></Button>
                        <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => handleDeactivate(row.id, row.active)}>{row.active ? "Deactivate" : "Activate"}</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </MasterShell>
          </TabsContent>

          {/* NMR LABOUR TAB */}
          <TabsContent value="nmr" className="mt-4">
            <MasterShell title="NMR Workers" onAdd={() => { resetForm(); setIsOpen(true); }} search={search} setSearch={setSearch} showInactive={showInactive} setShowInactive={setShowInactive}>
              <table className="w-full text-[13px] text-left">
                <thead className="bg-muted/40 border-b border-border font-medium text-muted-foreground uppercase text-[10px] tracking-wider mono">
                  <tr>
                    <th className="px-4 py-3">Worker Name</th>
                    <th className="px-4 py-3">Contractor</th>
                    <th className="px-4 py-3">Designation</th>
                    <th className="px-4 py-3">Rate/8 Hrs</th>
                    <th className="px-4 py-3">Rate/Hr (Auto)</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 w-[150px]">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr><td colSpan={7} className="px-4 py-8 text-center">Loading NMR labor…</td></tr>
                  ) : filteredData.length === 0 ? (
                    <tr><td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">No NMR records found.</td></tr>
                  ) : filteredData.map((row: any) => (
                    <tr key={row.id} className="border-b border-border/50 hover:bg-accent/5 transition-colors">
                      <td className="px-4 py-3 font-semibold text-primary">{row.worker_name}</td>
                      <td className="px-4 py-3 text-muted-foreground">{row.contractor?.company_name || row.contractor?.contractor_name || "-"}</td>
                      <td className="px-4 py-3 text-muted-foreground">{row.designation?.name || "-"}</td>
                      <td className="px-4 py-3 font-medium">₹ {row.rate_8hrs}</td>
                      <td className="px-4 py-3 font-medium text-green-600 dark:text-green-400">₹ {Number(row.rate_hr).toFixed(2)}</td>
                      <td className="px-4 py-3"><Badge variant={row.active ? "default" : "destructive"}>{row.active ? "Active" : "Inactive"}</Badge></td>
                      <td className="px-4 py-3 flex gap-2">
                        <Button size="icon" variant="ghost" className="h-8 w-8 text-blue-600 dark:text-blue-400" onClick={() => handleEdit(row)}><Pencil className="h-4 w-4" /></Button>
                        <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => handleDeactivate(row.id, row.active)}>{row.active ? "Deactivate" : "Activate"}</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </MasterShell>
          </TabsContent>

          {/* UNITS TAB */}
          <TabsContent value="units" className="mt-4">
            <MasterShell title="Units" onAdd={() => { resetForm(); setIsOpen(true); }} search={search} setSearch={setSearch} showInactive={showInactive} setShowInactive={setShowInactive}>
              <table className="w-full text-[13px] text-left">
                <thead className="bg-muted/40 border-b border-border font-medium text-muted-foreground uppercase text-[10px] tracking-wider mono">
                  <tr>
                    <th className="px-4 py-3">Unit</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 w-[150px]">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr><td colSpan={3} className="px-4 py-8 text-center">Loading units…</td></tr>
                  ) : filteredData.length === 0 ? (
                    <tr><td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">No units found.</td></tr>
                  ) : filteredData.map((row: any) => (
                    <tr key={row.id} className="border-b border-border/50 hover:bg-accent/5 transition-colors">
                      <td className="px-4 py-3 font-semibold text-primary">{row.name}</td>
                      <td className="px-4 py-3"><Badge variant={row.active ? "default" : "destructive"}>{row.active ? "Active" : "Inactive"}</Badge></td>
                      <td className="px-4 py-3 flex gap-2">
                        <Button size="icon" variant="ghost" className="h-8 w-8 text-blue-600 dark:text-blue-400" onClick={() => handleEdit(row)}><Pencil className="h-4 w-4" /></Button>
                        <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => handleDeactivate(row.id, row.active)}>{row.active ? "Deactivate" : "Activate"}</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </MasterShell>
          </TabsContent>



          {/* MACHINERY TAB */}
          <TabsContent value="machinery" className="mt-4">
            <MasterShell title="Machinery" onAdd={() => { resetForm(); setIsOpen(true); }} search={search} setSearch={setSearch} showInactive={showInactive} setShowInactive={setShowInactive}>
              <table className="w-full text-[13px] text-left">
                <thead className="bg-muted/40 border-b border-border font-medium text-muted-foreground uppercase text-[10px] tracking-wider mono">
                  <tr>
                    <th className="px-4 py-3">Machinery Type</th>
                    <th className="px-4 py-3">Supplier</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 w-[150px]">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr><td colSpan={4} className="px-4 py-8 text-center">Loading machinery…</td></tr>
                  ) : filteredData.length === 0 ? (
                    <tr><td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">No machinery records found.</td></tr>
                  ) : filteredData.map((row: any) => (
                    <tr key={row.id} className="border-b border-border/50 hover:bg-accent/5 transition-colors">
                      <td className="px-4 py-3 font-semibold text-primary">{row.machinery_type}</td>
                      <td className="px-4 py-3 text-muted-foreground">{row.supplier?.company_name || row.supplier?.contractor_name || "-"}</td>
                      <td className="px-4 py-3"><Badge variant={row.active ? "default" : "destructive"}>{row.active ? "Active" : "Inactive"}</Badge></td>
                      <td className="px-4 py-3 flex gap-2">
                        <Button size="icon" variant="ghost" className="h-8 w-8 text-blue-600 dark:text-blue-400" onClick={() => handleEdit(row)}><Pencil className="h-4 w-4" /></Button>
                        <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => handleDeactivate(row.id, row.active)}>{row.active ? "Deactivate" : "Activate"}</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </MasterShell>
          </TabsContent>

          {/* SUPPLIERS TAB */}
          <TabsContent value="suppliers" className="mt-4">
            <MasterShell title="Suppliers" onAdd={() => { resetForm(); setIsOpen(true); }} search={search} setSearch={setSearch} showInactive={showInactive} setShowInactive={setShowInactive}>
              <table className="w-full text-[13px] text-left">
                <thead className="bg-muted/40 border-b border-border font-medium text-muted-foreground uppercase text-[10px] tracking-wider mono">
                  <tr>
                    <th className="px-4 py-3">Supplier Name</th>
                    <th className="px-4 py-3">GST Details</th>
                    <th className="px-4 py-3">Address</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 w-[150px]">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr><td colSpan={5} className="px-4 py-8 text-center">Loading suppliers…</td></tr>
                  ) : filteredData.length === 0 ? (
                    <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">No suppliers found.</td></tr>
                  ) : filteredData.map((row: any) => (
                    <tr key={row.id} className="border-b border-border/50 hover:bg-accent/5 transition-colors">
                      <td className="px-4 py-3 font-semibold text-primary">{row.name}</td>
                      <td className="px-4 py-3 text-muted-foreground">{row.gst_details || "-"}</td>
                      <td className="px-4 py-3 text-muted-foreground">{row.address || "-"}</td>
                      <td className="px-4 py-3"><Badge variant={row.active ? "default" : "destructive"}>{row.active ? "Active" : "Inactive"}</Badge></td>
                      <td className="px-4 py-3 flex gap-2">
                        <Button size="icon" variant="ghost" className="h-8 w-8 text-blue-600 dark:text-blue-400" onClick={() => handleEdit(row)}><Pencil className="h-4 w-4" /></Button>
                        <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => handleDeactivate(row.id, row.active)}>{row.active ? "Deactivate" : "Activate"}</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </MasterShell>
          </TabsContent>

          {/* ITEMS TAB */}
          <TabsContent value="items" className="mt-4">
            <MasterShell title="Items" onAdd={() => { resetForm(); setIsOpen(true); }} search={search} setSearch={setSearch} showInactive={showInactive} setShowInactive={setShowInactive}>
              <table className="w-full text-[13px] text-left">
                <thead className="bg-muted/40 border-b border-border font-medium text-muted-foreground uppercase text-[10px] tracking-wider mono">
                  <tr>
                    <th className="px-4 py-3">Item Name</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Unit</th>
                    <th className="px-4 py-3">Default Rate/Unit</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 w-[150px]">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr><td colSpan={6} className="px-4 py-8 text-center">Loading items…</td></tr>
                  ) : filteredData.length === 0 ? (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">No items found.</td></tr>
                  ) : filteredData.map((row: any) => (
                    <tr key={row.id} className="border-b border-border/50 hover:bg-accent/5 transition-colors">
                      <td className="px-4 py-3 font-semibold text-primary">{row.item_name}</td>
                      <td className="px-4 py-3 text-muted-foreground">{row.category}</td>
                      <td className="px-4 py-3 text-muted-foreground">{row.unit?.name || "-"}</td>
                      <td className="px-4 py-3 font-medium text-green-600 dark:text-green-400">₹ {row.default_rate_unit}</td>
                      <td className="px-4 py-3"><Badge variant={row.active ? "default" : "destructive"}>{row.active ? "Active" : "Inactive"}</Badge></td>
                      <td className="px-4 py-3 flex gap-2">
                        <Button size="icon" variant="ghost" className="h-8 w-8 text-blue-600 dark:text-blue-400" onClick={() => handleEdit(row)}><Pencil className="h-4 w-4" /></Button>
                        <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => handleDeactivate(row.id, row.active)}>{row.active ? "Deactivate" : "Activate"}</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </MasterShell>
          </TabsContent>

          {/* ACCOUNTING TAB */}
          <TabsContent value="accounting" className="mt-4">
            <MasterShell title="Accounting Heads" onAdd={() => { resetForm(); setIsOpen(true); }} search={search} setSearch={setSearch} showInactive={showInactive} setShowInactive={setShowInactive}>
              <table className="w-full text-[13px] text-left">
                <thead className="bg-muted/40 border-b border-border font-medium text-muted-foreground uppercase text-[10px] tracking-wider mono">
                  <tr>
                    <th className="px-4 py-3">Accounting Head</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 w-[150px]">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr><td colSpan={3} className="px-4 py-8 text-center">Loading accounting heads…</td></tr>
                  ) : filteredData.length === 0 ? (
                    <tr><td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">No accounting heads found.</td></tr>
                  ) : filteredData.map((row: any) => (
                    <tr key={row.id} className="border-b border-border/50 hover:bg-accent/5 transition-colors">
                      <td className="px-4 py-3 font-semibold text-primary">{row.name}</td>
                      <td className="px-4 py-3"><Badge variant={row.active ? "default" : "destructive"}>{row.active ? "Active" : "Inactive"}</Badge></td>
                      <td className="px-4 py-3 flex gap-2">
                        <Button size="icon" variant="ghost" className="h-8 w-8 text-blue-600 dark:text-blue-400" onClick={() => handleEdit(row)}><Pencil className="h-4 w-4" /></Button>
                        <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => handleDeactivate(row.id, row.active)}>{row.active ? "Deactivate" : "Activate"}</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </MasterShell>
          </TabsContent>
        </Tabs>

        {/* ============================================================================
            DIALOG MODAL FOR ALL MASTERS (DYNAMICALLY RENDERED BASED ON TAB)
            ============================================================================ */}
        <Dialog open={isOpen} onOpenChange={(o) => { setIsOpen(o); if (!o) resetForm(); }}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>
                {editingId ? "Edit Entry" : "Add New Entry"}
              </DialogTitle>
            </DialogHeader>

            <div className="grid gap-4 py-4 text-[13px]">
              {/* Site Master Form */}



              {/* Designation Master Form */}
              {activeTab === "designations" && (
                <div className="space-y-1">
                  <label className="font-medium text-muted-foreground">Designation Name</label>
                  <Input className="h-9" placeholder="e.g. Fitter, Mason, Helper" value={desName} onChange={(e) => setDesName(e.target.value)} />
                </div>
              )}

              {/* NMR Labour Master Form */}
              {activeTab === "nmr" && (
                <>
                  <div className="space-y-1">
                    <label className="font-medium text-muted-foreground">Contractor</label>
                    <Select value={nmrConId} onValueChange={setNmrConId}>
                      <SelectTrigger className="h-9"><SelectValue placeholder="Select Contractor" /></SelectTrigger>
                      <SelectContent>
                        {dbContractors.filter((c: any) => c.status === "Active").map((c: any) => (
                          <SelectItem key={c.id} value={c.id}>{c.company_name || c.contractor_name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-muted-foreground">Worker Name</label>
                    <Input className="h-9" placeholder="Enter Worker Name" value={nmrName} onChange={(e) => setNmrName(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-muted-foreground">Designation</label>
                    <Select value={nmrDesId} onValueChange={setNmrDesId}>
                      <SelectTrigger className="h-9"><SelectValue placeholder="Select Designation" /></SelectTrigger>
                      <SelectContent>
                        {dbDesignations.filter((d: any) => d.active !== false).map((d: any) => (
                          <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {editingId && (
                    <div className="space-y-1">
                      <label className="font-medium text-muted-foreground">Rate / 8 Hours Shift</label>
                      <Input className="h-9" type="number" placeholder="Enter Rate (₹)" value={nmrRate} onChange={(e) => setNmrRate(e.target.value ? Number(e.target.value) : "")} />
                    </div>
                  )}
                </>
              )}

              {/* Unit Master Form */}
              {activeTab === "units" && (
                <div className="space-y-1">
                  <label className="font-medium text-muted-foreground">Unit Name</label>
                  <Input className="h-9" placeholder="e.g. Hrs, Days, Tons, Bags" value={unitName} onChange={(e) => setUnitName(e.target.value)} />
                </div>
              )}

              {/* Rate Master Form */}
              {activeTab === "rates" && (
                <>
                  <div className="space-y-1">
                    <label className="font-medium text-muted-foreground">Type of Work</label>
                    <Input className="h-9" placeholder="e.g. Erection, Steel, Grouting" value={rateWork} onChange={(e) => setRateWork(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-muted-foreground">Unit</label>
                    <Select value={rateUnitId} onValueChange={setRateUnitId}>
                      <SelectTrigger className="h-9"><SelectValue placeholder="Select Unit" /></SelectTrigger>
                      <SelectContent>
                        {dbUnits.filter((u: any) => u.active !== false).map((u: any) => (
                          <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {editingId && (
                    <div className="space-y-1">
                      <label className="font-medium text-muted-foreground">Rate per Unit (₹)</label>
                      <Input className="h-9" type="number" placeholder="Enter Rate" value={rateVal} onChange={(e) => setRateVal(e.target.value ? Number(e.target.value) : "")} />
                    </div>
                  )}
                </>
              )}

              {/* Machinery Master Form */}
              {activeTab === "machinery" && (
                <>
                  <div className="space-y-1">
                    <label className="font-medium text-muted-foreground">Machinery Supplier</label>
                    <Select value={machSupId} onValueChange={setMachSupId}>
                      <SelectTrigger className="h-9"><SelectValue placeholder="Select Supplier" /></SelectTrigger>
                      <SelectContent>
                        {dbContractors.filter((c: any) => c.status === "Active").map((c: any) => (
                          <SelectItem key={c.id} value={c.id}>{c.company_name || c.contractor_name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-muted-foreground">Machinery Type / Name</label>
                    <Input className="h-9" placeholder="e.g. 50T Crane, Boom Placer" value={machType} onChange={(e) => setMachType(e.target.value)} />
                  </div>
                  {/* Rate fields removed */}
                </>
              )}

              {/* Supplier Master Form */}
              {activeTab === "suppliers" && (
                <>
                  <div className="space-y-1">
                    <label className="font-medium text-muted-foreground">Supplier Name</label>
                    <Input className="h-9" placeholder="Enter Supplier Name" value={supName} onChange={(e) => setSupName(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-muted-foreground">GST details</label>
                    <Input className="h-9" placeholder="Enter GST details" value={supGst} onChange={(e) => setSupGst(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-muted-foreground">Address</label>
                    <Input className="h-9" placeholder="Enter Address" value={supAddress} onChange={(e) => setSupAddress(e.target.value)} />
                  </div>
                </>
              )}

              {/* Item Master Form */}
              {activeTab === "items" && (
                <>
                  <div className="space-y-1">
                    <label className="font-medium text-muted-foreground">Item Name</label>
                    <Input className="h-9" placeholder="Enter Item Name" value={itemName} onChange={(e) => setItemName(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-muted-foreground">Category</label>
                    <Select value={itemCat} onValueChange={setItemCat}>
                      <SelectTrigger className="h-9"><SelectValue placeholder="Select Category" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Consumable">Consumable</SelectItem>
                        <SelectItem value="Hardware">Hardware</SelectItem>
                        <SelectItem value="Steel">Steel</SelectItem>
                        <SelectItem value="Grouting">Grouting</SelectItem>
                        <SelectItem value="Other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-muted-foreground">Unit</label>
                    <Select value={itemUnitId} onValueChange={setItemUnitId}>
                      <SelectTrigger className="h-9"><SelectValue placeholder="Select Unit" /></SelectTrigger>
                      <SelectContent>
                        {dbUnits.filter((u: any) => u.active !== false).map((u: any) => (
                          <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-muted-foreground">Default Rate / Unit (₹)</label>
                    <Input className="h-9" type="number" placeholder="Enter default rate" value={itemRate} onChange={(e) => setItemRate(e.target.value ? Number(e.target.value) : "")} />
                  </div>
                </>
              )}

              {/* Accounting Head Master Form */}
              {activeTab === "accounting" && (
                <div className="space-y-1">
                  <label className="font-medium text-muted-foreground">Accounting Head Name</label>
                  <Input className="h-9" placeholder="e.g. Cash Receipt, Labour Payment" value={accName} onChange={(e) => setAccName(e.target.value)} />
                </div>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" className="h-9" onClick={() => { setIsOpen(false); resetForm(); }}>Cancel</Button>
              <Button className="h-9" onClick={handleSave} disabled={saveMutation.isPending}>
                {saveMutation.isPending ? "Saving…" : "Save Entry"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
