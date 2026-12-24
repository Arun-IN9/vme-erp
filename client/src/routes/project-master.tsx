import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError } from "@/lib/db-errors";
import { toast } from "sonner";
import { deleteProjectCascade } from "@/lib/project-deletion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState, useMemo, useEffect } from "react";
import { X, Pencil, Trash2, Plus, Download, FileText, Layers, LayoutGrid, Building2, Package, Boxes, ClipboardList, ArrowRight, CheckCircle2, Factory, Info, MapPin, Check } from "lucide-react";
import type { TablesInsert, TablesUpdate } from "@/integrations/supabase/types";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { MasterExcelActions } from "@/components/MasterExcelActions";
import { exportRowsToExcel, parseExcelToRows, pickField } from "@/lib/excel";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { syncTankSalesOrdersToTanksDivision } from "@/lib/tanks-management";

export const Route = createFileRoute("/project-master")({
    head: () => ({ meta: [{ title: "Project Master · Precast ERP" }] }),
    component: ProjectMasterPage,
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

export const STANDARD_PRODUCT_DIVISIONS = [
    {
        id: "proj-standard-tanks",
        project_code: "PR-TANKS",
        project_name: "Precast Tanks Division",
        factory_costcentre: "Tanks-Factory",
        site_costcentre: "Tanks-Site",
        status: "Active",
        category: "Standard Product",
        description: "Water tanks, septic tanks, and holding tanks (high volume customer orders)",
    },
    {
        id: "proj-standard-drain",
        project_code: "PR-DRAIN",
        project_name: "Precast Drains Division",
        factory_costcentre: "Drain-Factory",
        site_costcentre: "Drain-Site",
        status: "Active",
        category: "Standard Product",
        description: "Stormwater drains, U-drains, and box culverts",
    },
    {
        id: "proj-standard-cw",
        project_code: "PR-CW",
        project_name: "Precast Compound Wall Division",
        factory_costcentre: "Compound Wall-Factory",
        site_costcentre: "Compound Wall-Site",
        status: "Active",
        category: "Standard Product",
        description: "Boundary walls, precast posts, and slab fencing",
    },
    {
        id: "proj-standard-manhole",
        project_code: "PR-MANHOLE",
        project_name: "Precast Manhole & Chambers Division",
        factory_costcentre: "Manhole Chamber - Factory",
        site_costcentre: "Supply Only",
        status: "Active",
        category: "Standard Product",
        description: "Inspection chambers, gully traps, and junction boxes",
    },
    {
        id: "proj-standard-hcs",
        project_code: "PR-HCS",
        project_name: "Precast HCS Division",
        factory_costcentre: "HCS-Factory",
        site_costcentre: "Supply Only",
        status: "Active",
        category: "Standard Product",
        description: "Hollow-core slab extrusions and standard floor panels",
    },
];

export function isStandardProductProject(project: any): boolean {
    if (!project) return false;
    if (project.category === "Standard Product" || project.isStandardProduct) return true;
    const code = (project.project_code || "").trim().toUpperCase();
    const name = (project.project_name || "").trim().toLowerCase();
    const factory = (project.factory_costcentre || "").trim().toLowerCase();

    if (code === "PR-TANKS" || code === "PR-DRAIN" || code === "PR-CW" || code === "PR-MANHOLE" || code === "PR-HCS" || code === "PR-TILES" || code === "PR-TOILET") {
        return true;
    }
    if (factory.includes("tank") || factory.includes("drain") || factory.includes("compound wall") || factory.includes("manhole") || factory.includes("hcs-factory")) {
        return true;
    }
    if (name.includes("tank") || name.includes("drain") || name.includes("compound wall") || name.includes("manhole") || name.includes("standard product")) {
        return true;
    }
    return false;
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

const PROJECT_EXPORT_COLUMNS = [
    { header: "Project Code", key: "project_code" as const },
    { header: "Project Name", key: "project_name" as const },
    { header: "Factory Costcentre", key: "factory_costcentre" as const },
    { header: "Site Costcentre", key: "site_costcentre" as const },
    { header: "Location", key: "location" as const },
    { header: "Status", key: "status" as const },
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


function ProjectMasterPage() {
    const queryClient = useQueryClient();
    const [isCustomFactory, setIsCustomFactory] = useState(false);
    const [isCustomSite, setIsCustomSite] = useState(false);
    const [isCustomLocation, setIsCustomLocation] = useState(false);

    const [projectCode, setProjectCode] = useState("");
    const [projectName, setProjectName] = useState("");
    const [factoryVal, setFactoryVal] = useState("");
    const [siteVal, setSiteVal] = useState("");
    const [locationVal, setLocationVal] = useState("");
    const [status, setStatus] = useState("");
    const [projectCategory, setProjectCategory] = useState<"Major EPC" | "Standard Product">("Major EPC");
    const [editingId, setEditingId] = useState<string | null>(null);
    const [isOpen, setIsOpen] = useState(false);
    const [statusFilter, setStatusFilter] = useState<string>("all");
    const [categoryFilter, setCategoryFilter] = useState<"all" | "major" | "standard">("all");
    const [searchQuery, setSearchQuery] = useState("");
    const [inspectingProject, setInspectingProject] = useState<any | null>(null);
    const [selectedElementType, setSelectedElementType] = useState<string>("All");

    // Removed automatic page-load syncTankSalesOrdersToTanksDivision() so deleted elements are not recreated.

    // Fetch all elements from Supabase project_elements + LocalStorage cache
    const { data: allElements = [], isLoading: isElementsLoading } = useQuery({
        queryKey: ["project_elements_all_master"],
        queryFn: async () => {
            const list: any[] = [];
            // 1. Fetch non-layout elements from Supabase (lightweight projection, fast single query)
            try {
                const { data, error } = await (supabase as any)
                    .from("project_elements")
                    .select("id, project_code, mark, project_name, mould_data, created_at")
                    .neq("mark", "__LAYOUT_3D__")
                    .order("created_at", { ascending: false })
                    .limit(1000);
                if (error) reportLoadError("project elements", error);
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
                console.warn("Supabase project_elements query notice:", err);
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
            } catch {}

            return list;
        },
        staleTime: 5 * 60 * 1000,
        gcTime: 15 * 60 * 1000,
    });

    // Fetch all work orders to associate with projects
    const { data: allWorkOrders = [] } = useQuery({
        queryKey: ["all_work_orders_project_master"],
        queryFn: async () => {
            const list: any[] = [];
            try {
                const { data, error } = await (supabase as any)
                    .from("work_orders")
                    .select("id, wo_number, wo_type, project_id, status, total_estimated_value, created_at, client:contractor_id(company_name)")
                    .order("created_at", { ascending: false });
                if (!error && data && Array.isArray(data)) {
                    list.push(...data);
                }
            } catch (err) {
                console.warn("Supabase work_orders query notice:", err);
            }

            try {
                if (typeof window !== "undefined") {
                    localStorage.removeItem("vme_labour_work_orders_cache_v1");
                }
            } catch {}

            return list;
        },
        staleTime: 5 * 60 * 1000,
        gcTime: 15 * 60 * 1000,
    });

    const { data: tableData = [], isLoading: isProjectsLoading } = useQuery({
        queryKey: ["project_master"],
        queryFn: async () => {
            const list: any[] = [];
            try {
                const { data, error } = await supabase.from("project_master").select("*").order("created_at", { ascending: false });
                if (!error && data && Array.isArray(data)) {
                    data.forEach((p: any) => {
                        if (p.project_code && !list.some(x => matchProjectCode(x.project_code, p.project_code))) {
                            list.push(p);
                        }
                    });
                }
            } catch (err) {
                console.warn("project_master query notice:", err);
            }

            // Ensure standard product umbrella projects are always available
            STANDARD_PRODUCT_DIVISIONS.forEach((spd) => {
                const exists = list.some(x => matchProjectCode(x.project_code, spd.project_code) || x.project_code === spd.project_code);
                if (!exists) {
                    list.push({ ...spd });
                }
            });

            return list.filter((p: any) => {
                const code = (p.project_code || "").toUpperCase();
                const name = (p.project_name || "").toLowerCase();
                return code !== "PR-2601" && !name.includes("pr-2601");
            });
        }
    });

    const isLoading = isProjectsLoading || isElementsLoading;

    // Helper to get all elements for a specific project
    const getElementsForProject = (project: any): any[] => {
        if (!project) return [];
        const pCode = (project.project_code || project.id || "").trim();
        const pName = (project.project_name || "").trim().toLowerCase();

        // 1. Direct real elements match
        const direct = allElements.filter((e: any) => {
            if (e.mark === "__LAYOUT_3D__") return false;
            const eCode = (e.project_code || "").trim();
            const eName = (e.project_name || e.name || "").trim().toLowerCase();
            return matchProjectCode(pCode, eCode) || (pName && eName && (pName === eName || pName.includes(eName) || eName.includes(pName)));
        });

        if (direct.length > 0) return direct;

        // 2. Fallback: Check if 3D layout record contains contained elements/panels in mould_data
        const layoutRows = allElements.filter((e: any) => {
            const eCode = (e.project_code || "").trim();
            return matchProjectCode(pCode, eCode);
        });

        for (const lr of layoutRows) {
            const md = lr.mould_data;
            if (md && Array.isArray(md.elements) && md.elements.length > 0) {
                return md.elements.map((el: any) => ({
                    ...el,
                    id: el.id || `${lr.id}-${el.mark}`,
                    project_code: el.project_code || project.project_code || lr.project_code,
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
                    project_code: project.project_code || lr.project_code,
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

    // Helper to get all Work Orders for a specific project
    const getWorkOrdersForProject = (project: any): any[] => {
        if (!project) return [];
        const pCode = (project.project_code || project.id || "").trim().toUpperCase();
        const pId = project.id;

        // 1. Direct match from work_orders table
        const matchingWOs = allWorkOrders.filter((wo: any) => {
            if (wo.project_id && (wo.project_id === pId || matchProjectCode(wo.project_id, pCode))) return true;
            if (wo.project_code && matchProjectCode(wo.project_code, pCode)) return true;
            return false;
        });

        // 2. Extract unique work orders from elements under this project
        const projElements = getElementsForProject(project);
        const elementsByWO: Record<string, any[]> = {};
        projElements.forEach((el: any) => {
            const woNum = (el.wo || "").trim();
            if (woNum) {
                if (!elementsByWO[woNum]) elementsByWO[woNum] = [];
                elementsByWO[woNum].push(el);
            }
        });

        const combinedWOs: any[] = [...matchingWOs];
        Object.entries(elementsByWO).forEach(([woNum, els]) => {
            const existing = combinedWOs.find((w: any) => (w.wo_number || "").toUpperCase() === woNum.toUpperCase());
            if (existing) {
                existing.elementCount = els.length;
                existing.elements = els;
            } else {
                combinedWOs.push({
                    id: `wo-${pCode}-${woNum}`,
                    wo_number: woNum,
                    wo_type: "Sales / Production Order",
                    project_id: pId,
                    status: els.every(e => e.status === "Erected") ? "Completed" : els.some(e => e.status === "In Production" || e.status === "Casted") ? "In Production" : "Active",
                    total_estimated_value: null,
                    elementCount: els.length,
                    elements: els,
                    created_at: els[0]?.created_at || null,
                });
            }
        });

        return combinedWOs;
    };

    const standardProjectsCount = useMemo(() => {
        return tableData.filter(p => isStandardProductProject(p)).length;
    }, [tableData]);

    const majorProjectsCount = useMemo(() => {
        return tableData.filter(p => !isStandardProductProject(p)).length;
    }, [tableData]);

    const filteredTableData = useMemo(() => {
        return tableData.filter((r: any) => {
            // Category filter
            if (categoryFilter === "major" && isStandardProductProject(r)) return false;
            if (categoryFilter === "standard" && !isStandardProductProject(r)) return false;
            // Status filter
            if (statusFilter !== "all" && r.status !== statusFilter) return false;
            // Search query
            if (searchQuery.trim()) {
                const q = searchQuery.toLowerCase().trim();
                const codeMatch = (r.project_code || "").toLowerCase().includes(q);
                const nameMatch = (r.project_name || "").toLowerCase().includes(q);
                const factoryMatch = (r.factory_costcentre || "").toLowerCase().includes(q);
                const locationMatch = (r.location || "").toLowerCase().includes(q);
                if (!codeMatch && !nameMatch && !factoryMatch && !locationMatch) return false;
            }
            return true;
        });
    }, [tableData, categoryFilter, statusFilter, searchQuery]);

    const { data: dbCostCentres = [] } = useQuery({
        queryKey: ["all_active_cost_centres"],
        queryFn: async () => {
            const { data, error } = await supabase.from("cost_centre_master").select("*").eq("status", "Active");
            if (error) throw error;
            return data || [];
        }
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

    // Fetch plant / storage locations from locations table
    const { data: dbLocations = [] } = useQuery({
        queryKey: ["locations_master_all"],
        queryFn: async () => {
            try {
                const { data, error } = await (supabase as any)
                    .from("locations")
                    .select("id, location_code, location_name, status")
                    .order("location_name", { ascending: true });
                return error ? [] : (data || []);
            } catch {
                return [];
            }
        }
    });

    const locationOptions = useMemo(() => {
        const names = dbLocations.map((l: any) => String(l.location_name || "").trim()).filter(Boolean);
        return Array.from(new Set([...names, "Main Yard", "Factory Floor", "Batching Plant Yard"]));
    }, [dbLocations]);

    const invalidateAllProjectQueries = () => {
        queryClient.invalidateQueries({ queryKey: ["project_master"] });
        queryClient.invalidateQueries({ queryKey: ["project_master_list_all"] });
        queryClient.invalidateQueries({ queryKey: ["project_master_list"] });
        queryClient.invalidateQueries({ queryKey: ["erp-projects-for-configurator"] });
        if (typeof window !== "undefined") {
            window.dispatchEvent(new Event("storage"));
            window.dispatchEvent(new CustomEvent("precast:project_master_updated"));
        }
    };

    const updateLocationMutation = useMutation({
        mutationFn: async ({ id, project_code, location }: { id: string; project_code: string; location: string | null }) => {
            try {
                await (supabase as any).from("project_master").update({ location }).eq("id", id);
            } catch (sbErr) {
                console.warn("Supabase location update notice:", sbErr);
            }
        },
        onSuccess: () => {
            invalidateAllProjectQueries();
            toast.success("Location updated successfully");
        },
        onError: (err: any) => {
            toast.error("Failed to update location: " + err.message);
        }
    });

    const createMutation = useMutation({
        mutationFn: async (newRow: TablesInsert<"project_master">) => {
            let createdData = null;
            try {
                const { data, error } = await supabase.from("project_master").insert(newRow).select();
                if (!error && data) createdData = data;
            } catch (sbErr) {
                console.warn("Supabase insert notice:", sbErr);
            }
            return createdData;
        },
        onSuccess: () => {
            invalidateAllProjectQueries();
            toast.success("Project added successfully");
            resetForm();
            setIsOpen(false);
        },
        onError: (error: Error) => {
            toast.error("Failed to add project: " + error.message);
        }
    });

    const updateMutation = useMutation({
        mutationFn: async (updatedRow: TablesUpdate<"project_master">) => {
            try {
                await supabase.from("project_master").update(updatedRow).eq("id", editingId as string).select();
            } catch (sbErr) {
                console.warn("Supabase update notice:", sbErr);
            }
            return updatedRow;
        },
        onSuccess: () => {
            invalidateAllProjectQueries();
            toast.success("Project updated successfully");
            resetForm();
            setIsOpen(false);
        },
        onError: (error: Error) => {
            toast.error("Failed to update project: " + error.message);
        }
    });

    const deleteMutation = useMutation({
        mutationFn: async (param: string | { id: string; code?: string }) => {
            const id = typeof param === "string" ? param : param.id;
            const code = typeof param === "string" ? undefined : param.code;
            await deleteProjectCascade({ id, code });
        },
        onMutate: async (param) => {
            const id = typeof param === "string" ? param : param.id;
            const code = typeof param === "string" ? undefined : param.code;
            await queryClient.cancelQueries({ queryKey: ["project_master"] });
            const previousProjects = queryClient.getQueryData(["project_master"]);
            queryClient.setQueryData(["project_master"], (old: any) => {
                if (!Array.isArray(old)) return [];
                return old.filter((p: any) => {
                    const matchId = id && p.id === id;
                    const matchCode = code && (p.project_code === code || matchProjectCode(p.project_code, code));
                    return !matchId && !matchCode;
                });
            });
            return { previousProjects };
        },
        onError: (error: Error, _param, context) => {
            if (context?.previousProjects) {
                queryClient.setQueryData(["project_master"], context.previousProjects);
            }
            toast.error("Failed to delete project: " + error.message);
        },
        onSuccess: () => {
            invalidateAllProjectQueries();
            toast.success("Project deleted successfully");
        },
    });

    const importMutation = useMutation({
        mutationFn: async (file: File) => {
            const rows = await parseExcelToRows(file);
            let created = 0;
            let updated = 0;
            let skipped = 0;

            for (const row of rows) {
                const project_code = pickField(row, "Project Code", "project_code");
                const project_name = pickField(row, "Project Name", "project_name");
                if (!project_code || !project_name) {
                    skipped++;
                    continue;
                }

                const payload: TablesInsert<"project_master"> = {
                    project_code,
                    project_name,
                    factory_costcentre: pickField(row, "Factory Costcentre", "Factory", "factory_costcentre") || null,
                    site_costcentre: pickField(row, "Site Costcentre", "Site", "site_costcentre") || null,
                    status: pickField(row, "Status", "status") || null,
                };

                try {
                    const { error } = await supabase.from("project_master").upsert(payload, { onConflict: "project_code" });
                    if (!error) created++;
                    else skipped++;
                } catch {
                    skipped++;
                }
            }

            return { created, updated, skipped };
        },
        onSuccess: ({ created, updated, skipped }) => {
            invalidateAllProjectQueries();
            toast.success(`Import complete: ${created} added, ${updated} updated${skipped ? `, ${skipped} skipped` : ""}`);
        },
        onError: (error: Error) => {
            toast.error("Import failed: " + error.message);
        },
    });

    const handleExport = () => {
        const rows = filteredTableData;
        exportRowsToExcel(rows, PROJECT_EXPORT_COLUMNS, "project-master.xlsx");
        toast.success(`Exported ${rows.length} project(s) to Excel`);
    };

    const handleImport = (file: File) => {
        importMutation.mutate(file);
    };

    const handleEdit = (row: any) => {
        setEditingId(row.id);
        setProjectCode(row.project_code || "");
        setProjectName(row.project_name || "");
        setProjectCategory(isStandardProductProject(row) ? "Standard Product" : "Major EPC");

        if (row.factory_costcentre && !FACTORY_OPTIONS.includes(row.factory_costcentre)) {
            setIsCustomFactory(true);
        } else {
            setIsCustomFactory(false);
        }
        setFactoryVal(row.factory_costcentre || "");

        if (row.site_costcentre && !SITE_OPTIONS.includes(row.site_costcentre)) {
            setIsCustomSite(true);
        } else {
            setIsCustomSite(false);
        }
        setSiteVal(row.site_costcentre || "");

        if (row.location && !locationOptions.includes(row.location)) {
            setIsCustomLocation(true);
        } else {
            setIsCustomLocation(false);
        }
        setLocationVal(row.location || "");

        setStatus(row.status || "");
        setIsOpen(true);
    };

    const handleDelete = (id: string, code?: string) => {
        if (confirm("Are you sure you want to delete this project?")) {
            deleteMutation.mutate({ id, code });
        }
    };

    const resetForm = () => {
        setEditingId(null);
        setProjectCode("");
        setProjectName("");
        setFactoryVal("");
        setSiteVal("");
        setLocationVal("");
        setStatus("");
        setProjectCategory("Major EPC");
        setIsCustomFactory(false);
        setIsCustomSite(false);
        setIsCustomLocation(false);
    };

    const { data: linkedCostCentres = [] } = useQuery({
        queryKey: ["project_cost_centres", editingId],
        queryFn: async () => {
            if (!editingId) return [];
            const { data, error } = await (supabase as any).from("cost_centre_master").select("*").eq("project_id", editingId).order("cost_centre");
            if (error) throw error;
            return (data as any[]) || [];
        },
        enabled: !!editingId
    });

    const handleSave = () => {
        if (!projectCode || !projectName) {
            toast.error("Project Code and Name are required");
            return;
        }
        const payload: any = {
            project_code: projectCode,
            project_name: projectName,
            factory_costcentre: factoryVal,
            site_costcentre: siteVal,
            location: locationVal || null,
            status: status
        };

        if (editingId) {
            updateMutation.mutate(payload);
        } else {
            createMutation.mutate(payload);
        }
    };

    return (
        <div>
            <PageHeader
                title="Project Master"
                actions={
                    <>
                        <Button variant="outline" size="sm" className="gap-1.5" onClick={handleExport}>
                            <Download className="h-3.5 w-3.5" /> Excel
                        </Button>
                        <Button variant="outline" size="sm" className="gap-1.5" onClick={() => toast.info("PDF export coming soon!")}>
                            <FileText className="h-3.5 w-3.5" /> PDF
                        </Button>
                        <Button size="sm" className="gap-1.5" onClick={() => { resetForm(); setIsOpen(true); }}>
                            <Plus className="h-3.5 w-3.5" /> New
                        </Button>
                    </>
                }
            />
            <div className="p-6 space-y-5">
                <Dialog open={isOpen} onOpenChange={(o) => { setIsOpen(o); if (!o) resetForm(); }}>
                    <DialogContent className="max-w-4xl">
                        <DialogHeader>
                            <DialogTitle>{editingId ? "Edit Project" : "New Project"}</DialogTitle>
                            <DialogDescription className="text-xs text-muted-foreground">
                                Major EPC projects have direct project entries. High-volume standard products (Tanks, Drains, Compound Walls) are organized under single Umbrella Divisions with individual customer Work Orders.
                            </DialogDescription>
                        </DialogHeader>
                        <div className="space-y-4">
                            <div className="grid grid-cols-2 gap-4 p-3 rounded-lg bg-muted/40 border border-border">
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-muted-foreground">Project Category</label>
                                    <Select value={projectCategory} onValueChange={(val: any) => {
                                        setProjectCategory(val);
                                        if (val === "Standard Product" && !editingId) {
                                            setFactoryVal("Tanks-Factory");
                                            setSiteVal("Tanks-Site");
                                        }
                                    }}>
                                        <SelectTrigger className="h-9 bg-background">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="Major EPC">Major EPC / Custom Infrastructure (Apollo, KPR, CtrlS, etc.)</SelectItem>
                                            <SelectItem value="Standard Product">Standard Product Division (Tanks, Drains, Compound Walls)</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                {projectCategory === "Standard Product" && !editingId && (
                                    <div className="space-y-1.5">
                                        <label className="text-xs font-semibold text-muted-foreground">Quick Preset Template</label>
                                        <Select onValueChange={(code) => {
                                            const preset = STANDARD_PRODUCT_DIVISIONS.find(p => p.project_code === code);
                                            if (preset) {
                                                setProjectCode(preset.project_code);
                                                setProjectName(preset.project_name);
                                                setFactoryVal(preset.factory_costcentre);
                                                setSiteVal(preset.site_costcentre);
                                                setStatus("Active");
                                            }
                                        }}>
                                            <SelectTrigger className="h-9 bg-background">
                                                <SelectValue placeholder="Choose standard product template..." />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {STANDARD_PRODUCT_DIVISIONS.map(spd => (
                                                    <SelectItem key={spd.project_code} value={spd.project_code}>
                                                        {spd.project_code} — {spd.project_name}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                )}
                            </div>

                            <div className="grid grid-cols-2 md:grid-cols-3 gap-4 items-end">
                                <div className="space-y-2">
                                    <label className="text-[13px] font-medium text-muted-foreground">Project Code</label>
                                    <Input className="h-9" placeholder="Enter Project Code" value={projectCode} onChange={e => setProjectCode(e.target.value)} />
                                </div>
                                <div className="space-y-2">
                                    <label className="text-[13px] font-medium text-muted-foreground">Project Name</label>
                                    <Input className="h-9" placeholder="Enter Project Name" value={projectName} onChange={e => setProjectName(e.target.value)} />
                                </div>
                                <div className="space-y-2">
                                    <label className="text-[13px] font-medium text-muted-foreground">Status</label>
                                    <Select value={status} onValueChange={setStatus}>
                                        <SelectTrigger className="h-9">
                                            <SelectValue placeholder="Select Status" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="Active">Active</SelectItem>
                                            <SelectItem value="Inactive">Inactive</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-2">
                                    <label className="text-[13px] font-medium text-muted-foreground">Factory Costcentre</label>
                                    {isCustomFactory ? (
                                        <div className="flex gap-2">
                                            <Input className="h-9" placeholder="Enter factory..." value={factoryVal} onChange={e => setFactoryVal(e.target.value)} autoFocus />
                                            <Button variant="outline" size="icon" className="h-9 w-9 shrink-0" onClick={() => setIsCustomFactory(false)}>
                                                <X className="h-4 w-4" />
                                            </Button>
                                        </div>
                                    ) : (
                                        <Select value={isCustomFactory ? undefined : (factoryVal || undefined)} onValueChange={(v) => { if (v === "CUSTOM") { setIsCustomFactory(true); setFactoryVal(""); } else setFactoryVal(v); }}>
                                            <SelectTrigger className="h-9">
                                                <SelectValue placeholder="Select Factory" />
                                            </SelectTrigger>
                                            <SelectContent position="popper" className="max-h-[300px]">
                                                {factoryCostCentres.map(opt => (
                                                    <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                                                ))}
                                                <SelectItem value="CUSTOM" className="font-medium text-primary">Other (Manual Entry)...</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    )}
                                </div>
                                <div className="space-y-2">
                                    <label className="text-[13px] font-medium text-muted-foreground">Site Costcentre</label>
                                    {isCustomSite ? (
                                        <div className="flex gap-2">
                                            <Input className="h-9" placeholder="Enter site..." value={siteVal} onChange={e => setSiteVal(e.target.value)} autoFocus />
                                            <Button variant="outline" size="icon" className="h-9 w-9 shrink-0" onClick={() => setIsCustomSite(false)}>
                                                <X className="h-4 w-4" />
                                            </Button>
                                        </div>
                                    ) : (
                                        <Select value={isCustomSite ? undefined : (siteVal || undefined)} onValueChange={(v) => { if (v === "CUSTOM") { setIsCustomSite(true); setSiteVal(""); } else setSiteVal(v); }}>
                                            <SelectTrigger className="h-9">
                                                <SelectValue placeholder="Select Site" />
                                            </SelectTrigger>
                                            <SelectContent position="popper" className="max-h-[300px]">
                                                {siteCostCentres.map(opt => (
                                                    <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                                                ))}
                                                <SelectItem value="CUSTOM" className="font-medium text-primary">Other (Manual Entry)...</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    )}
                                </div>
                                <div className="space-y-2">
                                    <label className="text-[13px] font-medium text-muted-foreground flex items-center gap-1">
                                        <MapPin className="h-3 w-3 text-emerald-600" />
                                        Plant / Yard Location
                                    </label>
                                    {isCustomLocation ? (
                                        <div className="flex gap-2">
                                            <Input className="h-9" placeholder="Enter location..." value={locationVal} onChange={e => setLocationVal(e.target.value)} autoFocus />
                                            <Button variant="outline" size="icon" className="h-9 w-9 shrink-0" onClick={() => setIsCustomLocation(false)}>
                                                <X className="h-4 w-4" />
                                            </Button>
                                        </div>
                                    ) : (
                                        <Select value={isCustomLocation ? undefined : (locationVal || "NONE")} onValueChange={(v) => { if (v === "CUSTOM") { setIsCustomLocation(true); setLocationVal(""); } else setLocationVal(v === "NONE" ? "" : v); }}>
                                            <SelectTrigger className="h-9">
                                                <SelectValue placeholder="Select Location" />
                                            </SelectTrigger>
                                            <SelectContent position="popper" className="max-h-[300px]">
                                                <SelectItem value="NONE" className="text-muted-foreground">— No Location —</SelectItem>
                                                {locationOptions.map(opt => (
                                                    <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                                                ))}
                                                <SelectItem value="CUSTOM" className="font-medium text-primary">Other (Manual Entry)...</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    )}
                                </div>
                            </div>
                        </div>

                        {editingId && (
                            <div className="mt-8 border-t pt-6 space-y-4">
                                <div className="flex justify-between items-center">
                                    <h4 className="text-sm font-semibold text-primary">Linked Cost Centres</h4>
                                    <Button size="sm" variant="outline" className="h-8 gap-1.5" onClick={() => {
                                        window.location.hash = `#/cost-centre-master`;
                                    }}>
                                        <Plus className="h-3.5 w-3.5" /> Manage Cost Centres
                                    </Button>
                                </div>
                                <div className="border border-border/80 rounded-sm overflow-hidden text-[13px]">
                                    <table className="w-full">
                                        <thead className="bg-muted/30 border-b">
                                            <tr className="text-[10px] uppercase text-muted-foreground text-left">
                                                <th className="px-3 py-2 font-medium">Cost Centre ID</th>
                                                <th className="px-3 py-2 font-medium">Name</th>
                                                <th className="px-3 py-2 font-medium">Budget Limit</th>
                                                <th className="px-3 py-2 font-medium">Type</th>
                                                <th className="px-3 py-2 font-medium">Status</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {linkedCostCentres.length === 0 ? (
                                                <tr>
                                                    <td colSpan={5} className="px-3 py-4 text-center text-muted-foreground text-xs">
                                                        No cost centres linked to this project. Click 'Manage Cost Centres' to add one.
                                                    </td>
                                                </tr>
                                            ) : (
                                                linkedCostCentres.map((cc) => (
                                                    <tr key={cc.id} className="border-b last:border-b-0">
                                                        <td className="px-3 py-2 font-medium mono text-primary">{cc.cost_centre_id}</td>
                                                        <td className="px-3 py-2">{cc.cost_centre}</td>
                                                        <td className="px-3 py-2 font-medium">{cc.budget_limit ? `₹${cc.budget_limit.toLocaleString()}` : "-"}</td>
                                                        <td className="px-3 py-2 text-muted-foreground">{cc.type || "-"}</td>
                                                        <td className="px-3 py-2">
                                                            <StatusBadge status={cc.status || "Active"} />
                                                        </td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}

                        <div className="mt-8 flex justify-center gap-3">
                            <Button variant="default" className="h-9 w-20" onClick={handleSave} disabled={createMutation.isPending || updateMutation.isPending}>
                                {createMutation.isPending || updateMutation.isPending ? "..." : (editingId ? "Update" : "Save")}
                            </Button>
                            {editingId && (
                                <Button variant="outline" className="h-9 w-20" onClick={() => { resetForm(); setIsOpen(false); }}>Cancel</Button>
                            )}
                        </div>
                    </DialogContent>
                </Dialog>

                {/* Category Navigation Pills */}
                <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-muted/20 p-2.5 rounded-lg border border-border/60">
                    <div className="flex items-center gap-2 overflow-x-auto">
                        <Button
                            variant={categoryFilter === "all" ? "default" : "outline"}
                            size="sm"
                            className="h-8.5 gap-1.5 text-xs font-semibold cursor-pointer"
                            onClick={() => setCategoryFilter("all")}
                        >
                            <Layers className="h-3.5 w-3.5" /> All Projects
                            <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-background/30 font-mono">
                                {tableData.length}
                            </span>
                        </Button>
                        <Button
                            variant={categoryFilter === "major" ? "default" : "outline"}
                            size="sm"
                            className="h-8.5 gap-1.5 text-xs font-semibold cursor-pointer"
                            onClick={() => setCategoryFilter("major")}
                        >
                            <Building2 className="h-3.5 w-3.5" /> Major EPC / Infrastructure
                            <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-background/30 font-mono">
                                {majorProjectsCount}
                            </span>
                        </Button>
                        <Button
                            variant={categoryFilter === "standard" ? "default" : "outline"}
                            size="sm"
                            className={cn(
                                "h-8.5 gap-1.5 text-xs font-semibold cursor-pointer border-purple-500/40",
                                categoryFilter === "standard" ? "bg-purple-600 hover:bg-purple-700 text-white" : "hover:border-purple-500 text-purple-700 dark:text-purple-300"
                            )}
                            onClick={() => setCategoryFilter("standard")}
                        >
                            <Package className="h-3.5 w-3.5" /> Standard Product Divisions
                            <span className={cn(
                                "ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold",
                                categoryFilter === "standard" ? "bg-white/20 text-white" : "bg-purple-500/15 text-purple-700 dark:text-purple-300"
                            )}>
                                {standardProjectsCount}
                            </span>
                        </Button>
                    </div>

                    <div className="flex items-center gap-2">
                        <Select value={statusFilter} onValueChange={setStatusFilter}>
                            <SelectTrigger className="w-28 h-8.5 text-xs">
                                <SelectValue placeholder="Status" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">All Status</SelectItem>
                                <SelectItem value="Active">Active</SelectItem>
                                <SelectItem value="Inactive">Inactive</SelectItem>
                            </SelectContent>
                        </Select>
                        <Input
                            className="h-8.5 w-[200px] text-xs bg-background"
                            placeholder="Search code, name, costcentre..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                    </div>
                </div>

                <div className="bg-card border border-border rounded-sm overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-[13px]">
                            <thead className="bg-muted/30 border-b border-border">
                                <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                                    <th className="px-4 py-2.5 cursor-pointer font-medium">
                                        <div className="flex items-center gap-1.5">Project Code <span className="opacity-30">↑↓</span></div>
                                    </th>
                                    <th className="px-4 py-2.5 font-medium">Project Name & Category</th>
                                    <th className="px-4 py-2.5 cursor-pointer font-medium">
                                        <div className="flex items-center gap-1.5">Orders & Elements <span className="opacity-30">↑↓</span></div>
                                    </th>
                                    <th className="px-4 py-2.5 cursor-pointer font-medium">
                                        <div className="flex items-center gap-1.5">Factory Costcentre <span className="opacity-30">↑↓</span></div>
                                    </th>
                                    <th className="px-4 py-2.5 cursor-pointer font-medium">
                                        <div className="flex items-center gap-1.5">Site Costcentre <span className="opacity-30">↑↓</span></div>
                                    </th>
                                    <th className="px-4 py-2.5 cursor-pointer font-medium">
                                        <div className="flex items-center gap-1.5"><MapPin className="h-3 w-3 text-emerald-600" /> Location <span className="opacity-30">↑↓</span></div>
                                    </th>
                                    <th className="px-4 py-2.5 cursor-pointer font-medium">
                                        <div className="flex items-center gap-1.5">Status <span className="opacity-30">↑↓</span></div>
                                    </th>
                                    <th className="px-4 py-2.5 w-[110px] text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {isLoading ? (
                                    <tr><td colSpan={8} className="px-4 py-8 text-center text-sm text-muted-foreground">Loading projects, work orders, and elements...</td></tr>
                                ) : (() => {
                                    if (filteredTableData.length === 0) {
                                        return <tr><td colSpan={8} className="px-4 py-8 text-center text-sm text-muted-foreground">No projects found for the selected category or filter.</td></tr>;
                                    }
                                    return filteredTableData.map((row: any, index: number) => {
                                        const isStandard = isStandardProductProject(row);
                                        const projElements = getElementsForProject(row);
                                        const projWorkOrders = getWorkOrdersForProject(row);
                                        const elementCount = projElements.length;
                                        const woCount = projWorkOrders.length;

                                        return (
                                        <tr key={row.id || (row.project_code + "-" + index)} className="border-b border-border/60 hover:bg-accent/5">
                                            <td className="px-4 py-2.5 font-medium text-primary mono">
                                                <div className="flex items-center gap-1.5">
                                                    {isStandard ? (
                                                        <Package className="h-4 w-4 text-purple-600 dark:text-purple-400 shrink-0" />
                                                    ) : (
                                                        <Building2 className="h-3.5 w-3.5 opacity-70 shrink-0" />
                                                    )}
                                                    <span>{row.project_code}</span>
                                                </div>
                                            </td>
                                            <td className="px-4 py-2.5">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className="font-semibold text-foreground">{row.project_name}</span>
                                                    {isStandard ? (
                                                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-300/40 font-bold">
                                                            Standard Product Division
                                                        </Badge>
                                                    ) : (
                                                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-300/40 font-medium">
                                                            Major EPC
                                                        </Badge>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="px-4 py-2.5 whitespace-nowrap">
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    {woCount > 0 && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setInspectingProject({ ...row, defaultTab: "work_orders" })}
                                                            className="px-2 py-0.5 rounded text-xs bg-purple-500/10 text-purple-700 dark:text-purple-300 font-bold border border-purple-500/30 hover:bg-purple-600 hover:text-white transition-all shadow-2xs inline-flex items-center gap-1 cursor-pointer"
                                                            title="Click to view customer Work Orders for this division"
                                                        >
                                                            <ClipboardList className="h-3 w-3" />
                                                            <span>{woCount} {woCount === 1 ? "Work Order" : "Work Orders"}</span>
                                                        </button>
                                                    )}
                                                    {elementCount > 0 ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => setInspectingProject({ ...row, defaultTab: "elements" })}
                                                            className="px-2 py-0.5 rounded text-xs bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold border border-emerald-500/30 hover:bg-emerald-600 hover:text-white transition-all shadow-2xs inline-flex items-center gap-1 cursor-pointer"
                                                            title="Click to view element details for this project"
                                                        >
                                                            <Layers className="h-3 w-3" />
                                                            <span>{elementCount.toLocaleString()} {elementCount === 1 ? "element" : "elements"}</span>
                                                        </button>
                                                    ) : woCount === 0 ? (
                                                        <span className="text-muted-foreground/50 text-xs font-mono">0 elements</span>
                                                    ) : null}
                                                </div>
                                            </td>
                                            <td className="px-4 py-2.5 text-muted-foreground/80 font-mono text-xs">{row.factory_costcentre || "-"}</td>
                                            <td className="px-4 py-2.5 text-muted-foreground/80 font-mono text-xs">{row.site_costcentre || "-"}</td>
                                            <td className="px-4 py-2.5 whitespace-nowrap">
                                                <Popover>
                                                    <PopoverTrigger asChild>
                                                        <button
                                                            type="button"
                                                            className="group inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs transition-colors hover:bg-muted border border-transparent hover:border-border cursor-pointer"
                                                            title="Click to assign or change storage location"
                                                        >
                                                            <MapPin className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                                            {row.location ? (
                                                                <span className="font-medium text-foreground">{row.location}</span>
                                                            ) : (
                                                                <span className="text-muted-foreground/60 italic flex items-center gap-1">
                                                                    + Add Location
                                                                </span>
                                                            )}
                                                            <Pencil className="h-2.5 w-2.5 opacity-0 group-hover:opacity-60 transition-opacity ml-0.5" />
                                                        </button>
                                                    </PopoverTrigger>
                                                    <PopoverContent className="w-56 p-2" align="start">
                                                        <div className="space-y-1.5">
                                                            <div className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider px-1">
                                                                Assign Storage Location
                                                            </div>
                                                            <div className="space-y-1 max-h-48 overflow-y-auto">
                                                                {locationOptions.map((loc) => (
                                                                    <button
                                                                        key={loc}
                                                                        type="button"
                                                                        onClick={() => {
                                                                            updateLocationMutation.mutate({
                                                                                id: row.id,
                                                                                project_code: row.project_code,
                                                                                location: loc,
                                                                            });
                                                                        }}
                                                                        className={cn(
                                                                            "w-full text-left px-2 py-1.5 rounded text-xs flex items-center justify-between hover:bg-accent cursor-pointer",
                                                                            row.location === loc && "bg-accent font-semibold text-primary"
                                                                        )}
                                                                    >
                                                                        <span>{loc}</span>
                                                                        {row.location === loc && <Check className="h-3 w-3 text-primary" />}
                                                                    </button>
                                                                ))}
                                                                {row.location && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            updateLocationMutation.mutate({
                                                                                id: row.id,
                                                                                project_code: row.project_code,
                                                                                location: null,
                                                                            });
                                                                        }}
                                                                        className="w-full text-left px-2 py-1.5 rounded text-xs text-destructive hover:bg-destructive/10 cursor-pointer border-t border-border mt-1"
                                                                    >
                                                                        Clear Location
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </PopoverContent>
                                                </Popover>
                                            </td>
                                            <td className="px-4 py-2.5">
                                                {row.status ? (
                                                    <StatusBadge status={row.status} />
                                                ) : (
                                                    <span className="text-muted-foreground/60">-</span>
                                                )}
                                            </td>
                                            <td className="px-4 py-2.5 text-right">
                                                <div className="flex items-center justify-end gap-1">
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-8 w-8 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                                                        title="Track in Production Lifecycle"
                                                        asChild
                                                    >
                                                        <Link
                                                            to="/production-tracking"
                                                            search={{ project: row.project_code }}
                                                        >
                                                            <Layers className="h-4 w-4" />
                                                        </Link>
                                                    </Button>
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
                                                        className="h-8 w-8 text-blue-600 dark:text-blue-400 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                                                        onClick={() => handleEdit(row)}
                                                    >
                                                        <Pencil className="h-4 w-4" />
                                                    </Button>
                                                </div>
                                            </td>
                                        </tr>
                                    )});
                                })()}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            {/* Quick View Details Dialog (Work Orders Drilldown & Elements) */}
            <Dialog open={!!inspectingProject} onOpenChange={(open) => {
                if (!open) {
                    setInspectingProject(null);
                    setSelectedElementType("All");
                }
            }}>
                <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
                    {inspectingProject && (() => {
                        const isStandard = isStandardProductProject(inspectingProject);
                        const projElems = getElementsForProject(inspectingProject);
                        const projWOs = getWorkOrdersForProject(inspectingProject);

                        const getElementVolume = (e: any): number => {
                            if (e.volume && Number(e.volume) > 0) return Number(e.volume);
                            const l = Number(e.length) || 0;
                            const w = Number(e.width) || 0;
                            const h = Number(e.height) || 0;
                            if (l > 0 && w > 0 && h > 0) {
                                return (l * w * h) / 1e9;
                            }
                            return 1.72;
                        };

                        const getElementWeight = (e: any): number => {
                            if (e.weight && Number(e.weight) > 0) return Number(e.weight);
                            const vol = getElementVolume(e);
                            return vol * 2.4; // 2.4 T/m3 standard concrete density
                        };

                        const typeCounts: Record<string, number> = {};
                        projElems.forEach((e: any) => {
                            const t = e.type || e.sub_type || "Other";
                            typeCounts[t] = (typeCounts[t] || 0) + 1;
                        });

                        const filteredProjElems = selectedElementType === "All"
                            ? projElems
                            : projElems.filter((e: any) => (e.type || e.sub_type || "Other") === selectedElementType);

                        const totalVol = filteredProjElems.reduce((s: number, e: any) => s + getElementVolume(e), 0);
                        const totalWt = filteredProjElems.reduce((s: number, e: any) => s + getElementWeight(e), 0);

                        const defaultTab = inspectingProject.defaultTab || (isStandard || projWOs.length > 0 ? "work_orders" : "elements");

                        return (
                            <div className="space-y-4">
                                <DialogHeader>
                                    <div className="flex items-center justify-between gap-3 pr-6 flex-wrap">
                                        <DialogTitle className="flex items-center gap-2 text-lg">
                                            {isStandard ? (
                                                <Package className="h-5 w-5 text-purple-600 dark:text-purple-400" />
                                            ) : (
                                                <Building2 className="h-5 w-5 text-primary" />
                                            )}
                                            <span>{inspectingProject.project_name}</span>
                                            <span className="mono text-sm text-primary font-bold">({inspectingProject.project_code})</span>
                                        </DialogTitle>
                                        <div className="flex items-center gap-2">
                                            {isStandard ? (
                                                <Badge className="bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-950/60 dark:text-purple-300">
                                                    Standard Product Division
                                                </Badge>
                                            ) : (
                                                <Badge className="bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/60 dark:text-sky-300">
                                                    Major EPC Project
                                                </Badge>
                                            )}
                                            {inspectingProject.location && (
                                                <Badge variant="outline" className="text-xs bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 flex items-center gap-1 font-mono">
                                                    <MapPin className="h-3 w-3" />
                                                    {inspectingProject.location}
                                                </Badge>
                                            )}
                                        </div>
                                    </div>
                                    <DialogDescription className="text-xs">
                                        {isStandard
                                            ? "High-volume customer orders are organized as distinct Work Orders under this umbrella project. Factory Costcentre: " + (inspectingProject.factory_costcentre || "Tanks-Factory")
                                            : "Full element lifecycle and inventory tracking for " + inspectingProject.project_name}
                                    </DialogDescription>
                                </DialogHeader>

                                <Tabs defaultValue={defaultTab} className="w-full">
                                    <TabsList className="grid grid-cols-2 w-[380px]">
                                        <TabsTrigger value="work_orders" className="gap-1.5 text-xs font-semibold">
                                            <ClipboardList className="h-3.5 w-3.5" />
                                            <span>Work Orders ({projWOs.length})</span>
                                        </TabsTrigger>
                                        <TabsTrigger value="elements" className="gap-1.5 text-xs font-semibold">
                                            <Layers className="h-3.5 w-3.5" />
                                            <span>All Elements ({projElems.length})</span>
                                        </TabsTrigger>
                                    </TabsList>

                                    {/* TAB 1: WORK ORDERS DRILLDOWN */}
                                    <TabsContent value="work_orders" className="space-y-4 pt-3">
                                        <div className="p-3 rounded-lg bg-purple-50 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-800/40 text-xs text-purple-900 dark:text-purple-200 flex items-start gap-2.5">
                                            <Info className="h-4 w-4 shrink-0 text-purple-600 mt-0.5" />
                                            <div>
                                                <div className="font-bold">Standard Product Order Tracking Model:</div>
                                                <div>
                                                    Each customer purchase order has a unique Work Order number. All elements, reinforcement, casting stages, and dispatch history are isolated per Work Order while sharing the division Cost Centre.
                                                </div>
                                            </div>
                                        </div>

                                        <div className="border border-border rounded-md overflow-hidden bg-card">
                                            <table className="w-full text-xs">
                                                <thead className="bg-muted/60 border-b border-border">
                                                    <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                                                        <th className="px-3 py-2.5">Work Order #</th>
                                                        <th className="px-3 py-2.5">Client / Customer</th>
                                                        <th className="px-3 py-2.5 text-center">Elements</th>
                                                        <th className="px-3 py-2.5">Order Status</th>
                                                        <th className="px-3 py-2.5 text-right">Actions</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {projWOs.length === 0 ? (
                                                        <tr>
                                                            <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                                                                No work orders recorded yet for this project division. Create a sales order or tag elements with a Work Order number to populate this list.
                                                            </td>
                                                        </tr>
                                                    ) : (
                                                        projWOs.map((wo: any, idx: number) => {
                                                            const woNum = wo.wo_number || `WO-${idx + 1}`;
                                                            const clientName = wo.client?.company_name || wo.remarks || "Standard Customer";
                                                            return (
                                                                <tr key={wo.id || idx} className="border-b border-border/50 hover:bg-accent/5">
                                                                    <td className="px-3 py-2.5 font-mono font-bold text-primary">
                                                                        {woNum}
                                                                    </td>
                                                                    <td className="px-3 py-2.5 font-medium text-foreground">
                                                                        {clientName}
                                                                    </td>
                                                                    <td className="px-3 py-2.5 text-center font-mono font-bold">
                                                                        <span className="px-2 py-0.5 rounded-full bg-muted border border-border">
                                                                            {wo.elementCount || 0}
                                                                        </span>
                                                                    </td>
                                                                    <td className="px-3 py-2.5">
                                                                        <StatusBadge status={wo.status || "Active"} />
                                                                    </td>
                                                                    <td className="px-3 py-2.5 text-right">
                                                                        <div className="flex items-center justify-end gap-1.5">
                                                                            <Button
                                                                                size="sm"
                                                                                variant="outline"
                                                                                className="h-7 text-xs gap-1 border-emerald-500/30 text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-950/40"
                                                                                asChild
                                                                            >
                                                                                <Link
                                                                                    to="/production-tracking"
                                                                                    search={{ project: inspectingProject.project_code, wo: woNum }}
                                                                                >
                                                                                    <Layers className="h-3 w-3" />
                                                                                    <span>Track Order</span>
                                                                                </Link>
                                                                            </Button>
                                                                            <Button
                                                                                size="sm"
                                                                                variant="outline"
                                                                                className="h-7 text-xs gap-1"
                                                                                asChild
                                                                            >
                                                                                <Link
                                                                                    to="/project-elements"
                                                                                    search={{ projectId: inspectingProject.id, projectCode: inspectingProject.project_code, wo: woNum }}
                                                                                >
                                                                                    <LayoutGrid className="h-3 w-3" />
                                                                                    <span>Elements</span>
                                                                                </Link>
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
                                    </TabsContent>

                                    {/* TAB 2: ALL ELEMENTS */}
                                    <TabsContent value="elements" className="space-y-4 pt-3">
                                        {/* Summary Badges */}
                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-lg bg-muted/40 border border-border">
                                            <div>
                                                <div className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">Total Elements</div>
                                                <div className="text-lg font-bold font-mono text-primary">
                                                    {filteredProjElems.length}
                                                    {selectedElementType !== "All" && (
                                                        <span className="text-xs font-normal text-muted-foreground ml-1.5">
                                                            / {projElems.length}
                                                        </span>
                                                    )}
                                                </div>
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
                                                <div className="text-lg font-bold font-mono text-foreground">{Object.keys(typeCounts).length}</div>
                                            </div>
                                        </div>

                                        {/* Type Dropdown Filter */}
                                        <div className="flex items-center justify-between gap-3 flex-wrap bg-muted/20 px-3 py-2 rounded border border-border">
                                            <div className="flex items-center gap-2.5">
                                                <Label className="text-xs font-bold text-muted-foreground uppercase tracking-wider mono">Element Type:</Label>
                                                <Select value={selectedElementType} onValueChange={setSelectedElementType}>
                                                    <SelectTrigger className="w-[220px] h-8 text-xs bg-background">
                                                        <SelectValue placeholder="All Types" />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="All">All Types ({projElems.length})</SelectItem>
                                                        {Object.entries(typeCounts).map(([type, count]) => (
                                                            <SelectItem key={type} value={type}>
                                                                {type} ({count})
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            {selectedElementType !== "All" && (
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    className="h-7 text-xs text-muted-foreground hover:text-foreground"
                                                    onClick={() => setSelectedElementType("All")}
                                                >
                                                    Reset Filter
                                                </Button>
                                            )}
                                        </div>

                                        {/* Elements Table */}
                                        <div className="border border-border rounded-md overflow-hidden bg-card">
                                            <div className="max-h-[350px] overflow-y-auto">
                                                <table className="w-full text-xs">
                                                    <thead className="bg-muted/60 sticky top-0 border-b border-border z-10">
                                                        <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                                                            <th className="px-3 py-2">Mark / ID</th>
                                                            <th className="px-3 py-2">Work Order</th>
                                                            <th className="px-3 py-2">Type</th>
                                                            <th className="px-3 py-2">Floor</th>
                                                            <th className="px-3 py-2">Grade</th>
                                                            <th className="px-3 py-2 text-right">Vol (m³)</th>
                                                            <th className="px-3 py-2 text-right">Weight (T)</th>
                                                            <th className="px-3 py-2 text-center">Status</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {filteredProjElems.length === 0 ? (
                                                            <tr>
                                                                <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                                                                    No element records found for this selection.
                                                                </td>
                                                            </tr>
                                                        ) : (
                                                            filteredProjElems.map((el: any, idx: number) => {
                                                                const vol = getElementVolume(el);
                                                                const wt = getElementWeight(el);
                                                                return (
                                                                    <tr
                                                                        key={el.id || idx}
                                                                        className="border-b border-border/50 hover:bg-accent/5 transition-colors"
                                                                    >
                                                                        <td className="px-3 py-2 font-mono font-bold text-primary">{el.mark || el.element_name || `EL-${idx + 1}`}</td>
                                                                        <td className="px-3 py-2 font-mono text-muted-foreground font-semibold">
                                                                            {el.wo ? (
                                                                                <span className="px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-300/30">
                                                                                    {el.wo}
                                                                                </span>
                                                                            ) : "-"}
                                                                        </td>
                                                                        <td className="px-3 py-2 font-medium">{el.type || el.sub_type || "-"}</td>
                                                                        <td className="px-3 py-2 font-mono text-muted-foreground">{el.floor || "-"}</td>
                                                                        <td className="px-3 py-2 font-mono font-semibold">{el.grade || "M40"}</td>
                                                                        <td className="px-3 py-2 text-right font-mono tabular font-medium">{vol.toFixed(2)}</td>
                                                                        <td className="px-3 py-2 text-right font-mono tabular font-medium">{wt.toFixed(2)}</td>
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
                                    </TabsContent>
                                </Tabs>

                                <DialogFooter className="pt-2 flex items-center justify-between sm:justify-between w-full border-t border-border mt-3">
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setInspectingProject(null)}
                                    >
                                        Close
                                    </Button>
                                    <div className="flex items-center gap-2">
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            className="gap-1.5 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 font-semibold"
                                            asChild
                                        >
                                            <Link
                                                to="/production-tracking"
                                                search={{ project: inspectingProject.project_code }}
                                            >
                                                <Layers className="h-3.5 w-3.5" />
                                                <span>Track in Lifecycle</span>
                                            </Link>
                                        </Button>
                                        <Button
                                            size="sm"
                                            className="gap-1.5 bg-primary font-semibold"
                                            asChild
                                        >
                                            <Link
                                                to="/project-elements"
                                                search={{ projectId: inspectingProject.id, projectCode: inspectingProject.project_code }}
                                            >
                                                <LayoutGrid className="h-3.5 w-3.5" />
                                                <span>Open Elements Workspace</span>
                                            </Link>
                                        </Button>
                                    </div>
                                </DialogFooter>
                            </div>
                        );
                    })()}
                </DialogContent>
            </Dialog>
        </div>
    );
}
