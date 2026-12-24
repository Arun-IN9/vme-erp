import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { cn } from "@/lib/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import {
  LayoutGrid,
  Plus,
  Building2,
  Layers,
  Trash2,
  Package,
  FileText,
  CheckCircle2,
  ArrowRight,
  RefreshCw,
  Sparkles,
  Cuboid,
  ShieldCheck,
  Zap,
  Eye,
  Box,
  Pencil,
  MapPin,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { deleteProjectCascade } from "@/lib/project-deletion";
import { syncTankSalesOrdersToTanksDivision } from "@/lib/tanks-management";
import {
  StandardProduct,
  getAllConfiguratorProducts,
} from "@/lib/product-library";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";

export const Route = createFileRoute("/planning-project-master")({
  head: () => ({ meta: [{ title: "Project Master · Planning · Precast ERP" }] }),
  component: PlanningProjectMasterPage,
});

function matchProjectCode(codeA?: string, codeB?: string): boolean {
  if (!codeA || !codeB) return false;
  const a = codeA.trim().toUpperCase();
  const b = codeB.trim().toUpperCase();
  if (a === b) return true;
  const normA = a.replace(/^PR-?/i, "");
  const normB = b.replace(/^PR-?/i, "");
  return normA.length > 0 && normA === normB;
}

const FACTORY_OPTIONS = [
  "Apollo-Factory",
  "AVP-Factory",
  "CEEBROS CW Factory",
  "Century Plyboards CW",
  "Compound Wall-Factory",
  "CSD1-Cheyyar-Factory",
  "CSD2-Barqur-Factory",
  "CSD3-DRAIN-Factory",
  "CtrlS Ambattur - Factory",
  "CTRLS HYD Facade Factory",
  "CtrlS Road - Factory",
  "CtrlS-CladdingWall",
  "DAC Factory",
  "DAC-Factory",
  "Drain-Factory",
  "Factory",
  "GBL - RockWool - Factory",
  "GBL_SGI-Factory",
  "GCC Culvert - Factory",
  "Hariharan RMC Plant",
  "HCS-Factory",
  "HTC Holdings Private Ltd",
  "IOCL-Retaining wall-Ocean",
  "Kalees Medavakkam-Factory",
  "Kalees-Medavakkam-02-Fact",
  "Kaleeswari Nest Factory",
  "Kaleeswari-Factory",
  "Kanyakumari Bridge",
  "KPR-Factory",
  "KPR-Site Factory",
  "Lakeside-CHEM",
  "LI Hosur - Factory",
  "LI Sri City - Factory",
  "MADRAS FLUORINE - Factory",
  "Manhole Chamber - Factory",
  "Nalur",
  "NDR BVCH - Factory",
  "NDR Cochin",
  "NDR Ettimadai RW",
  "NDR Goa A3 - Factory",
  "NDR Goa Pharma-F",
  "NDR Hosur RW",
  "NDR Infra HCW-Factory",
  "NDR Infra Phase II",
  "NDR SPACE HCW CBI",
  "NDR SPACE PESO-Factory",
  "NDR Sricity A2",
  "NDR-Goa-A4-Factory",
  "Nest-P2-Factory",
  "Nest-P3-Factory",
  "NLAG - Factory",
  "Ocean- India Gateway",
  "Ocean-Ola-Factory",
  "Ocean-ZF - Oragadam",
  "Pagalmedu A2-Factory",
  "Pagalmedu Wall - Factory",
  "Pandian Chemicals",
  "R.R.I Bridge Beam",
  "SEW HHF - Factory",
  "SK Precast Tech HCS",
  "Smart Cube-Factory",
  "SNU Drain-Factory",
  "SOM Comp Wall - Factory",
  "STP Slab CSD1 - F",
  "STW KOCHIN",
  "Suroj-HCW-Factory",
  "Suroj-Welspun-Factory",
  "Tanks-Factory",
  "TAPCO PNEUMATICS - HCW",
  "Tata Drain - Factory",
  "Tejas - Drain",
  "Tiles-Factory",
  "Toilet-Factory",
  "URC CW - Factory",
  "Valiant A2 Partition",
  "Varama A2",
  "Varama WH-F",
  "VM HO",
  "Welspun A07 - Factory",
  "Welspun-Ocean-01-Factory",
  "Welspun-Ocean-02-Factory"
];

const SITE_OPTIONS = [
  "Apollo-Site",
  "CEEBROS CW Site",
  "Compound Wall-Site",
  "CSD 1-Cheyyar-Site",
  "CSD2-Bargur-Site",
  "CtrIS Ambattur - Site",
  "CTRLS HYD Facade Site",
  "CtrIS Road - Site",
  "CtrIS-Kolkatta Site",
  "DAC-Site",
  "Drain-Site",
  "GBL - RockWool - Site",
  "GBL-SGI-Site",
  "GCC Culvert - Site",
  "Kalees Medavakkam-Site",
  "Kalees-Medavakkam-02-Site",
  "Kaleesuwari Nest Compound",
  "Kaleesuwari Nest Site",
  "Kaleeswari-Site",
  "KPR-Batching Plant",
  "KPR-Electrical Works",
  "KPR-Gantry Cranes",
  "KPR-Labour Shed",
  "KPR-Precast Yard",
  "KPR-Site",
  "KPR-Staff Office",
  "KPR-Store",
  "LI Sri City - Site",
  "MADRAS FLUORINE - Site",
  "NDR BVCH - Site",
  "NDR Goa Pharma-S",
  "NDR SPACE PESO-Site",
  "Nest-P2-Site",
  "Nest-P3-Site",
  "NLAG - Site",
  "Ocean-Ola-Site",
  "Pagalmedu Wall - Site",
  "SEW HHF - Site",
  "Smart Cube-Site",
  "SNU Drain-Site",
  "SOM Comp Wall - Site",
  "STP Slab CSD1 - S",
  "Supply Only",
  "Suroj-Welspun-Site",
  "Tanks-Site",
  "Tata Drain - Site",
  "Toilet-Site",
  "URC Compound wall- site",
  "Varama WH-S",
  "Welspun A07 - Site",
  "Welspun-Ocean-01-Site",
  "Welspun-Ocean-02-Site"
];

function generateUniqueProjectCode(existingProjects: any[]): string {
  const currentYear = new Date().getFullYear().toString().slice(2); // "26"
  const prefix = `PR-${currentYear}`;

  let maxSeq = 0;
  existingProjects.forEach((p: any) => {
    if (p.project_code && typeof p.project_code === "string") {
      const match = p.project_code.match(/^PR-(\d{2})(\d{2,3})$/i);
      if (match && match[1] === currentYear) {
        const seq = parseInt(match[2], 10);
        if (seq > maxSeq) maxSeq = seq;
      }
    }
  });

  const nextSeq = String(maxSeq + 1).padStart(2, "0");
  let candidate = `${prefix}${nextSeq}`;

  let counter = maxSeq + 1;
  while (existingProjects.some((p: any) => (p.project_code || "").toUpperCase() === candidate.toUpperCase())) {
    counter++;
    candidate = `${prefix}${String(counter).padStart(2, "0")}`;
  }
  return candidate;
}

function PlanningProjectMasterPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState("");
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [isNewProjectModalOpen, setIsNewProjectModalOpen] = useState(false);
  const [inspectingProject, setInspectingProject] = useState<any | null>(null);
  const [editingProject, setEditingProject] = useState<any | null>(null);

  // Form states
  const [newProjectCode, setNewProjectCode] = useState("");
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("tab") === "tanks") {
        navigate({ to: "/tanks-division", replace: true });
      }
    }
  }, [navigate]);
  const [newProjectName, setNewProjectName] = useState("");
  const [selectedQuoteId, setSelectedQuoteId] = useState<string>("NONE");
  const [requirementType, setRequirementType] = useState<"PRODUCT" | "PROJECT">("PROJECT");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [productQuantity, setProductQuantity] = useState("1");
  const [elementPrefix, setElementPrefix] = useState("");
  const [newCostCentre, setNewCostCentre] = useState("");
  const [newSiteCostCentre, setNewSiteCostCentre] = useState("");
  const [newLocation, setNewLocation] = useState("");
  const [isCustomFactory, setIsCustomFactory] = useState(false);
  const [isCustomSite, setIsCustomSite] = useState(false);
  const [newStatus, setNewStatus] = useState("In Progress");
  const [isSaving, setIsSaving] = useState(false);

  // Fetch all project_elements with full attributes for inspection (Supabase + localStorage cache)
  const { data: elements = [], isLoading: isElementsLoading, refetch: refetchElements } = useQuery({
    queryKey: ["project_elements_planning_counts"],
    queryFn: async () => {
      const list: any[] = [];
      // 1. Fetch non-layout elements from Supabase (fast, single call because non-layout elements are ~266 rows)
      try {
        const { data, error } = await (supabase as any)
          .from("project_elements")
          .select("*")
          .neq("mark", "__LAYOUT_3D__")
          .order("created_at", { ascending: false });
        if (!error && data && Array.isArray(data)) {
          data.forEach((e: any) => {
            const pc = (e.project_code || "").toUpperCase();
            const mk = (e.mark || "").toUpperCase();
            if (pc !== "PR-2601" && !mk.startsWith("PR-2601")) {
              list.push(e);
            }
          });
        }
      } catch (err) {
        console.warn("project_elements query notice:", err);
      }

      // 1.5 Also fetch layout records for 3D layout projects (e.g. PR-2401)
      try {
        const { data: layoutData } = await (supabase as any)
          .from("project_elements")
          .select("*")
          .eq("mark", "__LAYOUT_3D__")
          .order("created_at", { ascending: false })
          .limit(50);
        if (layoutData && Array.isArray(layoutData)) {
          layoutData.forEach((lr: any) => {
            if (!list.some(x => x.mark === "__LAYOUT_3D__" && matchProjectCode(x.project_code, lr.project_code))) {
              list.push(lr);
            }
          });
        }
      } catch { }

      return list;
    },
  });

  // Fetch projects strictly from Supabase project_master (single source of truth)
  const { data: tableData = [], isLoading: isProjectsLoading, refetch: refetchProjects } = useQuery({
    queryKey: ["project_master"],
    queryFn: async () => {
      let list: any[] = [];
      try {
        const { data, error } = await supabase
          .from("project_master")
          .select("*")
          .order("created_at", { ascending: false });
        if (error) {
          console.warn("project_master query error:", error);
          throw error;
        }
        if (data && Array.isArray(data)) {
          list = data.filter((p: any) => {
            const code = (p.project_code || "").toUpperCase();
            const name = (p.project_name || "").toLowerCase();
            return code !== "PR-2601" && !name.includes("pr-2601") && !name.includes("compound wall");
          });
        }
      } catch (err) {
        console.warn("project_master query:", err);
      }
      return list;
    },
  });

  // Removed automatic page-load syncTankSalesOrdersToTanksDivision() so deleted elements are not recreated.

  // Fetch all active cost centres from cost_centre_master
  const { data: dbCostCentres = [] } = useQuery({
    queryKey: ["all_active_cost_centres"],
    queryFn: async () => {
      const { data, error } = await supabase.from("cost_centre_master").select("*").eq("status", "Active");
      if (error) return [];
      return data || [];
    },
  });

  const factoryCostCentres = useMemo(() => {
    const fromDb = dbCostCentres
      .filter((cc: any) => cc.type === "Factory")
      .map((cc: any) => cc.cost_centre);
    return Array.from(new Set([...fromDb, ...FACTORY_OPTIONS])).sort();
  }, [dbCostCentres]);

  const siteCostCentres = useMemo(() => {
    const fromDb = dbCostCentres
      .filter((cc: any) => cc.type === "Site")
      .map((cc: any) => cc.cost_centre);
    return Array.from(new Set([...fromDb, ...SITE_OPTIONS])).sort();
  }, [dbCostCentres]);

  // Fetch active locations from locations table (for yard/plant assignment)
  const { data: dbLocations = [] } = useQuery<
    Array<{ id: number; location_code: string; location_name: string; status: string | null }>
  >({
    queryKey: ["locations_master_all"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("locations")
          .select("id, location_code, location_name, status")
          .order("location_name", { ascending: true });
        if (error) return [];
        return (data || []).filter((l: any) => String(l.status || "").toLowerCase() !== "inactive");
      } catch {
        return [];
      }
    },
  });

  const locationOptions = useMemo(() => {
    const names = dbLocations.map((l: any) => String(l.location_name || "").trim()).filter(Boolean);
    return Array.from(new Set(names)).sort((a, b) => a.localeCompare(b));
  }, [dbLocations]);

  // Live listener for elements/project updates from configurator
  useEffect(() => {
    const handler = () => {
      refetchProjects();
      refetchElements();
    };
    window.addEventListener("precast:project_elements_updated", handler);
    window.addEventListener("storage", handler);
    return () => {
      window.removeEventListener("precast:project_elements_updated", handler);
      window.removeEventListener("storage", handler);
    };
  }, [refetchProjects, refetchElements]);

  // Fetch Quotations from sales_quotes
  const { data: salesQuotes = [] } = useQuery({
    queryKey: ["sales_quotes_for_project_master"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("sales_quotes")
          .select("*")
          .order("quote_date", { ascending: false });

        if (error || !data) return [];
        return (data as any[]).map((q) => {
          let meta: any = {};
          if (q.notes && typeof q.notes === "string" && q.notes.trim().startsWith("{")) {
            try {
              meta = JSON.parse(q.notes);
            } catch { }
          }
          return {
            ...q,
            customer_name: q.customer_name || meta.customer_name || "Client",
            product_name: meta.product_name || meta.project_title || "Precast Quotation Scope",
            total_amount: Number(q.total_amount || q.quote_amount || 0),
          };
        });
      } catch {
        return [];
      }
    },
  });

  // Fetch Standard Products strictly from Configurator (Tanks, Compound Walls, Drains, Toilets)
  const { data: standardProducts = [], refetch: refetchStandardProducts } = useQuery({
    queryKey: ["configurator_standard_products_catalog"],
    queryFn: async () => {
      return getAllConfiguratorProducts();
    },
  });

  const configuratorCategories = useMemo(() => {
    const cats = Array.from(new Set(standardProducts.map((p) => p.category))).filter(Boolean);
    return ["ALL", ...cats];
  }, [standardProducts]);

  const filteredStandardProducts = useMemo(() => {
    if (selectedCategory === "ALL") return standardProducts;
    return standardProducts.filter((p) => p.category === selectedCategory);
  }, [standardProducts, selectedCategory]);

  // Automatically compute unique Project Code and initialize form on modal open
  const openCreateModal = () => {
    setEditingProject(null);
    const autoCode = generateUniqueProjectCode(tableData);
    setNewProjectCode(autoCode);
    setNewProjectName("");
    setSelectedQuoteId("NONE");
    setRequirementType("PROJECT");
    setSelectedCategory("ALL");
    setNewCostCentre(factoryCostCentres[0] || "Apollo-Factory");
    setNewSiteCostCentre(siteCostCentres[0] || "Apollo-Site");
    setNewLocation(locationOptions[0] || "Main Yard");
    setIsCustomFactory(false);
    setIsCustomSite(false);
    setNewStatus("In Progress");
    setProductQuantity("1");

    // Select first product in Configurator catalog if available
    if (standardProducts.length > 0) {
      setSelectedProductId(standardProducts[0].id);
      setElementPrefix(standardProducts[0].code?.replace(/[^A-Za-z0-9]/g, "").slice(0, 6).toUpperCase() || "STD");
    } else {
      setSelectedProductId("");
      setElementPrefix("STD");
    }

    setIsNewProjectModalOpen(true);
  };

  const openEditModal = (row: any) => {
    setEditingProject(row);
    setNewProjectCode(row.project_code || "");
    setNewProjectName(row.project_name || "");
    setSelectedQuoteId("NONE");
    setRequirementType("PROJECT");
    setNewCostCentre(row.factory_costcentre || "");
    setNewSiteCostCentre(row.site_costcentre || "");
    setNewLocation(row.location || "");
    setIsCustomFactory(row.factory_costcentre ? !factoryCostCentres.includes(row.factory_costcentre) : false);
    setIsCustomSite(row.site_costcentre ? !siteCostCentres.includes(row.site_costcentre) : false);
    setNewStatus(row.status || "In Progress");
    setIsNewProjectModalOpen(true);
  };

  const handleQuickStatusChange = async (row: any, nextStatus: string) => {
    try {
      queryClient.setQueryData(["project_master"], (old: any) => {
        if (!Array.isArray(old)) return [];
        return old.map((p: any) => (p.id === row.id ? { ...p, status: nextStatus } : p));
      });

      const { error } = await supabase
        .from("project_master")
        .update({ status: nextStatus })
        .eq("id", row.id);

      if (error) throw error;
      toast.success(`Project ${row.project_code} status updated to ${nextStatus}`);
      queryClient.invalidateQueries({ queryKey: ["project_master"] });
      queryClient.invalidateQueries({ queryKey: ["project_master_list_all"] });
    } catch (err: any) {
      refetchProjects();
      toast.error("Failed to update status: " + err.message);
    }
  };

  // When Quotation is selected, auto-populate Project Name and product info
  const handleQuoteChange = (quoteId: string) => {
    setSelectedQuoteId(quoteId);
    if (quoteId === "NONE") return;

    const quote = salesQuotes.find((q: any) => q.id === quoteId || q.quote_no === quoteId);
    if (quote) {
      const generatedName = `${quote.customer_name} - ${quote.product_name}`;
      setNewProjectName(generatedName);

      // Match with standard product if any keyword matches
      const lowerProduct = (quote.product_name || "").toLowerCase();
      const matchedProd = standardProducts.find((p) => {
        const pNameLower = p.name.toLowerCase();
        return lowerProduct.split(/\s+/).some((w: string) => w.length > 2 && pNameLower.includes(w));
      });

      if (matchedProd) {
        setRequirementType("PROJECT");
        setSelectedProductId(matchedProd.id);
        setElementPrefix(matchedProd.code?.replace(/[^A-Za-z0-9]/g, "").slice(0, 6).toUpperCase() || "STD");
      }
    }
  };

  // Selected Standard Product details
  const selectedProduct = useMemo(() => {
    return standardProducts.find((p) => p.id === selectedProductId) || null;
  }, [standardProducts, selectedProductId]);

  // When selected product changes, update default element prefix
  useEffect(() => {
    if (selectedProduct) {
      const pfx = selectedProduct.code?.replace(/[^A-Za-z0-9]/g, "").slice(0, 6).toUpperCase() || "STD";
      setElementPrefix(pfx);
    }
  }, [selectedProduct]);

  const getElementsForProject = (proj: any): any[] => {
    if (!proj) return [];
    const pCode = (proj.project_code || proj.id || "").trim();
    const pName = (proj.project_name || "").trim().toLowerCase();

    // 1. Direct real elements match
    const direct = elements.filter((e: any) => {
      if (e.mark === "__LAYOUT_3D__") return false;
      const eCode = (e.project_code || "").trim();
      const eName = (e.project_name || e.name || "").trim().toLowerCase();
      return matchProjectCode(pCode, eCode) || (pName && eName && (pName === eName || pName.includes(eName) || eName.includes(pName)));
    });

    if (direct.length > 0) return direct;

    // 2. Fallback: Check if 3D layout record contains contained elements/panels in mould_data
    const layoutRows = elements.filter((e: any) => {
      const eCode = (e.project_code || "").trim();
      return matchProjectCode(pCode, eCode);
    });

    for (const lr of layoutRows) {
      const md = lr.mould_data;
      if (md && Array.isArray(md.elements) && md.elements.length > 0) {
        return md.elements.map((el: any) => ({
          ...el,
          id: el.id || `${lr.id}-${el.mark}`,
          project_code: el.project_code || proj.project_code || lr.project_code,
          status: el.status || "Planned",
          mould_dwg: el.mould_dwg || el.canonicalMouldDwg || `${el.mark}_M`,
          steel_dwg: el.steel_dwg || el.canonicalSteelDwg || `${el.mark}_S`,
        }));
      }
      if (md && Array.isArray(md.boxes) && md.boxes.length > 0) {
        const concreteBoxes = md.boxes.filter((b: any) => b.layer !== "water" && b.group !== "Water");
        return concreteBoxes.map((b: any, idx: number) => ({
          id: `${lr.id}-box-${idx}`,
          mark: b.element_mark || b.mark || `PNL-${String(idx + 1).padStart(2, "0")}`,
          name: b.element_name || b.name || `${b.group || "Precast"} Unit ${idx + 1}`,
          type: b.element_type || b.group || lr.type || "Precast Panel",
          floor: "Ground Level",
          project_code: proj.project_code || lr.project_code,
          grade: md.inputs?.grade || "M40",
          length: b.w || b.length,
          width: b.d || b.width,
          height: b.h || b.height,
          volume: b.volume || ((Number(b.w || 0) * Number(b.d || 0) * Number(b.h || 0)) / 1e9).toFixed(3),
          status: "Planned",
        }));
      }
    }

    return [];
  };

  const getElementCount = (projectCode: string) => {
    return getElementsForProject({ project_code: projectCode }).length;
  };

  // Check code uniqueness
  const isCodeUnique = useMemo(() => {
    if (!newProjectCode.trim()) return true;
    return !tableData.some(
      (p: any) =>
        (!editingProject || p.id !== editingProject.id) &&
        (p.project_code || "").toLowerCase() === newProjectCode.trim().toLowerCase()
    );
  }, [tableData, newProjectCode, editingProject]);

  // Action: Create Project & optionally generate predefined elements
  const handleCreateProject = async () => {
    const code = newProjectCode.trim();
    const name = newProjectName.trim() || `Project ${code}`;

    if (!code) {
      toast.error("Project Code is required");
      return;
    }

    if (!isCodeUnique) {
      toast.error(`Project Code "${code}" already exists! Please use a unique Project Code.`);
      return;
    }

    setIsSaving(true);
    try {
      if (editingProject) {
        // Edit mode: update existing project
        const updatePayload: any = {
          project_code: code,
          project_name: name,
          factory_costcentre: newCostCentre || `CC-${code}`,
          site_costcentre: newSiteCostCentre || `SITE-${code}`,
          location: newLocation || null,
          status: newStatus || "In Progress",
        };

        let { error: updateError } = await supabase
          .from("project_master")
          .update(updatePayload)
          .eq("id", editingProject.id);

        if (updateError && String(updateError.message || "").toLowerCase().includes("location")) {
          // Fallback if migration hasn't been executed yet in Supabase Cloud
          delete updatePayload.location;
          const retry = await supabase.from("project_master").update(updatePayload).eq("id", editingProject.id);
          updateError = retry.error;
        }

        if (updateError) throw updateError;

        // If project code changed, update project_elements as well
        if (editingProject.project_code !== code) {
          await supabase
            .from("project_elements" as any)
            .update({ project_code: code })
            .eq("project_code", editingProject.project_code);
        }

        toast.success(`✓ Project ${code} updated successfully!`);
        setIsNewProjectModalOpen(false);
        setEditingProject(null);
        refetchProjects();
        refetchElements();
        queryClient.invalidateQueries({ queryKey: ["project_master"] });
        queryClient.invalidateQueries({ queryKey: ["project_master_for_sync"] });
        queryClient.invalidateQueries({ queryKey: ["project_elements_planning_counts"] });
        queryClient.invalidateQueries({ queryKey: ["project_elements_list"] });
        return;
      }

      const linkedQuote = salesQuotes.find((q: any) => q.id === selectedQuoteId || q.quote_no === selectedQuoteId);
      const quoteTenderAmount = linkedQuote ? Number(linkedQuote.total_amount || linkedQuote.quote_amount || 0) : undefined;

      // 1. Insert into project_master
      const insertPayload: any = {
        project_code: code,
        project_name: name,
        factory_costcentre: newCostCentre || `CC-${code}`,
        site_costcentre: newSiteCostCentre || `SITE-${code}`,
        location: newLocation || null,
        status: newStatus || "In Progress",
        ...(quoteTenderAmount ? { tender_amount: quoteTenderAmount } : {}),
      };

      let { error: pmError } = await supabase.from("project_master").insert([insertPayload]);

      if (pmError && String(pmError.message || "").toLowerCase().includes("location")) {
        // Fallback if migration hasn't been executed yet in Supabase Cloud
        delete insertPayload.location;
        const retry = await supabase.from("project_master").insert([insertPayload]);
        pmError = retry.error;
      }

      if (pmError) throw pmError;

      // Update sales quote conversion if linked
      if (selectedQuoteId !== "NONE" && linkedQuote?.id) {
        try {
          await (supabase as any)
            .from("sales_quotes")
            .update({
              conversion_type: "Purchase Order",
              converted_ref_no: code,
              converted_on: new Date().toISOString(),
            })
            .eq("id", linkedQuote.id);
        } catch (qErr) {
          console.warn("Quote status update notice:", qErr);
        }
      }

      // 2. Elements are loaded manually by the user from the Configurator (no automatic pre-population)
      toast.success(`✓ Project ${code} (${name}) created successfully!`, {
        description: "Project master record initialized. You can load elements from the Configurator.",
        action: {
          label: "Open Configurator",
          onClick: () => navigate({ to: "/configurator" }),
        },
      });

      setIsNewProjectModalOpen(false);
      refetchProjects();
      refetchElements();
      queryClient.invalidateQueries({ queryKey: ["project_master"] });
      queryClient.invalidateQueries({ queryKey: ["project_master_for_sync"] });
      queryClient.invalidateQueries({ queryKey: ["project_elements_planning_counts"] });
      queryClient.invalidateQueries({ queryKey: ["project_elements_list"] });
    } catch (err: any) {
      toast.error("Error creating project: " + err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteProject = async (id: string, code: string) => {
    if (!confirm(`Are you sure you want to completely delete Project ${code} and all of its elements?`)) {
      return;
    }

    // Optimistically update query cache for instantaneous UI feedback
    queryClient.setQueryData(["project_master"], (old: any) => {
      if (!Array.isArray(old)) return [];
      return old.filter((p: any) => {
        const matchId = id && p.id === id;
        const matchCode = code && (p.project_code === code || matchProjectCode(p.project_code, code));
        return !matchId && !matchCode;
      });
    });

    try {
      await deleteProjectCascade({ id, code });

      toast.success(`Project ${code} and all associated elements deleted.`);
      refetchProjects();
      refetchElements();
      queryClient.invalidateQueries({ queryKey: ["project_master"] });
      queryClient.invalidateQueries({ queryKey: ["project_elements_planning_counts"] });
      queryClient.invalidateQueries({ queryKey: ["project_master_list_all"] });
      queryClient.invalidateQueries({ queryKey: ["erp-projects-for-configurator"] });
      queryClient.invalidateQueries({ queryKey: ["project_elements_list"] });
    } catch (err: any) {
      // Revert cache on actual server error
      refetchProjects();
      toast.error("Failed to delete project: " + err.message);
    }
  };

  const accessor = (p: any, key: string) => {
    if (key === "elements") {
      return String(getElementCount(p.project_code));
    }
    return String(p[key] || "");
  };

  const filteredProjects = useMemo(() => {
    const base = tableData.filter((p: any) => {
      const q = searchQuery.toLowerCase().trim();
      if (!q) return true;
      return (
        p.project_code?.toLowerCase().includes(q) ||
        p.project_name?.toLowerCase().includes(q) ||
        p.factory_costcentre?.toLowerCase().includes(q) ||
        p.site_costcentre?.toLowerCase().includes(q) ||
        p.location?.toLowerCase().includes(q)
      );
    });

    return applyColumnFilters(base, colState, accessor);
  }, [tableData, searchQuery, colState, elements]);

  const isLoading = isProjectsLoading || isElementsLoading;

  return (
    <div>
      <PageHeader
        title="Project Master"
        actions={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              className="gap-1.5 bg-primary text-xs font-semibold shadow-xs"
              onClick={openCreateModal}
            >
              <Plus className="h-4 w-4" />
              New Project
            </Button>
          </div>
        }
      />

      <div className="p-6 space-y-5">
        <div className="bg-card border border-border rounded-sm overflow-hidden shadow-xs">
          <div className="flex justify-between items-center p-4 border-b border-border bg-muted/20">
            <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
              <span>Showing</span>
              <span className="font-semibold text-foreground">{filteredProjects.length}</span>
              <span>projects</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[13px] text-muted-foreground">Search:</span>
              <Input
                placeholder="Search code or name..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-8 w-[220px] text-xs"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 border-b border-border">
                <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                  <th className="px-4 py-2.5 font-medium whitespace-nowrap">
                    <ColumnFilterHeader label="Project Code" columnKey="project_code" data={tableData} accessor={accessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="px-4 py-2.5 font-medium min-w-[200px]">
                    <ColumnFilterHeader label="Project Name" columnKey="project_name" data={tableData} accessor={accessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="px-4 py-2.5 font-medium whitespace-nowrap">
                    <ColumnFilterHeader label="Elements" columnKey="elements" data={tableData} accessor={accessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="px-4 py-2.5 font-medium whitespace-nowrap">
                    <ColumnFilterHeader label="Cost Centre" columnKey="factory_costcentre" data={tableData} accessor={accessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="px-4 py-2.5 font-medium whitespace-nowrap">
                    <ColumnFilterHeader label="Site Cost Centre" columnKey="site_costcentre" data={tableData} accessor={accessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="px-4 py-2.5 font-medium whitespace-nowrap">
                    <ColumnFilterHeader label="Location" columnKey="location" data={tableData} accessor={accessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="px-4 py-2.5 font-medium whitespace-nowrap">
                    <ColumnFilterHeader label="Status" columnKey="status" data={tableData} accessor={accessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="px-4 py-2.5 font-medium text-right w-[120px] whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-sm text-muted-foreground">
                      Loading projects...
                    </td>
                  </tr>
                ) : filteredProjects.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-sm text-muted-foreground">
                      No projects found in Project Master.
                    </td>
                  </tr>
                ) : (
                  filteredProjects.map((row: any, index: number) => {
                    const count = getElementCount(row.project_code);
                    return (
                      <tr
                        key={row.id || row.project_code + "-" + index}
                        className="border-b border-border/60 hover:bg-accent/5 transition-colors"
                      >
                        <td className="px-4 py-2.5 font-bold text-primary mono whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <Building2 className="h-3.5 w-3.5 opacity-70 shrink-0" />
                            <span>{row.project_code}</span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 font-medium">{row.project_name}</td>
                        <td className="px-4 py-2.5 font-mono whitespace-nowrap">
                          {count > 0 ? (
                            <button
                              type="button"
                              onClick={() => setInspectingProject(row)}
                              className="px-2.5 py-1 rounded-md text-xs bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold border border-emerald-500/30 hover:bg-emerald-500 hover:text-white transition-all shadow-2xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                              title="Click to view full element details for this project"
                            >
                              <Layers className="h-3.5 w-3.5 shrink-0" />
                              <span className="whitespace-nowrap font-semibold">{count} {count === 1 ? "element" : "elements"}</span>
                            </button>
                          ) : (
                            <span className="text-muted-foreground/60 text-xs font-mono whitespace-nowrap">0 elements</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-muted-foreground/80 text-xs font-mono whitespace-nowrap">
                          {row.factory_costcentre || "-"}
                        </td>
                        <td className="px-4 py-2.5 text-muted-foreground/80 text-xs font-mono whitespace-nowrap">
                          {row.site_costcentre || "-"}
                        </td>
                        <td className="px-4 py-2.5 text-xs font-mono whitespace-nowrap">
                          {row.location ? (
                            <span className="inline-flex items-center gap-1 text-primary font-semibold">
                              <MapPin className="h-3 w-3 text-primary/70 shrink-0" />
                              {row.location}
                            </span>
                          ) : (
                            <span className="text-muted-foreground/50">-</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <Select
                            value={row.status || "In Progress"}
                            onValueChange={(val) => handleQuickStatusChange(row, val)}
                          >
                            <SelectTrigger className="h-auto border-0 bg-transparent p-0 hover:opacity-80 focus:ring-0 shadow-none cursor-pointer">
                              <StatusBadge status={row.status || "In Progress"} className="cursor-pointer" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="In Progress">In Progress</SelectItem>
                              <SelectItem value="Active">Active</SelectItem>
                              <SelectItem value="Planned">Planned</SelectItem>
                              <SelectItem value="Completed">Completed</SelectItem>
                              <SelectItem value="On Hold">On Hold</SelectItem>
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-primary hover:text-primary hover:bg-primary/10"
                              title="Open Full Elements Workspace"
                              asChild
                            >
                              <Link
                                to="/project-elements"
                                search={{ projectId: row.id, projectCode: row.project_code }}
                              >
                                <LayoutGrid className="h-4 w-4" />
                              </Link>
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-muted-foreground hover:text-primary hover:bg-primary/10"
                              title="Edit Project Details & Status"
                              onClick={() => openEditModal(row)}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                              title="Delete Project & Elements"
                              onClick={() => handleDeleteProject(row.id, row.project_code)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* CREATE PROJECT MODAL WITH QUOTATION & STANDARD PRODUCTS PROVISION */}
      {/* ========================================================================= */}
      <Dialog open={isNewProjectModalOpen} onOpenChange={(open) => { setIsNewProjectModalOpen(open); if (!open) setEditingProject(null); }}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Building2 className="h-5 w-5 text-primary" />
              {editingProject ? "Edit Project Master" : "Create Project Master"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            {/* 1. Quotation Selector (Only on Create) */}
            {!editingProject && (
              <div className="space-y-1.5 bg-muted/30 p-3 rounded border border-border">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-primary" />
                    Link Approved Sales Quotation
                  </span>
                  {selectedQuoteId !== "NONE" && (
                    <span className="text-[10px] text-emerald-600 font-semibold flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3" /> Quote Linked
                    </span>
                  )}
                </label>
                <Select value={selectedQuoteId} onValueChange={handleQuoteChange}>
                  <SelectTrigger className="h-9 text-xs bg-background font-medium">
                    <SelectValue placeholder="Select an approved quotation or direct project entry" />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    <SelectItem value="NONE">-- Direct Project Entry (No Quote Link) --</SelectItem>
                    {salesQuotes.map((q: any) => (
                      <SelectItem key={q.id} value={q.id}>
                        <span className="font-mono font-bold text-primary mr-1.5">{q.quote_no || "QT-REF"}</span>
                        — {q.customer_name} ({q.product_name}) {q.total_amount > 0 ? `· ₹${q.total_amount.toLocaleString("en-IN")}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* 2. Requirement Type Toggle: Product vs Project (Only on Create) */}
            {!editingProject && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Requirement Type Provision *
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setRequirementType("PRODUCT")}
                    className={`p-3 rounded border text-left transition-all ${requirementType === "PRODUCT"
                        ? "bg-primary/10 border-primary shadow-xs ring-1 ring-primary/40"
                        : "bg-card border-border hover:bg-muted/40"
                      }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="font-semibold text-xs flex items-center gap-1.5 text-foreground">
                        <Package className="h-4 w-4 text-emerald-500" />
                        Standard Product
                      </div>
                      {requirementType === "PRODUCT" && <CheckCircle2 className="h-4 w-4 text-primary" />}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRequirementType("PROJECT")}
                    className={`p-3 rounded border text-left transition-all ${requirementType === "PROJECT"
                        ? "bg-primary/10 border-primary shadow-xs ring-1 ring-primary/40"
                        : "bg-card border-border hover:bg-muted/40"
                      }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="font-semibold text-xs flex items-center gap-1.5 text-foreground">
                        <Building2 className="h-4 w-4 text-blue-500" />
                        Custom Project
                      </div>
                      {requirementType === "PROJECT" && <CheckCircle2 className="h-4 w-4 text-primary" />}
                    </div>
                  </button>
                </div>
              </div>
            )}

            {/* 3. Predefined Product / Configurator Selector (Only shown if Requirement Type = PRODUCT and not editing) */}
            {!editingProject && requirementType === "PRODUCT" && (
              <div className="space-y-3 bg-emerald-500/10 border border-emerald-500/30 p-3.5 rounded-sm">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                      <Package className="h-3.5 w-3.5" />
                      Select Standard Product (From Configurator) *
                    </label>
                    <Link
                      to="/configurator"
                      className="text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 font-semibold"
                    >
                      <Sparkles className="h-3 w-3" /> Open Configurator
                    </Link>
                  </div>

                  {/* Category Filter Pills */}
                  <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                    {configuratorCategories.map((cat) => {
                      const count = cat === "ALL" ? standardProducts.length : standardProducts.filter((p) => p.category === cat).length;
                      const isSelected = selectedCategory === cat;
                      const label = cat === "ALL" ? "All Products" : cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => {
                            setSelectedCategory(cat);
                            const matching = cat === "ALL" ? standardProducts : standardProducts.filter((p) => p.category === cat);
                            if (matching.length > 0 && (!selectedProduct || (selectedProduct.category !== cat && cat !== "ALL"))) {
                              setSelectedProductId(matching[0].id);
                              const pfx = matching[0].code?.replace(/[^A-Za-z0-9]/g, "").slice(0, 6).toUpperCase() || "STD";
                              setElementPrefix(pfx);
                            }
                          }}
                          className={cn(
                            "px-2.5 py-0.5 rounded text-[11px] font-semibold transition-all border cursor-pointer",
                            isSelected
                              ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                              : "bg-background/80 text-muted-foreground border-border hover:bg-muted"
                          )}
                        >
                          {label} ({count})
                        </button>
                      );
                    })}
                  </div>

                  {filteredStandardProducts.length === 0 ? (
                    <div className="bg-background/80 border border-amber-500/30 p-3 rounded text-center space-y-1.5 my-1">
                      <p className="text-xs text-amber-700 dark:text-amber-400 font-medium">
                        No products available in this category.
                      </p>
                    </div>
                  ) : (
                    <Select
                      value={selectedProductId}
                      onValueChange={(val) => {
                        setSelectedProductId(val);
                        const prod = standardProducts.find((p) => p.id === val);
                        if (prod) {
                          const pfx = prod.code?.replace(/[^A-Za-z0-9]/g, "").slice(0, 6).toUpperCase() || "STD";
                          setElementPrefix(pfx);
                          if (!newProjectName) {
                            setNewProjectName(prod.name);
                          }
                        }
                      }}
                    >
                      <SelectTrigger className="h-9 text-xs bg-background font-semibold">
                        <SelectValue placeholder="Select Product from Configurator" />
                      </SelectTrigger>
                      <SelectContent className="max-h-72">
                        {filteredStandardProducts.map((p) => {
                          const elemCount = (p.element_payload || p.specs?.element_payload || []).length;
                          return (
                            <SelectItem key={p.id} value={p.id}>
                              <div className="flex items-center gap-2">
                                <span className="font-semibold">{p.name}</span>
                                <span className="text-muted-foreground text-[11px]">
                                  ({p.dimensions || p.specs?.dimensions || ""} · {p.volume || p.specs?.volume || 1.72} m³ · {p.concrete_grade || p.specs?.concreteGrade || "M40"})
                                </span>
                                {elemCount > 0 && (
                                  <span className="font-mono text-[10px] bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.2 rounded font-bold">
                                    {elemCount} {elemCount === 1 ? "element" : "elements"}
                                  </span>
                                )}
                              </div>
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                {/* Predefined Technical Specs Card */}
                {selectedProduct && (
                  <div className="bg-background/95 p-3 rounded border border-emerald-500/30 text-xs space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="font-semibold text-foreground text-xs">{selectedProduct.name}</span>
                        <div className="text-[11px] text-muted-foreground">{selectedProduct.category} · {selectedProduct.subCategory || "Configurator Model"}</div>
                      </div>
                      <span className="font-mono text-[11px] bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 rounded font-bold">
                        {selectedProduct.code}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-[11px]">
                      <div className="bg-muted/40 p-1.5 rounded">
                        <span className="text-muted-foreground block text-[10px] uppercase font-semibold">Total Volume</span>
                        <span className="font-mono font-bold text-foreground">
                          {selectedProduct.volume || selectedProduct.specs?.volume || 1.72} m³
                        </span>
                      </div>
                      <div className="bg-muted/40 p-1.5 rounded">
                        <span className="text-muted-foreground block text-[10px] uppercase font-semibold">Concrete Mix</span>
                        <span className="font-mono font-bold text-emerald-600">
                          {selectedProduct.concrete_grade || selectedProduct.specs?.concreteGrade || "M40"}
                        </span>
                      </div>
                      <div className="bg-muted/40 p-1.5 rounded">
                        <span className="text-muted-foreground block text-[10px] uppercase font-semibold">Est. Weight</span>
                        <span className="font-mono font-bold text-foreground">
                          {selectedProduct.weight || selectedProduct.specs?.weight || "4.13 Tons"}
                        </span>
                      </div>
                    </div>

                    {/* Contained Elements Breakdown */}
                    {(() => {
                      const containedElems = selectedProduct.element_payload || selectedProduct.specs?.element_payload || [];
                      if (containedElems.length === 0) return null;
                      return (
                        <div className="bg-muted/30 p-2 rounded border border-border/60 space-y-1">
                          <div className="flex items-center justify-between text-[10px] uppercase font-bold text-muted-foreground">
                            <span className="flex items-center gap-1">
                              <Cuboid className="h-3 w-3 text-primary" />
                              Contained Precast Elements ({containedElems.length}):
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pt-0.5">
                            {containedElems.map((el: any, i: number) => (
                              <span
                                key={i}
                                className="inline-flex items-center gap-1 font-mono text-[10px] bg-background border border-border px-1.5 py-0.5 rounded shadow-2xs"
                              >
                                <span className="font-bold text-primary">{el.name || el.type || `Unit ${i + 1}`}</span>
                                {el.dimensions ? (
                                  <span className="text-muted-foreground font-normal">({el.dimensions})</span>
                                ) : (
                                  <span className="text-muted-foreground font-normal">({el.sub_type || el.type || "Precast"})</span>
                                )}
                                {el.volume ? <span className="text-[9px] text-muted-foreground/80">{Number(el.volume).toFixed(2)}m³</span> : null}
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    })()}

                    <div className="pt-2 border-t border-border/60 flex items-center justify-between text-[11px] text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                        Elements are loaded manually from the Configurator.
                      </span>
                      <Link
                        to="/configurator"
                        className="text-primary hover:underline font-semibold flex items-center gap-1"
                      >
                        Go to Configurator &rarr;
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 4. Project Code (Unique & Auto Creation) */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Project Code *
                  </label>
                  {!editingProject && (
                    <button
                      type="button"
                      onClick={() => {
                        const auto = generateUniqueProjectCode(tableData);
                        setNewProjectCode(auto);
                        setNewCostCentre(`CC-${auto}`);
                        setNewSiteCostCentre(`SITE-${auto}`);
                        toast.info(`Generated unique Project Code: ${auto}`);
                      }}
                      className="text-[11px] text-primary hover:underline flex items-center gap-1 font-semibold"
                    >
                      <RefreshCw className="h-3 w-3" /> Auto Unique
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Input
                    readOnly
                    placeholder="Auto-generated"
                    value={newProjectCode}
                    className="font-mono text-sm font-bold bg-muted/40 text-foreground cursor-not-allowed border-border/80 select-none"
                  />
                  {newProjectCode && (
                    <div className="absolute right-2.5 top-2.5 text-xs">
                      {isCodeUnique ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      ) : (
                        <span className="text-[10px] font-bold text-destructive">Already Exists</span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Status
                </label>
                <Select value={newStatus} onValueChange={setNewStatus}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="In Progress">In Progress</SelectItem>
                    <SelectItem value="Active">Active</SelectItem>
                    <SelectItem value="Planned">Planned</SelectItem>
                    <SelectItem value="Completed">Completed</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* 5. Project Name */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Project Name *
              </label>
              <Input
                placeholder="e.g. Prestige Estates - 50 KL Water Tank"
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                className="text-xs font-semibold"
              />
            </div>

            {/* 6. Cost Centres (Dropdowns populated from Cost Centre Master) */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Factory Cost Centre
                  </label>
                  {isCustomFactory && (
                    <button
                      type="button"
                      onClick={() => setIsCustomFactory(false)}
                      className="text-[10px] text-primary hover:underline font-medium"
                    >
                      Select from list
                    </button>
                  )}
                </div>
                {isCustomFactory ? (
                  <div className="flex gap-1.5">
                    <Input
                      placeholder="Enter factory cost centre..."
                      value={newCostCentre}
                      onChange={(e) => setNewCostCentre(e.target.value)}
                      className="h-9 text-xs font-mono"
                      autoFocus
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-9 w-9 shrink-0"
                      onClick={() => setIsCustomFactory(false)}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ) : (
                  <Select
                    value={newCostCentre || undefined}
                    onValueChange={(val) => {
                      if (val === "CUSTOM") {
                        setIsCustomFactory(true);
                        setNewCostCentre("");
                      } else {
                        setNewCostCentre(val);
                      }
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs font-mono bg-background">
                      <SelectValue placeholder="Select Factory Cost Centre" />
                    </SelectTrigger>
                    <SelectContent className="max-h-64">
                      <SelectItem value="CUSTOM" className="font-semibold text-primary">
                        + Enter Custom Cost Centre
                      </SelectItem>
                      {factoryCostCentres.map((cc) => (
                        <SelectItem key={cc} value={cc}>
                          {cc}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Site Cost Centre
                  </label>
                  {isCustomSite && (
                    <button
                      type="button"
                      onClick={() => setIsCustomSite(false)}
                      className="text-[10px] text-primary hover:underline font-medium"
                    >
                      Select from list
                    </button>
                  )}
                </div>
                {isCustomSite ? (
                  <div className="flex gap-1.5">
                    <Input
                      placeholder="Enter site cost centre..."
                      value={newSiteCostCentre}
                      onChange={(e) => setNewSiteCostCentre(e.target.value)}
                      className="h-9 text-xs font-mono"
                      autoFocus
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-9 w-9 shrink-0"
                      onClick={() => setIsCustomSite(false)}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ) : (
                  <Select
                    value={newSiteCostCentre || undefined}
                    onValueChange={(val) => {
                      if (val === "CUSTOM") {
                        setIsCustomSite(true);
                        setNewSiteCostCentre("");
                      } else {
                        setNewSiteCostCentre(val);
                      }
                    }}
                  >
                    <SelectTrigger className="h-9 text-xs font-mono bg-background">
                      <SelectValue placeholder="Select Site Cost Centre" />
                    </SelectTrigger>
                    <SelectContent className="max-h-64">
                      <SelectItem value="CUSTOM" className="font-semibold text-primary">
                        + Enter Custom Site Cost Centre
                      </SelectItem>
                      {siteCostCentres.map((cc) => (
                        <SelectItem key={cc} value={cc}>
                          {cc}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            </div>

            {/* 7. Yard / Plant Storage Location (from public.locations) */}
            <div className="space-y-1.5 pt-2 border-t border-border/60">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-primary" />
                Plant / Yard Storage Location
              </label>
              <Select
                value={newLocation || "NONE"}
                onValueChange={(val) => setNewLocation(val === "NONE" ? "" : val)}
              >
                <SelectTrigger className="h-9 text-xs font-medium bg-background">
                  <SelectValue placeholder="Select yard / plant location for inventory casting deduction" />
                </SelectTrigger>
                <SelectContent className="max-h-60">
                  <SelectItem value="NONE" className="text-muted-foreground">
                    -- Not Assigned (Defaults to Main Yard) --
                  </SelectItem>
                  {locationOptions.map((loc) => (
                    <SelectItem key={loc} value={loc}>
                      <span className="font-medium text-foreground">{loc}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                Raw material consumption for elements cast under this project will automatically deduct from this location in Inventory.
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setIsNewProjectModalOpen(false);
                setEditingProject(null);
              }}
              disabled={isSaving}
              size="sm"
            >
              Cancel
            </Button>
            <Button
              onClick={handleCreateProject}
              disabled={isSaving || !newProjectCode || !isCodeUnique}
              className="bg-primary text-xs font-semibold"
              size="sm"
            >
              {isSaving
                ? "Saving..."
                : editingProject
                  ? "Update Project"
                  : "Create Project Master"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* QUICK VIEW ELEMENTS DETAILS DIALOG */}
      {/* ========================================================================= */}
      <Dialog open={!!inspectingProject} onOpenChange={(open) => !open && setInspectingProject(null)}>
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center justify-between gap-2 pr-4">
              <DialogTitle className="flex items-center gap-2 text-base">
                <Layers className="h-5 w-5 text-primary" />
                <span>Project Elements — {inspectingProject?.project_code} ({inspectingProject?.project_name})</span>
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs">
              Complete element inventory and manufacturing details associated with this project.
            </DialogDescription>
          </DialogHeader>

          {inspectingProject && (
            <ProjectElementsQuickView
              project={inspectingProject}
              elements={getElementsForProject(inspectingProject)}
              onClose={() => setInspectingProject(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ProjectElementsQuickView({
  project,
  elements,
  onClose,
}: {
  project: any;
  elements: any[];
  onClose: () => void;
}) {
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [selectedFloor, setSelectedFloor] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const getResolvedVolume = (el: any): number => {
    const md = typeof el.mould_data === "string" ? JSON.parse(el.mould_data) : (el.mould_data || {});
    const vol = Number(
      el.concrete_volume ??
      el.volume ??
      el.volume_m3 ??
      md?.info?.volume ??
      md?.dims?.vol ??
      md?.volume ??
      md?.paramValues?.volume ??
      md?.matValues?.concrete_volume
    );
    if (!isNaN(vol) && vol > 0) return vol;

    const l = Number(el.length || md?.info?.length || md?.dims?.l || 0);
    const w = Number(el.width || md?.info?.width || md?.dims?.w || 200);
    const h = Number(el.height || md?.info?.height || md?.dims?.h || 0);
    if (l > 0 && h > 0) return Math.round(((l * w * h) / 1e9) * 100) / 100;

    return 1.72;
  };

  const getResolvedWeight = (el: any, vol: number): number => {
    const md = typeof el.mould_data === "string" ? JSON.parse(el.mould_data) : (el.mould_data || {});
    const wt = Number(el.weight ?? el.weight_ton ?? md?.info?.weight ?? md?.dims?.weight);
    if (!isNaN(wt) && wt > 0) return wt;
    return Math.round(vol * 2.4 * 100) / 100;
  };

  const getCanonicalCategory = (el: any): string => {
    const raw = String(el.mark || el.element_name || el.type || "").toUpperCase().trim();
    if (raw.includes("PW") || raw.includes("WALL")) {
      return "Precast Wall";
    }
    if (raw.includes("CW") || raw.includes("CLADDING")) {
      return "Cladding Wall";
    }
    if (raw.includes("SS") || raw.includes("SLAB")) {
      return "Solid Slab";
    }
    if (raw.includes("HCS") || raw.includes("HOLLOW")) {
      return "Hollow Core Slab";
    }
    if (raw.includes("PB") || raw.includes("BEAM")) {
      return "Precast Beam";
    }
    if (raw.includes("PC") || raw.includes("COL")) {
      return "Precast Column";
    }
    if (raw.includes("ST") || raw.includes("STAIR")) {
      return "Staircase";
    }
    return el.sub_type || "Precast Element";
  };

  const getElementFloor = (el: any): string => {
    const raw = String(el.floor || "").trim();
    if (raw && raw !== "Unassigned" && raw !== "All") return raw;

    const mark = String(el.mark || el.element_name || el.type || "").toUpperCase().trim();
    if (mark.includes("-")) {
      const parts = mark.split("-");
      for (const part of parts) {
        const p = part.trim();
        if (/^\d+F$/i.test(p) || /^(GF|0F|B\d+|ROOF|TERRACE|BASEMENT)$/i.test(p)) {
          return p;
        }
      }
    }
    return "GF";
  };

  // Enriched elements with resolved vol, weight, category, and floor
  const enrichedElems = useMemo(() => {
    return elements.map((e: any) => {
      const vol = getResolvedVolume(e);
      const wt = getResolvedWeight(e, vol);
      const category = getCanonicalCategory(e);
      const floor = getElementFloor(e);
      return {
        ...e,
        _vol: vol,
        _wt: wt,
        _category: category,
        _floor: floor,
      };
    });
  }, [elements]);

  const totalVol = useMemo(() => {
    return enrichedElems.reduce((s: number, e: any) => s + e._vol, 0);
  }, [enrichedElems]);

  const totalWt = useMemo(() => {
    return enrichedElems.reduce((s: number, e: any) => s + e._wt, 0);
  }, [enrichedElems]);

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = {};
    enrichedElems.forEach((e: any) => {
      map[e._category] = (map[e._category] || 0) + 1;
    });
    return map;
  }, [enrichedElems]);

  const floorCounts = useMemo(() => {
    const map: Record<string, number> = {};
    enrichedElems.forEach((e: any) => {
      map[e._floor] = (map[e._floor] || 0) + 1;
    });
    return map;
  }, [enrichedElems]);

  const uniqueFloors = useMemo(() => {
    return Object.keys(floorCounts).sort((a, b) => {
      const getWeight = (f: string) => {
        const match = f.match(/^(\d+)F/);
        if (match) return parseInt(match[1], 10);
        if (f === "GF" || f === "0F") return 0;
        if (f.startsWith("B")) return -1;
        return 99;
      };
      return getWeight(a) - getWeight(b);
    });
  }, [floorCounts]);

  const filteredElems = useMemo(() => {
    return enrichedElems.filter((e: any) => {
      if (selectedCategory !== "All" && e._category !== selectedCategory) return false;
      if (selectedFloor !== "All" && e._floor !== selectedFloor) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const mark = (e.mark || e.element_name || "").toLowerCase();
        if (!mark.includes(q)) return false;
      }
      return true;
    });
  }, [enrichedElems, selectedCategory, selectedFloor, searchQuery]);

  return (
    <div className="space-y-4 py-2">
      {/* Summary KPI Cards with Resolved Vol & Weight */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-lg bg-muted/40 border border-border">
        <div>
          <div className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">Total Elements</div>
          <div className="text-lg font-bold font-mono text-primary">{elements.length}</div>
        </div>
        <div>
          <div className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">Total Volume</div>
          <div className="text-lg font-bold font-mono text-foreground">{totalVol.toFixed(2)} m³</div>
        </div>
        <div>
          <div className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">Total Weight</div>
          <div className="text-lg font-bold font-mono text-foreground">{totalWt.toFixed(2)} Tons</div>
        </div>
        <div>
          <div className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">Element Types</div>
          <div className="text-lg font-bold font-mono text-foreground">{Object.keys(categoryCounts).length}</div>
        </div>
      </div>

      {/* Dropdown Filters: Type + Floor + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-muted/20 px-3 py-2 rounded-lg border border-border">
        <div className="flex items-center gap-3 flex-wrap">
          {/* Type Dropdown Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Type:</span>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="h-7 px-2 text-xs rounded border border-border bg-card text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="All">All Types ({elements.length})</option>
              {Object.entries(categoryCounts).map(([cat, count]) => (
                <option key={cat} value={cat}>
                  {cat} ({count})
                </option>
              ))}
            </select>
          </div>

          {/* Floor Dropdown Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Floor:</span>
            <select
              value={selectedFloor}
              onChange={(e) => setSelectedFloor(e.target.value)}
              className="h-7 px-2 text-xs rounded border border-border bg-card text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="All">All Floors ({elements.length})</option>
              {uniqueFloors.map((f) => (
                <option key={f} value={f}>
                  {f} ({floorCounts[f] || 0})
                </option>
              ))}
            </select>
          </div>

          {(selectedCategory !== "All" || selectedFloor !== "All" || searchQuery.trim()) && (
            <button
              type="button"
              onClick={() => {
                setSelectedCategory("All");
                setSelectedFloor("All");
                setSearchQuery("");
              }}
              className="text-[11px] text-muted-foreground hover:text-foreground underline decoration-dotted"
            >
              Reset
            </button>
          )}
        </div>

        {/* Search */}
        <div className="flex items-center gap-2">
          <input
            type="text"
            placeholder="Search mark..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-7 w-32 sm:w-44 px-2 text-xs rounded border border-border bg-card text-foreground placeholder:text-muted-foreground/60 font-mono focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>
      </div>

      {/* Elements Table (Dimensions column removed, Vol & Weight displayed) */}
      <div className="border border-border rounded-md overflow-hidden bg-card">
        <div className="max-h-[350px] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/60 sticky top-0 border-b border-border z-10">
              <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                <th className="px-3 py-2">Mark / ID</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Floor</th>
                <th className="px-3 py-2">Grade</th>
                <th className="px-3 py-2 text-right">Vol (m³)</th>
                <th className="px-3 py-2 text-right">Weight (T)</th>
                <th className="px-3 py-2 text-center">Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredElems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                    No matching elements found.
                  </td>
                </tr>
              ) : (
                filteredElems.map((el: any, idx: number) => {
                  return (
                    <tr
                      key={el.id || idx}
                      className="border-b border-border/50 hover:bg-accent/5 transition-colors"
                    >
                      <td className="px-3 py-2 font-mono font-bold text-primary">{el.mark || el.element_name || el.type || `EL-${idx + 1}`}</td>
                      <td className="px-3 py-2 font-medium">{el._category}</td>
                      <td className="px-3 py-2 font-mono text-muted-foreground">{el._floor}</td>
                      <td className="px-3 py-2 font-mono font-semibold">{el.grade || "M40"}</td>
                      <td className="px-3 py-2 text-right font-mono tabular">{el._vol.toFixed(2)}</td>
                      <td className="px-3 py-2 text-right font-mono tabular">{el._wt.toFixed(2)}</td>
                      <td className="px-3 py-2 text-center">
                        <StatusBadge status={el.status || "Planned"} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <DialogFooter className="pt-2 flex items-center justify-between sm:justify-between w-full">
        <Button
          variant="outline"
          size="sm"
          onClick={onClose}
        >
          Close
        </Button>
        <Button
          size="sm"
          className="gap-1.5 bg-primary font-semibold"
          asChild
        >
          <Link
            to="/project-elements"
            search={{ projectId: project?.id, projectCode: project?.project_code }}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>Open Full Elements Workspace</span>
          </Link>
        </Button>
      </DialogFooter>
    </div>
  );
}
