import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState } from "react";
import { Pencil, Trash2, Plus } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/item-master")({
    head: () => ({ meta: [{ title: "Item Master · Precast ERP" }] }),
    component: ItemMasterPage,
});

type Row = {
    id: string;
    item_no: string;
    item_name: string;
    item_type: string | null;
    item_sub_type: string | null;
    item_category: string | null;
    item_uom: string | null;
    hsn_code: string | null;
};

const ITEM_TYPES = ["Level", "Precast Elements", "Raw Material", "Consumable", "Service"];
const ITEM_SUB_TYPES = ["Column Coping", "Compound Wall", "Concrete Mould", "Culvert", "Double-T", "Drain Base-HD", "Drain/Trench", "Drain/Trench Cover", "Footing", "Gallery Steps", "HCRW", "HCS", "HCW", "Landing", "Manhole Chamber", "Modular Unit", "Precast Beam", "Precast Column", "Precast Wall", "PT Beam", "Purlins", "Security Cabin", "Solid Slab", "Staircase", "Tank Cover", "Tank Parts", "Tank Slab", "Tanks", "Tiles", "Toilet", "Toilet Parts", "Wall Coping"];
const CATEGORIES = ["Level", "Finished Goods", "Semi Finished", "Raw Material"];
const UOMS = ["Bags", "kgs", "kl", "km", "Is", "m", "mm", "Mon", "m2", "m3", "Nos", "rm", "Sqft", "ton",
    "/hr", "/ltrs", "/Rm"
];

function ItemMasterPage() {
    const qc = useQueryClient();
    const [isOpen, setIsOpen] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);

    const [itemNo, setItemNo] = useState("");
    const [itemName, setItemName] = useState("");
    const [itemType, setItemType] = useState("");
    const [itemSubType, setItemSubType] = useState("");
    const [itemCategory, setItemCategory] = useState("");
    const [itemUom, setItemUom] = useState("");
    const [hsnCode, setHsnCode] = useState("");

    const { data = [], isLoading } = useQuery({
        queryKey: ["item_master"],
        queryFn: async () => {
            const { data, error } = await supabase.from("item_master").select("*").order("created_at", { ascending: false });
            if (error) throw error;
            return data as Row[];
        },
    });

    const reset = () => {
        setEditingId(null);
        setItemNo(""); setItemName(""); setItemType(""); setItemSubType(""); setItemCategory(""); setItemUom(""); setHsnCode("");
    };

    const createMut = useMutation({
        mutationFn: async (p: any) => { const { error } = await supabase.from("item_master").insert(p); if (error) throw error; },
        onSuccess: () => { qc.invalidateQueries({ queryKey: ["item_master"] }); toast.success("Item added"); reset(); setIsOpen(false); },
        onError: (e: Error) => toast.error(e.message),
    });
    const updateMut = useMutation({
        mutationFn: async (p: any) => { const { error } = await supabase.from("item_master").update(p).eq("id", editingId!); if (error) throw error; },
        onSuccess: () => { qc.invalidateQueries({ queryKey: ["item_master"] }); toast.success("Item updated"); reset(); setIsOpen(false); },
        onError: (e: Error) => toast.error(e.message),
    });
    const deleteMut = useMutation({
        mutationFn: async (id: string) => { const { error } = await supabase.from("item_master").delete().eq("id", id); if (error) throw error; },
        onSuccess: () => { qc.invalidateQueries({ queryKey: ["item_master"] }); toast.success("Deleted"); },
        onError: (e: Error) => toast.error(e.message),
    });

    const handleEdit = (row: Row) => {
        setEditingId(row.id);
        setItemNo(row.item_no); setItemName(row.item_name);
        setItemType(row.item_type || ""); setItemSubType(row.item_sub_type || "");
        setItemCategory(row.item_category || ""); setItemUom(row.item_uom || ""); setHsnCode(row.hsn_code || "");
        setIsOpen(true);
    };

    const handleSave = () => {
        if (!itemName.trim()) { toast.error("Item Name is required"); return; }
        const maxNum = data.reduce((max, r) => {
            const n = /^\d+$/.test((r.item_no || "").trim()) ? parseInt(r.item_no.trim(), 10) : 0;
            return n > max ? n : max;
        }, 0);
        const finalItemNo = itemNo.trim() || String(Math.max(maxNum, data.length) + 1).padStart(2, "0");
        const payload = { item_no: finalItemNo, item_name: itemName.trim(), item_type: itemType, item_sub_type: itemSubType, item_category: itemCategory, item_uom: itemUom, hsn_code: hsnCode || null };
        if (editingId) updateMut.mutate(payload); else createMut.mutate(payload);
    };

    return (
        <div>
            <PageHeader
                title="Item Master"
                actions={<Button size="sm" className="gap-1.5" onClick={() => { reset(); setIsOpen(true); }}><Plus className="h-3.5 w-3.5" /> New</Button>}
            />
            <div className="p-6 space-y-5">
                <Dialog open={isOpen} onOpenChange={(o) => { setIsOpen(o); if (!o) reset(); }}>
                    <DialogContent className="max-w-5xl">
                        <DialogHeader><DialogTitle>{editingId ? "Edit Item" : "New Item"}</DialogTitle></DialogHeader>
                        <div className="grid grid-cols-6 gap-4 items-end">
                            <div className="space-y-2">
                                <label className="text-[13px] font-medium text-muted-foreground">Item No</label>
                                <Input className="h-9" value={itemNo} onChange={e => setItemNo(e.target.value)} />
                            </div>
                            <div className="col-span-2 space-y-2">
                                <label className="text-[13px] font-medium text-muted-foreground">Item Name</label>
                                <Input className="h-9" placeholder="Enter Item Name" value={itemName} onChange={e => setItemName(e.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <label className="text-[13px] font-medium text-muted-foreground">Item Type</label>
                                <Select value={itemType} onValueChange={setItemType}>
                                    <SelectTrigger className="h-9"><SelectValue placeholder="Select the item type" /></SelectTrigger>
                                    <SelectContent>{ITEM_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <label className="text-[13px] font-medium text-muted-foreground">Item Sub Type</label>
                                <Select value={itemSubType} onValueChange={setItemSubType}>
                                    <SelectTrigger className="h-9"><SelectValue placeholder="Select sub type" /></SelectTrigger>
                                    <SelectContent>{ITEM_SUB_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <label className="text-[13px] font-medium text-muted-foreground">Item UOM</label>
                                <Select value={itemUom} onValueChange={setItemUom}>
                                    <SelectTrigger className="h-9"><SelectValue placeholder="Select" /></SelectTrigger>
                                    <SelectContent>{UOMS.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <label className="text-[13px] font-medium text-muted-foreground">Item Category</label>
                                <Select value={itemCategory} onValueChange={setItemCategory}>
                                    <SelectTrigger className="h-9"><SelectValue placeholder="Select" /></SelectTrigger>
                                    <SelectContent>{CATEGORIES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <label className="text-[13px] font-medium text-muted-foreground">HSN Code</label>
                                <Input className="h-9" placeholder="Enter HSN Code" value={hsnCode} onChange={e => setHsnCode(e.target.value)} />
                            </div>
                        </div>
                        <div className="mt-6 flex justify-center gap-3">
                            <Button onClick={handleSave} disabled={createMut.isPending || updateMut.isPending}>{editingId ? "Update" : "Save"}</Button>
                            <Button variant="outline" onClick={() => { reset(); setIsOpen(false); }}>Close</Button>
                        </div>
                    </DialogContent>
                </Dialog>

                <div className="bg-card border border-border rounded-sm overflow-hidden">
                    <div className="flex justify-between items-center p-4 border-b border-border">
                        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
                            <span>Show</span>
                            <Select defaultValue="10"><SelectTrigger className="w-16 h-8 text-[13px]"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="10">10</SelectItem><SelectItem value="25">25</SelectItem><SelectItem value="50">50</SelectItem></SelectContent></Select>
                            <span>entries</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="text-[13px] text-muted-foreground">Search:</span>
                            <Input className="h-8 w-[200px]" />
                        </div>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-[13px]">
                            <thead className="bg-muted/30 border-b border-border">
                                <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                                    <th className="px-4 py-2.5 font-medium">Item No</th>
                                    <th className="px-4 py-2.5 font-medium">Item Name</th>
                                    <th className="px-4 py-2.5 font-medium">Item Type</th>
                                    <th className="px-4 py-2.5 font-medium">Item Sub Type</th>
                                    <th className="px-4 py-2.5 font-medium">Item Category</th>
                                    <th className="px-4 py-2.5 font-medium">UOM</th>
                                    <th className="px-4 py-2.5 font-medium">HSN Code</th>
                                    <th className="px-4 py-2.5 w-[80px]"></th>
                                </tr>
                            </thead>
                            <tbody>
                                {isLoading ? (
                                    <tr><td colSpan={8} className="px-4 py-8 text-center text-sm text-muted-foreground">Loading...</td></tr>
                                ) : data.length === 0 ? (
                                    <tr><td colSpan={8} className="px-4 py-8 text-center text-sm text-muted-foreground">No items found.</td></tr>
                                ) : data.map(row => (
                                    <tr key={row.id} className="border-b border-border/60 hover:bg-accent/5">
                                        <td className="px-4 py-2.5 mono text-xs text-muted-foreground">{row.item_no || "-"}</td>
                                        <td className="px-4 py-2.5 font-medium text-primary">{row.item_name}</td>
                                        <td className="px-4 py-2.5 text-muted-foreground/80">{row.item_type || "-"}</td>
                                        <td className="px-4 py-2.5 text-muted-foreground/80">{row.item_sub_type || "-"}</td>
                                        <td className="px-4 py-2.5 text-muted-foreground/80">{row.item_category || "-"}</td>
                                        <td className="px-4 py-2.5 text-muted-foreground/80">{row.item_uom || "-"}</td>
                                        <td className="px-4 py-2.5 text-muted-foreground/80">{row.hsn_code || "-"}</td>
                                        <td className="px-4 py-2.5">
                                            <div className="flex items-center justify-end gap-1">
                                                <Button variant="ghost" size="icon" className="h-8 w-8 text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:bg-blue-950/30 dark:hover:bg-blue-950/30" onClick={() => handleEdit(row)}>
                                                    <Pencil className="h-4 w-4" />
                                                </Button>
                                                <Button variant="ghost" size="icon" className="h-8 w-8 text-red-600 dark:text-red-400 hover:text-red-700 dark:text-red-400 hover:bg-red-50 dark:bg-red-950/30 dark:hover:bg-red-950/30" onClick={() => { if (confirm("Delete this item?")) deleteMut.mutate(row.id); }}>
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    );
}
