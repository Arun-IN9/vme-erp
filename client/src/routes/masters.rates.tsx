import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError, throwIfSaveFailed } from "@/lib/db-errors";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState, useMemo } from "react";
import { 
    Pencil, Trash2, Plus, ChevronDown, ChevronRight, 
    History, Search, ArrowUpRight, ArrowDownRight, Layers3 
} from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { DEFAULT_RATES } from "@/utils/costingCalculator";

export const Route = createFileRoute("/masters/rates")({
    head: () => ({ meta: [{ title: "Rate Masters · Precast ERP" }] }),
    component: RateMastersPage,
});

type Row = {
    id: string;
    category: string;
    name: string;
    unit: string;
    rate: number;
    updated_at?: string;
    last_updated?: string;
};

type HistoryRow = {
    id: string;
    category: string;
    name: string;
    rate: number;
    old_rate?: number;
    effective_date: string;
    created_at: string;
    reason?: string;
    changed_by?: string;
};

const CATEGORIES = [
    "Mix Design", 
    "Steel", 
    "Aggregate", 
    "Admixture", 
    "Raw Material", 
    "Concrete", 
    "Reinforcement", 
    "Strands", 
    "Consumables", 
    "Machinery", 
    "Module"
];

function RateMastersPage() {
    const qc = useQueryClient();
    const [activeTab, setActiveTab] = useState<"rates" | "history">("rates");
    const [isOpen, setIsOpen] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);

    const [category, setCategory] = useState("");
    const [name, setName] = useState("");
    const [unit, setUnit] = useState("");
    const [rate, setRate] = useState<number | "">("");

    const [filterCategory, setFilterCategory] = useState<string>("All");
    const [searchQuery, setSearchQuery] = useState<string>("");

    // Collapsible history expansion state
    const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});

    // 1. Fetch Master Rates
    const { data: rawRateMasters = [], isLoading } = useQuery({
        queryKey: ["rate_masters"],
        queryFn: async () => {
            const { data, error } = await supabase.from("rate_masters").select("*").order("category", { ascending: true });
            if (error) throw error;
            return data as Row[];
        },
    });

    // 2. Fetch Raw Materials from Inventory to ensure all stocks appear
    const { data: inventoryMaterials = [] } = useQuery({
        queryKey: ["inventory_raw_materials_for_rates"],
        queryFn: async () => {
            const { data, error } = await supabase.from("inventory_raw_materials" as any).select("*");
            if (error) reportLoadError("inventory materials", error);
            return (data || []) as any[];
        },
    });

    // 3. Fetch Rate Revision History
    const { data: rawHistory = [] } = useQuery({
        queryKey: ["rate_history_list"],
        queryFn: async () => {
            const { data, error } = await (supabase as any)
                .from("rate_history")
                .select("*")
                .order("created_at", { ascending: false });
            if (error) reportLoadError("rate history", error);
            return (data || []) as HistoryRow[];
        },
    });

    // Merge inventory materials into rate masters view so ALL stocks show here
    const data: Row[] = useMemo(() => {
        const list: Row[] = [...rawRateMasters];
        const existingNames = new Set(list.map(r => r.name.toLowerCase().trim()));

        inventoryMaterials.forEach(m => {
            const mName = String(m.material_name || "").trim();
            if (mName && !existingNames.has(mName.toLowerCase())) {
                let cat = "Raw Material";
                const mCat = String(m.category || "").toLowerCase();
                if (mCat.includes("reinf") || mCat.includes("steel")) cat = "Steel";
                else if (mCat.includes("strand")) cat = "Steel";
                else if (mName.toLowerCase().includes("agg") || mName.toLowerCase().includes("metal") || mName.toLowerCase().includes("sand")) cat = "Aggregate";
                else if (mName.toLowerCase().includes("admixture")) cat = "Admixture";
                else if (mCat.includes("concrete")) cat = "Concrete";

                let u = m.uom || "Tn";
                if (u === "Tn") u = "per tonne";
                else if (u === "Ltrs") u = "per liter";
                else if (u === "Kg") u = "per kg";
                else if (u === "Bags") u = "per bag";

                list.push({
                    id: m.id || `inv-${mName}`,
                    category: cat,
                    name: mName,
                    unit: u,
                    rate: Number(m.unit_rate) || 0,
                    updated_at: m.updated_at || new Date().toISOString(),
                    last_updated: m.updated_at || new Date().toISOString(),
                });
                existingNames.add(mName.toLowerCase());
            }
        });

        return list.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
    }, [rawRateMasters, inventoryMaterials]);

    // Group history records by item name for the collapsible table
    const groupedHistory = useMemo(() => {
        const groups: Record<string, {
            name: string;
            category: string;
            currentRate: number;
            unit: string;
            revisions: HistoryRow[];
            lastUpdated: string;
        }> = {};

        // Pre-populate with all known items from rate masters & inventory
        data.forEach(item => {
            const key = item.name.toLowerCase().trim();
            groups[key] = {
                name: item.name,
                category: item.category,
                currentRate: item.rate,
                unit: item.unit,
                revisions: [],
                lastUpdated: item.updated_at || item.last_updated || new Date().toISOString(),
            };
        });

        // Add history entries
        rawHistory.forEach(h => {
            const key = (h.name || "").toLowerCase().trim();
            if (!groups[key]) {
                groups[key] = {
                    name: h.name,
                    category: h.category || "Raw Material",
                    currentRate: Number(h.rate) || 0,
                    unit: "Unit",
                    revisions: [],
                    lastUpdated: h.created_at || h.effective_date,
                };
            }
            groups[key].revisions.push(h);
        });

        // Ensure revisions are sorted descending by created_at / effective_date
        Object.values(groups).forEach(g => {
            g.revisions.sort((a, b) => {
                const tA = new Date(a.created_at || a.effective_date).getTime();
                const tB = new Date(b.created_at || b.effective_date).getTime();
                return tB - tA;
            });
        });

        return Object.values(groups).sort((a, b) => a.name.localeCompare(b.name));
    }, [data, rawHistory]);

    // Filtered items for history tab
    const filteredHistoryGroups = useMemo(() => {
        return groupedHistory.filter(g => {
            if (filterCategory !== "All" && g.category !== filterCategory) return false;
            if (searchQuery.trim()) {
                const q = searchQuery.toLowerCase();
                return g.name.toLowerCase().includes(q) || g.category.toLowerCase().includes(q);
            }
            return true;
        });
    }, [groupedHistory, filterCategory, searchQuery]);

    const toggleExpand = (itemName: string) => {
        setExpandedItems(prev => ({
            ...prev,
            [itemName]: !prev[itemName],
        }));
    };

    const expandAll = () => {
        const all: Record<string, boolean> = {};
        filteredHistoryGroups.forEach(g => { all[g.name] = true; });
        setExpandedItems(all);
    };

    const collapseAll = () => {
        setExpandedItems({});
    };

    const reset = () => {
        setEditingId(null);
        setCategory(""); setName(""); setUnit(""); setRate("");
    };

    const invalidateAllRateQueries = () => {
        qc.invalidateQueries({ queryKey: ["rate_masters"] });
        qc.invalidateQueries({ queryKey: ["dynamic_rates"] });
        qc.invalidateQueries({ queryKey: ["rate_history_list"] });
        qc.invalidateQueries({ queryKey: ["costing_rates_raw_material"] });
        qc.invalidateQueries({ queryKey: ["inventory_raw_materials"] });
        qc.invalidateQueries({ queryKey: ["inventory_raw_materials_for_rates"] });
        qc.invalidateQueries({ queryKey: ["production_orders"] });
        qc.invalidateQueries({ queryKey: ["production_order"] });
        qc.invalidateQueries({ queryKey: ["po_elements"] });
        qc.invalidateQueries({ queryKey: ["all_project_elements_po"] });
    };

    // The rate itself is saved before these two run, so say exactly what did not get saved
    const recordHistory = async (entries: { category: string; name: string; rate: number; old_rate: number; reason?: string }[]) => {
        const effective_date = new Date().toISOString().split("T")[0];
        const { error } = await (supabase as any).from("rate_history").insert(entries.map(e => ({ ...e, effective_date })));
        if (error) toast.error(`The rate was saved, but not its history: ${error.message}`);
    };
    const syncInventoryRate = async (p: { name: string; rate: number }) => {
        const { error } = await (supabase as any)
            .from("inventory_raw_materials")
            .update({ unit_rate: p.rate, updated_at: new Date().toISOString() })
            .eq("material_name", p.name);
        if (error) toast.error(`The rate was saved, but inventory was not updated: ${error.message}`);
    };

    const createMut = useMutation({
        mutationFn: async (p: any) => {
            const { data: insData, error } = await supabase.from("rate_masters").insert(p).select().single();
            if (error) throw error;

            // Record in rate history with old_rate = 0
            await recordHistory([{ category: p.category, name: p.name, rate: p.rate, old_rate: 0, reason: "Initial Rate Creation" }]);

            // Keep inventory_raw_materials synchronized
            await syncInventoryRate(p);
        },
        onSuccess: () => {
            invalidateAllRateQueries();
            toast.success("Rate added and synchronized to inventory!");
            reset();
            setIsOpen(false);
        },
        onError: (e: Error) => toast.error(e.message),
    });

    const updateMut = useMutation({
        mutationFn: async (p: any) => {
            const previousRow = data.find(d => d.id === editingId || d.name.toLowerCase() === p.name.toLowerCase());
            const oldRate = previousRow ? previousRow.rate : 0;

            const { error } = await (supabase as any)
                .from("rate_masters")
                .update({ ...p, updated_at: new Date().toISOString() })
                .eq("id", editingId!);
            if (error) {
                // If id was a synthesized inv- id, upsert into rate_masters
                throwIfSaveFailed(await (supabase as any).from("rate_masters").upsert({
                    category: p.category,
                    name: p.name,
                    unit: p.unit,
                    rate: p.rate,
                    updated_at: new Date().toISOString()
                }, { onConflict: "category,name" }), "the rate");
            }

            // Record versioned change into rate history
            await recordHistory([{ category: p.category, name: p.name, rate: p.rate, old_rate: oldRate, reason: "Rate Revision" }]);

            // Keep inventory_raw_materials synchronized
            await syncInventoryRate(p);
        },
        onSuccess: () => {
            invalidateAllRateQueries();
            toast.success("Rate updated and synchronized across all inventory tabs!");
            reset();
            setIsOpen(false);
        },
        onError: (e: Error) => toast.error(e.message),
    });

    const deleteMut = useMutation({
        mutationFn: async (id: string) => {
            const { error } = await supabase.from("rate_masters").delete().eq("id", id);
            if (error) throw error;
        },
        onSuccess: () => {
            invalidateAllRateQueries();
            toast.success("Rate deleted");
        },
        onError: (e: Error) => toast.error(e.message),
    });

    const seedDefaultsMut = useMutation({
        mutationFn: async () => {
            const defaults = [
                ...Object.entries(DEFAULT_RATES.mixRates).map(([name, rate]) => ({ category: "Mix Design", name, unit: "per m3", rate })),
                { category: "Steel", name: "Steel Basic", unit: "per tonne", rate: DEFAULT_RATES.steelBasicPerTonne },
                { category: "Steel", name: "Steel GST", unit: "per tonne", rate: DEFAULT_RATES.steelGstPerTonne },
                { category: "Steel", name: "Strand Basic", unit: "per tonne", rate: DEFAULT_RATES.strandBasicPerTonne },
                { category: "Steel", name: "Strand GST", unit: "per tonne", rate: DEFAULT_RATES.strandGstPerTonne },
                { category: "Machinery", name: "Standard", unit: "per m3", rate: DEFAULT_RATES.machineryStandard },
                { category: "Machinery", name: "HCS", unit: "per m3", rate: DEFAULT_RATES.machineryHcs },
                { category: "Module", name: "Consumables", unit: "per m3", rate: DEFAULT_RATES.consumables },
                { category: "Module", name: "Labour Standard", unit: "per m3", rate: DEFAULT_RATES.labourStandard },
                { category: "Module", name: "Labour HCS", unit: "per m3", rate: DEFAULT_RATES.labourHcs },
                { category: "Raw Material", name: "Cement", unit: "per tonne", rate: 5650 },
                { category: "Aggregate", name: "12.5mm Aggregate", unit: "per tonne", rate: 1250 },
                { category: "Aggregate", name: "20mm Aggregate", unit: "per tonne", rate: 1250 },
                { category: "Admixture", name: "Admixture", unit: "per liter", rate: 130 },
                { category: "Raw Material", name: "Flyash", unit: "per tonne", rate: 1000 },
                { category: "Aggregate", name: "Metal Sand", unit: "per tonne", rate: 1250 },
            ];

            // Insert or upsert into rate_masters
            for (const d of defaults) {
                throwIfSaveFailed(await supabase.from("rate_masters").upsert(d, { onConflict: "category,name" }), `the rate for ${d.name}`);
            }

            await recordHistory(defaults.map(d => ({ category: d.category, name: d.name, rate: d.rate, old_rate: 0 })));
        },
        onSuccess: () => {
            invalidateAllRateQueries();
            toast.success("Default rates loaded and synchronized!");
        },
        onError: (e: Error) => toast.error(e.message),
    });

    const handleEdit = (row: Row) => {
        setEditingId(row.id);
        setCategory(row.category); setName(row.name);
        setUnit(row.unit); setRate(row.rate);
        setIsOpen(true);
    };

    const handleSave = () => {
        if (!category || !name || !unit || rate === "") { toast.error("All fields are required"); return; }
        const payload = { category, name, unit, rate: Number(rate) };
        if (editingId) updateMut.mutate(payload); else createMut.mutate(payload);
    };

    const filteredData = useMemo(() => {
        return data.filter(d => {
            if (filterCategory !== "All" && d.category !== filterCategory) return false;
            if (searchQuery.trim()) {
                const q = searchQuery.toLowerCase();
                return d.name.toLowerCase().includes(q) || d.category.toLowerCase().includes(q);
            }
            return true;
        });
    }, [data, filterCategory, searchQuery]);

    return (
        <div className="flex flex-col min-h-screen bg-background">
            <PageHeader
                title="Rate Masters"
                actions={
                    <div className="flex items-center gap-2">
                        {data.length === 0 && !isLoading && (
                            <Button size="sm" variant="outline" onClick={() => seedDefaultsMut.mutate()} disabled={seedDefaultsMut.isPending}>
                                Load Default Rates
                            </Button>
                        )}
                        <Button size="sm" className="gap-1.5" onClick={() => { reset(); setIsOpen(true); }}>
                            <Plus className="h-3.5 w-3.5" /> New Rate
                        </Button>
                    </div>
                }
            />

            <div className="p-4 lg:p-6 space-y-4">
                {/* Top Tabs Switcher: Current Rates vs Rate Revision History */}
                <div className="flex items-center justify-between border-b border-border pb-2.5">
                    <div className="flex items-center bg-muted/70 p-0.5 rounded-lg border border-border">
                        <button
                            onClick={() => setActiveTab("rates")}
                            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                                activeTab === "rates"
                                    ? "bg-primary text-primary-foreground shadow-xs"
                                    : "text-muted-foreground hover:text-foreground"
                            }`}
                        >
                            <Layers3 className="size-3.5" />
                            <span>Current Master Rates</span>
                            <span className="font-mono text-[10px] opacity-80 ml-0.5">({data.length})</span>
                        </button>
                        <button
                            onClick={() => setActiveTab("history")}
                            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                                activeTab === "history"
                                    ? "bg-primary text-primary-foreground shadow-xs"
                                    : "text-muted-foreground hover:text-foreground"
                            }`}
                        >
                            <History className="size-3.5" />
                            <span>Rate Revision History (Collapsible)</span>
                            <span className="font-mono text-[10px] opacity-80 ml-0.5">({rawHistory.length})</span>
                        </button>
                    </div>

                    {/* Quick Filters */}
                    <div className="flex items-center gap-2">
                        <div className="relative w-48 sm:w-64">
                            <Search className="absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
                            <Input
                                placeholder="Search material or rate..."
                                value={searchQuery}
                                onChange={e => setSearchQuery(e.target.value)}
                                className="h-8 pl-8 text-xs bg-background"
                            />
                        </div>
                        <Select value={filterCategory} onValueChange={setFilterCategory}>
                            <SelectTrigger className="w-36 sm:w-44 h-8 text-xs bg-background">
                                <SelectValue placeholder="Category" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="All">All Categories</SelectItem>
                                {CATEGORIES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                {/* Edit / New Rate Dialog */}
                <Dialog open={isOpen} onOpenChange={(o) => { setIsOpen(o); if (!o) reset(); }}>
                    <DialogContent className="max-w-md">
                        <DialogHeader>
                            <DialogTitle>{editingId ? "Edit Item Rate" : "New Item Rate"}</DialogTitle>
                        </DialogHeader>
                        <div className="grid gap-3.5 py-3">
                            <div className="space-y-1.5">
                                <label className="text-xs font-medium text-muted-foreground">Category</label>
                                <Select value={category} onValueChange={setCategory}>
                                    <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Select Category" /></SelectTrigger>
                                    <SelectContent>
                                        {CATEGORIES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-medium text-muted-foreground">Material / Item Name</label>
                                <Input 
                                    className="h-8 text-xs" 
                                    placeholder="e.g. 20mm Aggregate or Steel - 16mm" 
                                    value={name} 
                                    onChange={e => setName(e.target.value)} 
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-medium text-muted-foreground">Unit of Measure (UOM)</label>
                                <Input 
                                    className="h-8 text-xs" 
                                    placeholder="e.g. per tonne, per liter, per bag" 
                                    value={unit} 
                                    onChange={e => setUnit(e.target.value)} 
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-medium text-muted-foreground">Rate (₹)</label>
                                <Input 
                                    className="h-8 text-xs" 
                                    type="number" 
                                    placeholder="Enter cost per unit" 
                                    value={rate} 
                                    onChange={e => setRate(e.target.value ? Number(e.target.value) : "")} 
                                />
                            </div>
                        </div>
                        <div className="flex justify-end gap-2 mt-2">
                            <Button variant="outline" size="sm" onClick={() => { reset(); setIsOpen(false); }}>Cancel</Button>
                            <Button size="sm" onClick={handleSave} disabled={createMut.isPending || updateMut.isPending}>
                                {editingId ? "Update & Save History" : "Save New Rate"}
                            </Button>
                        </div>
                    </DialogContent>
                </Dialog>

                {/* TAB 1: Current Master Rates Table */}
                {activeTab === "rates" && (
                    <div className="bg-card border border-border rounded-lg overflow-hidden shadow-2xs">
                        <div className="overflow-x-auto">
                            <table className="w-full text-xs">
                                <thead className="bg-muted/40 border-b border-border">
                                    <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left whitespace-nowrap">
                                        <th className="px-4 py-2.5 font-bold">Category</th>
                                        <th className="px-4 py-2.5 font-bold">Item Name</th>
                                        <th className="px-4 py-2.5 font-bold">Unit</th>
                                        <th className="px-4 py-2.5 font-bold text-right">Master Rate (₹)</th>
                                        <th className="px-4 py-2.5 font-bold">Last Updated</th>
                                        <th className="px-4 py-2.5 w-[80px] text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {isLoading ? (
                                        <tr><td colSpan={6} className="px-4 py-8 text-center text-xs text-muted-foreground">Loading rates...</td></tr>
                                    ) : filteredData.length === 0 ? (
                                        <tr><td colSpan={6} className="px-4 py-8 text-center text-xs text-muted-foreground">No rates found matching criteria.</td></tr>
                                    ) : filteredData.map(row => (
                                        <tr key={row.id} className="border-b border-border/60 hover:bg-muted/30 transition-colors whitespace-nowrap">
                                            <td className="px-4 py-2.5">
                                                <Badge variant="outline" className="text-[10px] font-normal">
                                                    {row.category}
                                                </Badge>
                                            </td>
                                            <td className="px-4 py-2.5 font-medium text-foreground">{row.name}</td>
                                            <td className="px-4 py-2.5 text-muted-foreground">{row.unit}</td>
                                            <td className="px-4 py-2.5 font-mono font-bold text-emerald-600 dark:text-emerald-400 text-right">
                                                ₹ {Number(row.rate).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                            </td>
                                            <td className="px-4 py-2.5 text-muted-foreground font-mono text-[11px]">
                                                {new Date(row.last_updated || row.updated_at || Date.now()).toLocaleDateString("en-IN")}
                                            </td>
                                            <td className="px-4 py-2.5 text-right">
                                                <div className="flex items-center justify-end gap-1">
                                                    <Button 
                                                        variant="ghost" 
                                                        size="icon" 
                                                        className="h-7 w-7 text-primary hover:bg-primary/10 cursor-pointer" 
                                                        onClick={() => handleEdit(row)}
                                                        title="Edit Rate & Record Revision"
                                                    >
                                                        <Pencil className="h-3.5 w-3.5" />
                                                    </Button>
                                                    <Button 
                                                        variant="ghost" 
                                                        size="icon" 
                                                        className="h-7 w-7 text-destructive hover:bg-destructive/10 cursor-pointer" 
                                                        onClick={() => { if (confirm(`Delete rate for "${row.name}"?`)) deleteMut.mutate(row.id); }}
                                                        title="Delete Rate"
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" />
                                                    </Button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {/* TAB 2: Collapsible Rate History Table (Viewed by Item) */}
                {activeTab === "history" && (
                    <div className="space-y-3">
                        <div className="flex items-center justify-between text-xs bg-muted/30 px-3 py-1.5 rounded-md border border-border">
                            <span className="text-muted-foreground">
                                Click on any item below to view its chronological rate changes and price revisions.
                            </span>
                            <div className="flex items-center gap-2">
                                <Button variant="ghost" size="sm" className="h-6 text-[11px] px-2 cursor-pointer" onClick={expandAll}>
                                    Expand All
                                </Button>
                                <Button variant="ghost" size="sm" className="h-6 text-[11px] px-2 cursor-pointer" onClick={collapseAll}>
                                    Collapse All
                                </Button>
                            </div>
                        </div>

                        <div className="bg-card border border-border rounded-lg overflow-hidden shadow-2xs divide-y divide-border">
                            {filteredHistoryGroups.length === 0 ? (
                                <p className="py-8 text-center text-xs text-muted-foreground">No rate history recorded yet.</p>
                            ) : (
                                filteredHistoryGroups.map(group => {
                                    const isExpanded = !!expandedItems[group.name];
                                    const revCount = group.revisions.length;

                                    return (
                                        <div key={group.name} className="transition-colors">
                                            {/* Collapsible Header Row */}
                                            <div
                                                onClick={() => toggleExpand(group.name)}
                                                className={`flex items-center justify-between px-4 py-2.5 cursor-pointer hover:bg-muted/40 transition-colors ${
                                                    isExpanded ? "bg-muted/30 font-medium" : ""
                                                }`}
                                            >
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <button 
                                                        className="size-5 flex items-center justify-center rounded hover:bg-background text-muted-foreground transition-transform"
                                                        aria-label="Toggle expansion"
                                                    >
                                                        {isExpanded ? (
                                                            <ChevronDown className="size-4 text-primary" />
                                                        ) : (
                                                            <ChevronRight className="size-4" />
                                                        )}
                                                    </button>
                                                    <span className="font-semibold text-foreground text-xs truncate">{group.name}</span>
                                                    <Badge variant="outline" className="text-[10px] font-normal">
                                                        {group.category}
                                                    </Badge>
                                                </div>

                                                <div className="flex items-center gap-4 text-xs font-mono shrink-0">
                                                    <div className="text-right">
                                                        <span className="text-[10px] text-muted-foreground uppercase font-sans mr-1.5">Active Rate:</span>
                                                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                                            ₹ {group.currentRate.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                        </span>
                                                        <span className="text-[10px] text-muted-foreground font-sans ml-1">/{group.unit}</span>
                                                    </div>

                                                    <Badge 
                                                        variant="secondary" 
                                                        className={`text-[10px] font-mono ${revCount > 1 ? "bg-amber-500/15 text-amber-600 dark:text-amber-400" : "bg-muted text-muted-foreground"}`}
                                                    >
                                                        {revCount} {revCount === 1 ? "record" : "revisions"}
                                                    </Badge>
                                                </div>
                                            </div>

                                            {/* Collapsible Content: Detailed Audit Trail Table */}
                                            {isExpanded && (
                                                <div className="bg-background/80 px-4 py-3 border-t border-border/80 pl-11">
                                                    {group.revisions.length === 0 ? (
                                                        <div className="text-xs text-muted-foreground italic py-1">
                                                            No past revisions recorded. Current rate is ₹ {group.currentRate.toFixed(2)}.
                                                        </div>
                                                    ) : (
                                                        <table className="w-full text-xs">
                                                            <thead>
                                                                <tr className="text-[10px] uppercase font-bold text-muted-foreground border-b border-border pb-1 text-left whitespace-nowrap">
                                                                    <th className="py-1.5 font-mono">Effective Date</th>
                                                                    <th className="py-1.5 font-mono text-right">Old Rate (₹)</th>
                                                                    <th className="py-1.5 font-mono text-right">New Rate (₹)</th>
                                                                    <th className="py-1.5 font-mono text-right">Rate Difference</th>
                                                                    <th className="py-1.5">Reason / Source</th>
                                                                    <th className="py-1.5 font-mono text-right">Timestamp</th>
                                                                </tr>
                                                            </thead>
                                                            <tbody className="divide-y divide-border/40">
                                                                {group.revisions.map((rev, revIdx) => {
                                                                    const nextOlder = group.revisions[revIdx + 1];
                                                                    const oldVal = rev.old_rate !== undefined && rev.old_rate !== null && Number(rev.old_rate) > 0
                                                                        ? Number(rev.old_rate)
                                                                        : (nextOlder ? Number(nextOlder.rate) : 0);
                                                                    const newVal = Number(rev.rate) || 0;
                                                                    const diff = newVal - oldVal;
                                                                    const pct = oldVal > 0 ? (diff / oldVal) * 100 : 0;

                                                                    return (
                                                                        <tr key={rev.id || revIdx} className="hover:bg-muted/20">
                                                                            <td className="py-2 font-mono text-[11px] text-foreground">
                                                                                {rev.effective_date ? new Date(rev.effective_date).toLocaleDateString("en-IN") : "—"}
                                                                            </td>
                                                                            <td className="py-2 font-mono text-right text-muted-foreground">
                                                                                {oldVal > 0 ? `₹ ${oldVal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}` : "—"}
                                                                            </td>
                                                                            <td className="py-2 font-mono font-bold text-right text-foreground">
                                                                                ₹ {newVal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                                                                            </td>
                                                                            <td className="py-2 font-mono text-right">
                                                                                {oldVal === 0 ? (
                                                                                    <span className="text-[10px] text-muted-foreground font-sans">Baseline Opening</span>
                                                                                ) : diff > 0 ? (
                                                                                    <span className="text-amber-600 dark:text-amber-400 font-bold inline-flex items-center gap-0.5">
                                                                                        <ArrowUpRight className="size-3" />
                                                                                        +₹ {diff.toFixed(2)} (+{pct.toFixed(1)}%)
                                                                                    </span>
                                                                                ) : diff < 0 ? (
                                                                                    <span className="text-emerald-600 dark:text-emerald-400 font-bold inline-flex items-center gap-0.5">
                                                                                        <ArrowDownRight className="size-3" />
                                                                                        -₹ {Math.abs(diff).toFixed(2)} ({pct.toFixed(1)}%)
                                                                                    </span>
                                                                                ) : (
                                                                                    <span className="text-muted-foreground text-[10px]">No change</span>
                                                                                )}
                                                                            </td>
                                                                            <td className="py-2 text-[11px] text-muted-foreground">
                                                                                {rev.reason || (oldVal === 0 ? "Opening Rate" : "Rate Revision")}
                                                                            </td>
                                                                            <td className="py-2 font-mono text-[10px] text-muted-foreground text-right">
                                                                                {new Date(rev.created_at || rev.effective_date).toLocaleString("en-IN", {
                                                                                    dateStyle: "short",
                                                                                    timeStyle: "short"
                                                                                })}
                                                                            </td>
                                                                        </tr>
                                                                    );
                                                                })}
                                                            </tbody>
                                                        </table>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
