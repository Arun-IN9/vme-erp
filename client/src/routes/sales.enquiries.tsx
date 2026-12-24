import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  Plus,
  Pencil,
  Trash2,
  Search,
  FileText,
  Package,
  Building2,
  ArrowRight,
  Sparkles,
  Layers,
  ShieldCheck,
  CheckCircle2,
  Tag,
  MapPin,
  Wrench,
} from "lucide-react";
import { fmtINR } from "@/lib/mock";
import { listAllEnquirySurveys } from "@/lib/topography-survey-db";
import {
  SALES_PRODUCT_CATEGORIES,
  SalesProductCategory,
  StandardProduct,
  INITIAL_STANDARD_PRODUCTS,
  mapSalesCategoryToLibraryCategory,
  fetchProductLibrary,
  CONFIGURATOR_STANDARD_TANKS,
  getConfiguratorTankProducts,
} from "@/lib/product-library";

export const Route = createFileRoute("/sales/enquiries")({
  head: () => ({
    meta: [
      { title: "Sales Enquiries · VME Precast ERP" },
      { name: "description", content: "Capture and track customer enquiries for precast concrete products from first contact to quotation." },
      { property: "og:title", content: "Sales Enquiries · VME Precast ERP" },
      { property: "og:description", content: "Capture and track customer enquiries for precast concrete products." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: EnquiriesPage,
});

const STATUSES = ["New", "Contacted", "Qualified", "Quoted", "Won", "Lost"];

export interface EnquiryItem {
  id: string;
  product_category: SalesProductCategory;
  selected_product_id: string;
  is_custom_product: boolean;
  product_name: string;
  dimensions: string;
  unit: string;
  capacity_litres?: string | number;
  qty: string | number;
  specifications?: string;
  indicative_rate?: number;
}

const defaultFirstEnquiryItem: EnquiryItem = {
  id: "item-1",
  product_category: "Water Tank",
  selected_product_id: "",
  is_custom_product: false,
  product_name: "",
  dimensions: "",
  unit: "Litres",
  capacity_litres: "",
  qty: "1",
  specifications: "",
  indicative_rate: 0,
};

const emptyForm = {
  id: "",
  enquiry_no: "",
  enquiry_date: new Date().toISOString().slice(0, 10),
  enquiry_type: "Product" as "Product" | "Project",
  items: [defaultFirstEnquiryItem] as EnquiryItem[],
  project_name: "",
  customer_name: "",
  contact_person: "",
  phone: "",
  email: "",
  location: "",
  address_line1: "",
  address_line2: "",
  product_type: "Water Tank",
  requirement_details: "",
  user_notes: "",
  source: "Direct",
  status: "New",
};

export function parseEnquiryItems(row: any, libraryProducts: StandardProduct[] = []): EnquiryItem[] {
  if (row.requirement_details) {
    try {
      const parsed = JSON.parse(row.requirement_details);
      if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0) {
        return parsed.items;
      }
    } catch {}
  }
  if (Array.isArray(row.items) && row.items.length > 0) {
    return row.items;
  }

  // Fallback for single product / legacy enquiry
  const isStandardCat = SALES_PRODUCT_CATEGORIES.includes(row.product_type as any);
  const prodCat: SalesProductCategory = isStandardCat ? row.product_type : (row.product_category || "Water Tank");
  const selectedProdId = row.selected_product_id || "";
  const matchedProd = libraryProducts.find((p) => p.id === selectedProdId);

  return [{
    id: "item-1",
    product_category: prodCat,
    selected_product_id: selectedProdId,
    is_custom_product: row.is_custom_product || false,
    product_name: row.custom_product_name || matchedProd?.name || `${prodCat} Precast Product`,
    dimensions: row.custom_dimensions || matchedProd?.specs?.dimensions || matchedProd?.dimensions || "",
    unit: row.custom_unit || matchedProd?.unit || (prodCat === "Water Tank" ? "Litres" : "unit"),
    capacity_litres: row.custom_capacity || matchedProd?.capacity_litres || "",
    qty: row.qty || "1",
    specifications: "",
    indicative_rate: matchedProd?.price || 0,
  }];
}

function EnquiriesPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ ...emptyForm });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [libraryProducts, setLibraryProducts] = useState<StandardProduct[]>([]);

  // Load products dynamically from library
  useEffect(() => {
    fetchProductLibrary().then((prods) => {
      setLibraryProducts(prods || []);
    });
  }, []);

  // Standard Configurator Tanks strictly sorted ascending by capacity (6 KL -> 50 KL)
  const sortedStandardConfiguratorTanks = useMemo(() => {
    return [...CONFIGURATOR_STANDARD_TANKS].sort((a, b) => a.kl - b.kl);
  }, []);

  // Custom tanks currently in Configurator (saved presets or active draft)
  const customConfiguratorTanks = useMemo(() => {
    if (typeof window === "undefined") return [];
    try {
      const allCfg = getConfiguratorTankProducts();
      return allCfg.filter(
        (p) => p.id.startsWith("custom-tank-") || p.id === "active-configurator-tank-draft"
      );
    } catch {
      return [];
    }
  }, [open]);

  // Combined product catalog for object lookups and previews
  const allAvailableProducts = useMemo(() => {
    const list: StandardProduct[] = [];
    const cfgProducts = getConfiguratorTankProducts();
    list.push(...cfgProducts);
    for (const lp of libraryProducts) {
      if (!list.some((p) => p.id === lp.id)) {
        list.push(lp);
      }
    }
    return list;
  }, [libraryProducts, open]);

  const { data = [], isLoading } = useQuery({
    queryKey: ["sales_enquiries"],
    staleTime: 3 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    queryFn: async () => {
      let rawData: any[] = [];
      try {
        const { data, error } = await (supabase as any)
          .from("sales_enquiries")
          .select("*")
          .order("enquiry_date", { ascending: false })
          .limit(200);

        if (!error && Array.isArray(data)) {
          rawData = data;
        } else if (error) {
          console.warn("Remote sales_enquiries query error:", error);
        }
      } catch (err) {
        console.warn("Remote sales_enquiries query error:", err);
      }

      return (rawData || []).map((r) => {
        let parsedItems: EnquiryItem[] = [];
        let parsedNotes = r.requirement_details || "";

        if (r.requirement_details) {
          try {
            const parsed = JSON.parse(r.requirement_details);
            if (parsed && Array.isArray(parsed.items)) {
              parsedItems = parsed.items;
              parsedNotes = parsed.notes || "";
            }
          } catch {}
        }

        const isStandardCat = SALES_PRODUCT_CATEGORIES.includes(r.product_type as any);
        const enqType = parsedItems.length > 0 ? "Product" : (isStandardCat ? "Product" : (r.product_type?.startsWith("Project:") ? "Project" : (r.product_type && !isStandardCat ? "Project" : "Product")));
        const prodCat = parsedItems.length > 0 ? parsedItems[0].product_category : (isStandardCat ? r.product_type : "Water Tank");
        const projName = !isStandardCat ? (r.product_type?.replace(/^Project:\s*/, "") || "") : "";

        if (parsedItems.length === 0 && enqType === "Product") {
          parsedItems = [{
            id: "item-1",
            product_category: prodCat,
            selected_product_id: r.selected_product_id || "",
            is_custom_product: r.is_custom_product || false,
            product_name: r.product_type || `${prodCat} Product`,
            dimensions: "",
            unit: prodCat === "Water Tank" ? "Litres" : "unit",
            qty: "1",
          }];
        }

        return {
          ...r,
          enquiry_type: enqType,
          product_category: prodCat,
          project_name: projName,
          items: parsedItems,
          user_notes: parsedNotes,
        };
      });
    },
  });

  const { data: savedSurveys = [] } = useQuery({
    queryKey: ["all-enquiry-topography-surveys"],
    queryFn: listAllEnquirySurveys,
  });

  const rows = useMemo(
    () =>
      data.filter((r) => {
        const okS = statusFilter === "all" || r.status === statusFilter;
        const matchesCategory = categoryFilter === "all" ||
          r.product_category === categoryFilter ||
          r.product_type === categoryFilter ||
          (Array.isArray(r.items) && r.items.some((it: any) => it.product_category === categoryFilter));
        const q = search.trim().toLowerCase();
        const itemNamesStr = Array.isArray(r.items) ? r.items.map((it: any) => `${it.product_name} ${it.product_category}`).join(" ") : "";
        const okQ =
          !q ||
          [r.enquiry_no, r.customer_name, r.contact_person, r.location, r.product_type, r.product_category, r.project_name, itemNamesStr]
            .filter(Boolean)
            .some((v: string) => v.toLowerCase().includes(q));
        return okS && matchesCategory && okQ;
      }),
    [data, search, statusFilter, categoryFilter],
  );

  const totals = useMemo(() => {
    const totalCount = data.length;
    const wonCount = data.filter((r) => r.status === "Won").length;
    const winRate = totalCount > 0 ? Math.round((wonCount / totalCount) * 100) : 0;
    return {
      count: totalCount,
      open: data.filter((r) => !["Won", "Lost"].includes(r.status)).length,
      won: wonCount,
      winRate: `${winRate}%`,
    };
  }, [data]);

  function addNewItem() {
    const defaultCat: SalesProductCategory = "Water Tank";
    const newItem: EnquiryItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      product_category: defaultCat,
      selected_product_id: "",
      is_custom_product: false,
      product_name: "",
      dimensions: "",
      unit: defaultCat === "Water Tank" ? "Litres" : "unit",
      capacity_litres: "",
      qty: "1",
      specifications: "",
    };
    setForm((prev) => ({ ...prev, items: [...prev.items, newItem] }));
  }

  function removeItem(index: number) {
    if (form.items.length <= 1) return;
    setForm((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index),
    }));
  }

  function updateItemField(index: number, field: keyof EnquiryItem, value: any) {
    setForm((prev) => {
      const newItems = [...prev.items];
      newItems[index] = {
        ...newItems[index],
        [field]: value,
      };
      return { ...prev, items: newItems };
    });
  }

  function handleItemCategoryChange(index: number, category: SalesProductCategory) {
    setForm((prev) => {
      const newItems = [...prev.items];
      const defaultUnit = category === "Water Tank" ? "Litres" : (category === "Drain" ? "Meters" : "unit");
      newItems[index] = {
        ...newItems[index],
        product_category: category,
        selected_product_id: "",
        is_custom_product: false,
        product_name: "",
        dimensions: "",
        unit: defaultUnit,
        capacity_litres: "",
        indicative_rate: 0,
      };
      return { ...prev, items: newItems };
    });
  }

  function handleItemProductSelect(index: number, prodId: string) {
    setForm((prev) => {
      const newItems = [...prev.items];
      const item = newItems[index];

      if (prodId === "CUSTOM") {
        newItems[index] = {
          ...item,
          selected_product_id: "CUSTOM",
          is_custom_product: true,
          product_name: item.product_name || `Custom Precast ${item.product_category}`,
          unit: item.product_category === "Water Tank" ? "Litres" : (item.product_category === "Drain" ? "Meters" : "unit"),
        };
        return { ...prev, items: newItems };
      }

      if (prodId === "NONE" || !prodId) {
        newItems[index] = {
          ...item,
          selected_product_id: "",
          is_custom_product: false,
          product_name: "",
          dimensions: "",
          capacity_litres: "",
          indicative_rate: 0,
        };
        return { ...prev, items: newItems };
      }

      const prod = allAvailableProducts.find((p) => p.id === prodId);
      if (prod) {
        newItems[index] = {
          ...item,
          selected_product_id: prod.id,
          is_custom_product: false,
          product_name: prod.name,
          dimensions: prod.specs?.dimensions || prod.dimensions || "",
          unit: prod.unit || (item.product_category === "Water Tank" ? "Litres" : "unit"),
          capacity_litres: prod.capacity_litres || "",
          indicative_rate: prod.price || 0,
        };
      }
      return { ...prev, items: newItems };
    });
  }

  function openNew() {
    const next = `ENQ-${String(data.length + 1).padStart(4, "0")}`;
    setForm({
      ...emptyForm,
      enquiry_no: next,
      items: [{ ...defaultFirstEnquiryItem, id: `item-${Date.now()}` }],
    });
    setOpen(true);
  }

  function openEdit(row: any) {
    const isStandardCat = SALES_PRODUCT_CATEGORIES.includes(row.product_type as any);
    const enqType = row.enquiry_type || (isStandardCat ? "Product" : (row.project_name ? "Project" : "Product"));
    const items = parseEnquiryItems(row, allAvailableProducts);

    setForm({
      id: row.id,
      enquiry_no: row.enquiry_no ?? "",
      enquiry_date: row.enquiry_date ?? "",
      enquiry_type: enqType,
      items: items.length > 0 ? items : [{ ...defaultFirstEnquiryItem, id: `item-${Date.now()}` }],
      project_name: row.project_name || (!isStandardCat ? row.product_type : "") || "",
      customer_name: row.customer_name ?? "",
      contact_person: row.contact_person ?? "",
      phone: row.phone ?? "",
      email: row.email ?? "",
      location: row.location ?? "",
      address_line1: row.address_line1 ?? "",
      address_line2: row.address_line2 ?? "",
      product_type: row.product_type ?? (items[0]?.product_category || "Water Tank"),
      requirement_details: row.requirement_details ?? "",
      user_notes: row.user_notes || (typeof row.requirement_details === "string" && !row.requirement_details.startsWith("{") ? row.requirement_details : ""),
      source: row.source ?? "Direct",
      status: row.status ?? "New",
    });
    setOpen(true);
  }

  async function save() {
    if (!form.enquiry_no.trim() || !form.customer_name.trim()) {
      toast.error("Enquiry number and customer name are required");
      return;
    }
    
    let resolvedProductType = form.enquiry_type === "Product" 
      ? form.items.map((it) => {
          const name = it.is_custom_product 
            ? it.product_name 
            : (allAvailableProducts.find(p => p.id === it.selected_product_id)?.name || it.product_name || it.product_category);
          const qtyStr = it.qty ? ` (${it.qty} ${it.unit || 'unit'})`.trim() : "";
          return `${it.product_category}: ${name}${qtyStr}`;
        }).join("; ")
      : (form.project_name ? `Project: ${form.project_name}` : "Bespoke Project");

    if (!resolvedProductType) {
      resolvedProductType = form.enquiry_type === "Product" ? "Precast Products" : "Project";
    }

    // Build location string for storage & compatibility
    const resolvedLocation = [form.location, form.address_line1, form.address_line2].filter(Boolean).join(", ");
    
    // Structured details saving
    const structuredRequirementDetails = JSON.stringify({
      items: form.enquiry_type === "Product" ? form.items : [],
      notes: form.user_notes || "",
      summary: resolvedProductType,
    });

    const payload: any = {
      enquiry_no: form.enquiry_no,
      enquiry_date: form.enquiry_date || new Date().toISOString().slice(0, 10),
      customer_name: form.customer_name,
      contact_person: form.contact_person || null,
      phone: form.phone || null,
      email: form.email || null,
      location: resolvedLocation || null,
      product_type: resolvedProductType,
      requirement_details: structuredRequirementDetails,
      source: form.source || "Direct",
      status: form.status || "New",
    };

    // Direct sync to Supabase
    try {
      if (form.id) {
        const { error } = await (supabase as any).from("sales_enquiries").update(payload).eq("id", form.id);
        if (error) throw error;
      } else {
        const { error } = await (supabase as any).from("sales_enquiries").insert([payload]);
        if (error) throw error;
      }
    } catch (err: any) {
      console.error("Supabase save error:", err);
      toast.error("Failed to save enquiry: " + err.message);
      return;
    }

    toast.success(form.id ? "Enquiry updated" : "Enquiry saved successfully");
    setOpen(false);
    qc.invalidateQueries({ queryKey: ["sales_enquiries"] });
    qc.invalidateQueries({ queryKey: ["sales_enquiries", "picker"] });
  }

  async function remove(row: any) {
    if (!confirm(`Delete enquiry ${row.enquiry_no}?`)) return;

    try {
      const { error } = await (supabase as any).from("sales_enquiries").delete().eq("id", row.id);
      if (error) throw error;
      toast.success("Enquiry deleted");
    } catch (err: any) {
      console.error("Delete error:", err);
      toast.error("Failed to delete enquiry: " + err.message);
    }

    qc.invalidateQueries({ queryKey: ["sales_enquiries"] });
  }

  function handleCreateQuote(enquiry: any) {
    navigate({ to: "/sales/quotes", search: { enquiry_id: enquiry.id } as any });
  }

  return (
    <div>
      <PageHeader title="Sales — Enquiries" />
      <div className="p-6 space-y-5">
        <div className="grid md:grid-cols-4 gap-3">
          <StatCard label="Total Enquiries" value={totals.count} accent="accent" />
          <StatCard label="Open Enquiries" value={totals.open} />
          <StatCard label="Won / Converted" value={totals.won} accent="green" />
          <StatCard label="Conversion Rate" value={totals.winRate} />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input className="pl-9" placeholder="Search customer, enquiry no, product, project..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-48"><SelectValue placeholder="All Categories" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Requirements</SelectItem>
              {SALES_PRODUCT_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button onClick={openNew} className="gap-2 bg-primary text-primary-foreground shadow-sm">
            <Plus className="h-4 w-4" /> New Enquiry
          </Button>
        </div>

        <div className="border border-border rounded-lg bg-card overflow-x-auto shadow-sm">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead>Enquiry #</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Requirement</TableHead>
                <TableHead>Contact & Location</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Loading enquiries...</TableCell></TableRow>}
              {!isLoading && rows.length === 0 && <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">No enquiries found. Click "New Enquiry" to create one.</TableCell></TableRow>}
              {rows.map((r) => {
                const isProduct = (r.enquiry_type === "Product" || (!r.enquiry_type && r.product_category)) ?? true;
                const displayCategory = r.product_category || r.product_type || (isProduct ? "Water Tank" : "Project");
                const hasMultipleItems = Array.isArray(r.items) && r.items.length > 0;
                const linkedSurvey = savedSurveys.find((s: any) => s.enquiry_id === r.id || s.enquiry_no === r.enquiry_no);

                return (
                  <TableRow key={r.id} className="hover:bg-muted/30 transition-colors">
                    <TableCell className="mono font-semibold text-primary">{r.enquiry_no}</TableCell>
                    <TableCell className="mono text-xs text-muted-foreground">{r.enquiry_date}</TableCell>
                    <TableCell>
                      <div className="font-semibold text-foreground">{r.customer_name}</div>
                      {r.project_name && <div className="text-xs text-muted-foreground">Project: {r.project_name}</div>}
                    </TableCell>
                    <TableCell>
                      {isProduct ? (
                        <div className="space-y-1 max-w-[280px]">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Package className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                            {hasMultipleItems && r.items.length > 1 ? (
                              r.items.map((it: any, idx: number) => (
                                <Badge key={idx} variant="secondary" className="bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800 font-medium text-[10px] py-0">
                                  {it.product_category}{it.qty ? ` (${it.qty})` : ""}
                                </Badge>
                              ))
                            ) : (
                              <Badge variant="secondary" className="bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800 font-medium text-xs">
                                {displayCategory}
                              </Badge>
                            )}
                          </div>
                          {linkedSurvey && (
                            <div className="flex items-center gap-1">
                              <Badge
                                variant="outline"
                                className="bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 text-[10px] py-0 gap-1 font-semibold cursor-pointer hover:bg-emerald-100"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigate({ to: "/configurator", search: { product: "wall", enquiry_id: r.id } as any });
                                }}
                                title="Click to view topography survey & material workout in Configurator"
                              >
                                <MapPin className="size-2.5" />
                                Topo: {linkedSurvey.total_length_m}m · {linkedSurvey.total_bays} bays ({linkedSurvey.material_workout?.concrete_m3 || 0}m³ conc)
                              </Badge>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5">
                            <Building2 className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
                            <Badge variant="outline" className="bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800 font-medium">
                              {r.project_name || "Project"}
                            </Badge>
                          </div>
                          {linkedSurvey && (
                            <Badge
                              variant="outline"
                              className="bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 text-[10px] py-0 gap-1 font-semibold cursor-pointer hover:bg-emerald-100"
                              onClick={(e) => {
                                e.stopPropagation();
                                navigate({ to: "/configurator", search: { product: "wall", enquiry_id: r.id } as any });
                              }}
                              title="Click to view topography survey & material workout in Configurator"
                            >
                              <MapPin className="size-2.5" />
                              Topo: {linkedSurvey.total_length_m}m ({linkedSurvey.total_bays} bays)
                            </Badge>
                          )}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-medium">{r.contact_person || "—"}</div>
                      <div className="text-muted-foreground">{[r.phone, r.location].filter(Boolean).join(" • ")}</div>
                    </TableCell>
                    <TableCell><StatusBadge status={r.status} /></TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          size="sm"
                          variant={linkedSurvey ? "secondary" : "outline"}
                          className={cn(
                            "h-8 gap-1 text-xs",
                            linkedSurvey
                              ? "bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300"
                              : "border-emerald-600/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                          )}
                          title="Open Configurator Tool (Water Tank, U-Drain, or Compound Wall)"
                          onClick={() => navigate({ to: "/configurator", search: { enquiry_id: r.id } as any })}
                        >
                          <Wrench className="h-3.5 w-3.5 text-emerald-600" />
                          Tool
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 gap-1 text-xs border-primary/30 text-primary hover:bg-primary/10"
                          title="Create Quote against this enquiry"
                          onClick={() => handleCreateQuote(r)}
                        >
                          <FileText className="h-3.5 w-3.5" /> Quote <ArrowRight className="h-3 w-3 opacity-60" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-8 w-8 text-blue-600 dark:text-blue-400" onClick={() => openEdit(r)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-8 w-8 text-red-600 dark:text-red-400" onClick={() => remove(r)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Package className="h-5 w-5 text-primary" />
              {form.id ? "Edit Sales Enquiry" : "New Sales Enquiry"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 pt-1">
            {/* 1. Customer Details Entry */}
            <div className="grid md:grid-cols-2 gap-3.5">
              <div>
                <Label className="text-xs font-semibold">Enquiry #</Label>
                <Input
                  readOnly
                  className="mt-1 font-mono font-bold bg-muted/40 text-foreground cursor-not-allowed border-border/80 select-none"
                  value={form.enquiry_no}
                />
              </div>
              <div>
                <Label className="text-xs font-semibold">Enquiry Date</Label>
                <Input className="mt-1" type="date" value={form.enquiry_date} onChange={(e) => setForm({ ...form, enquiry_date: e.target.value })} />
              </div>
              <div className="md:col-span-2">
                <Label className="text-xs font-semibold">Customer / Client Name *</Label>
                <Input className="mt-1 font-medium" value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} placeholder="e.g. CASAGRAND Builders Pvt Ltd" />
              </div>
              <div>
                <Label className="text-xs font-semibold">Contact Person</Label>
                <Input className="mt-1" value={form.contact_person} onChange={(e) => setForm({ ...form, contact_person: e.target.value })} placeholder="e.g. Mr. Rajesh Kumar" />
              </div>
              <div>
                <Label className="text-xs font-semibold">Phone / Mobile</Label>
                <Input className="mt-1" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="e.g. +91 98765 43210" />
              </div>
              <div>
                <Label className="text-xs font-semibold">Email</Label>
                <Input className="mt-1" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="e.g. purchase@casagrand.in" />
              </div>
              <div>
                <Label className="text-xs font-semibold">Site Location / City</Label>
                <Input className="mt-1" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="e.g. Chennai, Sriperumbudur" />
              </div>
              <div>
                <Label className="text-xs font-semibold">Address Line 1</Label>
                <Input className="mt-1" value={form.address_line1} onChange={(e) => setForm({ ...form, address_line1: e.target.value })} placeholder="Plot / Survey No, Street Name" />
              </div>
              <div>
                <Label className="text-xs font-semibold">Address Line 2</Label>
                <Input className="mt-1" value={form.address_line2} onChange={(e) => setForm({ ...form, address_line2: e.target.value })} placeholder="Industrial Estate, Area / Landmark" />
              </div>
            </div>

            {/* 2. Requirement Section with Multi-Product Support */}
            <div className="bg-muted/40 p-4 rounded-lg border border-border space-y-4">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Package className="h-4 w-4 text-primary" /> Requirement Scope
                </div>
                {form.enquiry_type === "Product" && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={addNewItem}
                    className="h-7 gap-1 text-xs text-primary border-primary/40 hover:bg-primary/10 font-semibold"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Another Product
                  </Button>
                )}
              </div>

              <div>
                <Label className="text-xs font-semibold">Requirement Type</Label>
                <Select
                  value={form.enquiry_type}
                  onValueChange={(v: "Product" | "Project") => {
                    setForm({
                      ...form,
                      enquiry_type: v,
                    });
                  }}
                >
                  <SelectTrigger className="mt-1 bg-background font-medium">
                    <SelectValue placeholder="Select Products or Project" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Product">
                      <div className="flex items-center gap-2 font-medium">
                        <Package className="h-4 w-4 text-blue-600" />
                        <span>Precast Products ({form.items.length} {form.items.length === 1 ? 'Product' : 'Products'})</span>
                      </div>
                    </SelectItem>
                    <SelectItem value="Project">
                      <div className="flex items-center gap-2 font-medium">
                        <Building2 className="h-4 w-4 text-purple-600" />
                        <span>Custom Bespoke Project</span>
                      </div>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Multi-Product List */}
              {form.enquiry_type === "Product" ? (
                <div className="space-y-3.5 pt-1">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <span>Products Requested ({form.items.length})</span>
                    <span className="text-[11px] text-muted-foreground font-normal">Select library catalog models or configure custom products</span>
                  </div>

                  {form.items.map((item, index) => {
                    const isWaterTank = item.product_category === "Water Tank";
                    const libCat = mapSalesCategoryToLibraryCategory(item.product_category);
                    const matchingProds = libraryProducts.filter((p) => p.category === libCat);
                    const selectedProdObj = item.selected_product_id && item.selected_product_id !== "CUSTOM"
                      ? allAvailableProducts.find((p) => p.id === item.selected_product_id)
                      : undefined;

                    return (
                      <div key={item.id || index} className="bg-background border border-border/80 rounded-lg p-3.5 space-y-3 relative shadow-xs">
                        <div className="flex items-center justify-between border-b border-border/50 pb-2">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-primary/10 text-primary border border-primary/20 font-mono">
                              Product #{index + 1}
                            </span>
                            <span className="text-xs font-bold text-foreground">
                              {item.product_name || item.product_category}
                            </span>
                            {item.qty && (
                              <Badge variant="outline" className="text-[10px] text-muted-foreground">
                                Qty: {item.qty} {item.unit || "unit"}
                              </Badge>
                            )}
                          </div>

                          {form.items.length > 1 && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => removeItem(index)}
                              className="h-6 w-6 p-0 text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40"
                              title="Remove Product"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <Label className="text-xs font-semibold">Product Category</Label>
                            <Select
                              value={item.product_category}
                              onValueChange={(v: SalesProductCategory) => handleItemCategoryChange(index, v)}
                            >
                              <SelectTrigger className="mt-1 bg-background font-medium text-blue-600 dark:text-blue-400">
                                <SelectValue placeholder="Select Category" />
                              </SelectTrigger>
                              <SelectContent>
                                {SALES_PRODUCT_CATEGORIES.map((cat) => (
                                  <SelectItem key={cat} value={cat}>
                                    {cat}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                          <div>
                            <Label className="text-xs font-semibold">Select Model / Custom Option</Label>
                            <Select
                              value={item.selected_product_id || (item.is_custom_product ? "CUSTOM" : "NONE")}
                              onValueChange={(prodId) => handleItemProductSelect(index, prodId)}
                            >
                              <SelectTrigger className="mt-1 bg-background font-medium text-primary">
                                <SelectValue placeholder={isWaterTank ? "Select From Configurator" : "— Select Model / Option —"} />
                              </SelectTrigger>
                              <SelectContent>
                                {isWaterTank ? (
                                  <>
                                    <SelectItem value="NONE" className="text-muted-foreground">
                                      Select From Configurator
                                    </SelectItem>
                                    {/* Standard Configurator Water Tanks strictly in ascending capacity order */}
                                    {sortedStandardConfiguratorTanks.map((t) => (
                                      <SelectItem key={t.id} value={t.id}>
                                        {t.kl} KL ({t.dimensions})
                                      </SelectItem>
                                    ))}
                                    {/* Custom Tank if present in Configurator */}
                                    {customConfiguratorTanks.map((ct) => {
                                      const dims = ct.specs?.dimensions || ct.dimensions || "";
                                      return (
                                        <SelectItem
                                          key={ct.id}
                                          value={ct.id}
                                          className="text-amber-700 dark:text-amber-400 font-medium"
                                        >
                                          {ct.name} {dims ? `(${dims})` : ""}
                                        </SelectItem>
                                      );
                                    })}
                                    {/* Preserve legacy selection if editing an older enquiry with a non-configurator ID */}
                                    {item.selected_product_id &&
                                      item.selected_product_id !== "NONE" &&
                                      item.selected_product_id !== "CUSTOM" &&
                                      !sortedStandardConfiguratorTanks.some((t) => t.id === item.selected_product_id) &&
                                      !customConfiguratorTanks.some((ct) => ct.id === item.selected_product_id) && (
                                        <SelectItem value={item.selected_product_id}>
                                          {selectedProdObj?.name || item.product_name || item.selected_product_id}
                                        </SelectItem>
                                      )}
                                  </>
                                ) : (
                                  <>
                                    <SelectItem value="NONE" className="text-muted-foreground">
                                      — Select from Precast Library —
                                    </SelectItem>
                                    {matchingProds.map((p) => {
                                      const dims = p.specs?.dimensions || p.dimensions || "";
                                      return (
                                        <SelectItem key={p.id} value={p.id}>
                                          {p.name} {dims ? `(${dims})` : ""}
                                        </SelectItem>
                                      );
                                    })}
                                    <SelectItem
                                      value="CUSTOM"
                                      className="font-semibold text-amber-600 dark:text-amber-400"
                                    >
                                      ⚡ + Custom Product (Enter Custom Specs & Dimensions)
                                    </SelectItem>
                                  </>
                                )}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>

                        {/* Standard Product Specification Preview Card */}
                        {selectedProdObj && !item.is_custom_product && (
                          <div className="bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 rounded-md p-2.5 space-y-1.5 text-xs">
                            <div className="flex items-center justify-between font-semibold text-sky-900 dark:text-sky-200">
                              <span className="flex items-center gap-1.5">
                                <ShieldCheck className="h-3.5 w-3.5 text-sky-600" />
                                {selectedProdObj.name} ({selectedProdObj.code})
                              </span>
                              <Badge variant="secondary" className="bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-300 font-mono text-[10px]">
                                ₹{selectedProdObj.price.toLocaleString("en-IN")}/{selectedProdObj.unit}
                              </Badge>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 text-muted-foreground text-[11px]">
                              <div>
                                <span className="text-[10px] uppercase font-bold text-slate-500 block">Dimensions:</span>
                                <span className="font-medium text-foreground">{selectedProdObj.specs?.dimensions || selectedProdObj.dimensions || "Standard"}</span>
                              </div>
                              {selectedProdObj.capacity_litres ? (
                                <div>
                                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Capacity:</span>
                                  <span className="font-medium text-foreground">{selectedProdObj.capacity_litres.toLocaleString("en-IN")} Litres</span>
                                </div>
                              ) : (
                                <div>
                                  <span className="text-[10px] uppercase font-bold text-slate-500 block">UOM / Unit:</span>
                                  <span className="font-medium text-foreground">{selectedProdObj.unit}</span>
                                </div>
                              )}
                              <div>
                                <span className="text-[10px] uppercase font-bold text-slate-500 block">Concrete Grade:</span>
                                <span className="font-medium text-foreground">{selectedProdObj.specs?.concreteGrade || "M40 / M60"}</span>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Custom Product Specification Entry */}
                        {item.is_custom_product && (
                          <div className="bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-md p-3 space-y-2.5">
                            <div className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                              <Sparkles className="h-3.5 w-3.5 text-amber-600" /> Custom Product Specifications
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                              <div className="md:col-span-2">
                                <Label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">Custom Product / Model Name</Label>
                                <Input
                                  className="mt-1 h-8 text-xs bg-background font-medium"
                                  value={item.product_name}
                                  onChange={(e) => updateItemField(index, "product_name", e.target.value)}
                                  placeholder="e.g. 15 KL High-Capacity Modular Tank"
                                />
                              </div>
                              <div>
                                <Label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">UOM / Unit</Label>
                                <Input
                                  className="mt-1 h-8 text-xs bg-background font-medium"
                                  value={item.unit}
                                  onChange={(e) => updateItemField(index, "unit", e.target.value)}
                                  placeholder="e.g. Litres / unit / m"
                                />
                              </div>
                              <div className="md:col-span-2">
                                <Label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">Custom Dimensions / Size (L x W x H)</Label>
                                <Input
                                  className="mt-1 h-8 text-xs bg-background font-medium"
                                  value={item.dimensions}
                                  onChange={(e) => updateItemField(index, "dimensions", e.target.value)}
                                  placeholder="e.g. 4.2m x 2.4m x 2.2m (Inner Size)"
                                />
                              </div>
                              {item.product_category === "Water Tank" && (
                                <div>
                                  <Label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">Capacity (Litres)</Label>
                                  <Input
                                    type="number"
                                    className="mt-1 h-8 text-xs bg-background font-medium"
                                    value={item.capacity_litres || ""}
                                    onChange={(e) => updateItemField(index, "capacity_litres", e.target.value)}
                                    placeholder="e.g. 15000"
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Quantity and Item Notes */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                          <div>
                            <Label className="text-xs font-semibold">Required Quantity *</Label>
                            <div className="flex items-center gap-1 mt-1">
                              <Input
                                type="number"
                                className="h-8 text-xs bg-background font-semibold"
                                value={item.qty}
                                onChange={(e) => updateItemField(index, "qty", e.target.value)}
                                placeholder="1"
                              />
                              <span className="text-xs text-muted-foreground font-medium px-1.5 py-1 bg-muted rounded border border-border shrink-0">
                                {item.unit || "unit"}
                              </span>
                            </div>
                          </div>
                          <div className="sm:col-span-2">
                            <Label className="text-xs font-semibold">Product Specific Remarks / Specs (Optional)</Label>
                            <Input
                              className="mt-1 h-8 text-xs bg-background font-medium"
                              value={item.specifications || ""}
                              onChange={(e) => updateItemField(index, "specifications", e.target.value)}
                              placeholder="e.g. Heavy Duty Cover Slab, With Lifting Hooks"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  <Button
                    type="button"
                    variant="outline"
                    onClick={addNewItem}
                    className="w-full h-9 border-dashed border-primary/40 text-primary hover:bg-primary/5 font-semibold text-xs gap-1.5"
                  >
                    <Plus className="h-4 w-4" /> + Add Another Product to this Enquiry
                  </Button>
                </div>
              ) : (
                <div>
                  <Label className="text-xs font-semibold">Project Name / Reference</Label>
                  <Input
                    className="mt-1 bg-background font-medium"
                    value={form.project_name}
                    onChange={(e) => setForm({ ...form, project_name: e.target.value, product_type: e.target.value })}
                    placeholder="e.g. Metro Line 4 Pier Caps"
                  />
                </div>
              )}
            </div>

            {/* 3. Lead Source, Status & Details */}
            <div className="grid md:grid-cols-2 gap-3.5">
              <div>
                <Label className="text-xs font-semibold">Lead Source</Label>
                <Select value={form.source} onValueChange={(v) => setForm({ ...form, source: v })}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["Direct", "Referral", "Website", "Tender", "Exhibition", "Architect"].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs font-semibold">Enquiry Status</Label>
                <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="md:col-span-2">
                <Label className="text-xs font-semibold">General Enquiry Notes & Site Constraints</Label>
                <Textarea
                  className="mt-1 text-xs"
                  rows={2}
                  value={form.user_notes}
                  onChange={(e) => setForm({ ...form, user_notes: e.target.value })}
                  placeholder="Enter delivery schedule, access constraints, commercial preferences..."
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={save} className="bg-primary text-primary-foreground font-semibold">Save Enquiry</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
