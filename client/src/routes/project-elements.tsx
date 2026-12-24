import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState, useEffect, useMemo } from "react";
import { Plus, Upload, HardHat, FileSpreadsheet, FileDown, X, ChevronLeft, CheckSquare, Square, Edit, Trash2, ClipboardList, ArrowRight, Building2, Layers, Search } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { elements } from "@/lib/mock";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

import { parseElementTypeFromMark, parseFloorFromMark } from "@/lib/revit-sync";
import { detectSalesOrderDivision, parseOrderRemarksMeta } from "@/lib/division-routing";

type ProjectElementsSearch = {
    projectId?: string;
    projectCode?: string;
    wo?: string;
};

export const Route = createFileRoute("/project-elements")({
    head: () => ({ meta: [{ title: "Project Elements · Precast ERP" }] }),
    validateSearch: (search: Record<string, unknown>): ProjectElementsSearch => {
        return {
            projectId: (search.projectId as string) || undefined,
            projectCode: (search.projectCode as string) || undefined,
            wo: (search.wo as string) || undefined,
        };
    },
    component: ProjectElementsPage,
});

const CONCRETE_GRADES = ["M30", "M35", "M40", "M45", "M50"];

const WO_OPTIONS = ["WO-2026-001 (Marina Phase 1)", "WO-2026-002 (Marina Phase 2)", "WO-2026-003 (Logistics Block)"];
const SUB_TYPES = ["Concrete Mould", "Footing", "HCS", "Precast Beam", "Precast Wall", "Solid Slab", "Staircase", "Column Coping", "Compound Wall", "Culvert", "Double-T", "Drain Base-HD", "Drain/Trench", "Drain/Trench Cover", "Gallery Steps", "HCRW", "HCW", "Landing", "Precast Column", "Wall Panel"];
const FLOORS = [
    "Basement-01", "Basement-02", "Ground Floor", "First Floor", "Second Floor", "Third Floor", "Fourth Floor", "Fifth Floor", "Sixth Floor",
    "Seventh Floor", "Eighth Floor", "Nineth Floor", "Tenth Floor", "Eleventh Floor", "Twelth Floor", "Level - 00", "Level - 01",
    "Level - 02", "Level - 03", "MCC-01", "Mezz. Floor", "PlayerStand-01", "PlayerStand-02", "Terrace", "VIP-01"
];
const NUMBERS_1_TO_50 = Array.from({ length: 50 }, (_, i) => (i + 1).toString());
const TYPES_EXT_INT = ["Interior", "Exterior", "Load Bearing", "Shear Wall", "Foundation"];
const ZONES = ["Zone A", "Zone B", "Zone C", "Zone D"];
const ELEVATIONS = ["El. +0.00m", "El. +3.00m", "El. +6.00m", "El. +9.00m", "El. +12.00m"];
const DIRECTIONS = ["North", "South", "East", "West"];

const ELEMENT_TYPE_MAPPING: Record<string, string[]> = {
    "Concrete Mould": ["Concrete mould"],
    "Footing": ["Footing-Type-01-RCC"],
    "HCS": ["HCS-200"],
    "Precast Beam": ["Precast Beam"],
    "Precast Wall": ["Cladding wall", "Precast Wall", "Retaining Wall Ty-01B", "Window Band"],
    "Solid Slab": ["Solid slab"],
    "Staircase": ["Staircase"],
    "Wall Panel": ["Precast Wall"]
};

const ELEMENT_TYPES = Array.from(new Set([
    ...Object.values(ELEMENT_TYPE_MAPPING).flat(),
    "Wall", "Slab", "Beam", "Column", "Stair"
]));

function ProjectElementsPage() {
    const { projectId, projectCode, wo } = Route.useSearch();
    const navigate = Route.useNavigate();
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

    // Local state to store element list
    const [elementsList, setElementsList] = useState<any[]>([]);

    // Filter states
    const [searchMark, setSearchMark] = useState("");
    const [searchWO, setSearchWO] = useState("");
    const [filterType, setFilterType] = useState("");
    const [filterWO, setFilterWO] = useState<string>(wo || "ALL_WO");

    useEffect(() => {
        setFilterWO(wo || "ALL_WO");
        setSelectedIds(new Set());
    }, [wo]);

    // Available unique Work Orders in this project
    const availableWOs = useMemo(() => {
        const set = new Set<string>();
        elementsList.forEach((el: any) => {
            const w = (el.wo || "").trim();
            if (w) set.add(w);
        });
        return Array.from(set).sort();
    }, [elementsList]);

    // Fetch project details from Supabase by projectId or projectCode
    const { data: project } = useQuery({
        queryKey: ["project_master_single", projectId, projectCode],
        queryFn: async () => {
            if (projectId) {
                const { data, error } = await supabase
                    .from("project_master")
                    .select("*")
                    .eq("id", projectId)
                    .single();
                if (!error && data) return data;
            }
            if (projectCode) {
                const { data, error } = await supabase
                    .from("project_master")
                    .select("*")
                    .eq("project_code", projectCode)
                    .maybeSingle();
                if (!error && data) return data;
            }
            return null;
        },
        enabled: !!(projectId || projectCode),
    });

    // Fetch linked Sales / Work Orders for this project
    const { data: allWorkOrders = [] } = useQuery({
        queryKey: ["project_elements_work_orders", projectCode, projectId],
        queryFn: async () => {
            try {
                const { data, error } = await (supabase as any)
                    .from("work_orders")
                    .select("id, wo_number, wo_type, project_id, status, total_estimated_value, valid_from, created_at, remarks, invoice_to, client:contractor_id(company_name), lines:work_order_lines(work_type_name, description)")
                    .order("created_at", { ascending: false });
                if (!error && Array.isArray(data)) return data;
            } catch (err) {
                console.warn("work_orders query notice:", err);
            }
            return [];
        },
    });

    // Build grouped Work Orders (treating each Work Order as a separate sub-project)
    const workOrderGroups = useMemo(() => {
        const upperCode = (projectCode || "").toUpperCase();
        const isTanksDiv = upperCode === "PR-TANKS";
        const pId = project?.id || projectId;

        const groupMap = new Map<string, any>();

        // 1. Seed from matched work_orders rows (including auto-detected division orders)
        allWorkOrders.forEach((order: any) => {
            const woNum = String(order.wo_number || "").trim();
            if (!woNum) return;

            const meta = parseOrderRemarksMeta(order.remarks);
            const detection = detectSalesOrderDivision({
                elements: meta.elements,
                items: meta.items,
                lines: order.lines,
                remarks: meta.userRemarks,
            });

            const matchesProj =
                (pId && order.project_id === pId) ||
                (detection.divisionCode && detection.divisionCode === upperCode) ||
                (isTanksDiv && ["93", "94", "96"].includes(woNum)) ||
                availableWOs.includes(woNum);

            if (!matchesProj) return;

            groupMap.set(woNum, {
                woKey: woNum,
                woNumber: woNum,
                woType: order.wo_type || "Sales Order",
                clientName: meta.clientName || order.client?.company_name || "Customer Order",
                orderDate: order.valid_from || (order.created_at ? order.created_at.slice(0, 10) : null),
                totalValue: order.total_estimated_value != null ? Number(order.total_estimated_value) : null,
                orderStatus: order.status || "Active",
                elements: [] as any[],
            });
        });

        // 2. Group elements under their Work Order
        elementsList.forEach((el: any) => {
            const rawWo = (el.wo || "").trim();
            const key = rawWo || "__UNASSIGNED__";

            if (!groupMap.has(key)) {
                const mData = typeof el.mould_data === "string" ? (() => { try { return JSON.parse(el.mould_data); } catch { return {}; } })() : (el.mould_data || {});
                const fallbackClient =
                    key === "STOCK"
                        ? "Self-Cast Yard Stock (Immediate Delivery)"
                        : key === "__UNASSIGNED__"
                        ? "Unassigned / General Elements"
                        : mData?.client_name || mData?.info?.client || `Work Order #${key}`;

                groupMap.set(key, {
                    woKey: key,
                    woNumber: key === "__UNASSIGNED__" ? "General / Stock" : key,
                    woType: key === "STOCK" ? "Yard Stock" : "Production Order",
                    clientName: fallbackClient,
                    orderDate: el.created_at ? String(el.created_at).slice(0, 10) : null,
                    totalValue: null,
                    orderStatus: "Active",
                    elements: [] as any[],
                });
            }

            groupMap.get(key)!.elements.push(el);
        });

        // 3. Compute KPI breakdown & derived status per Work Order
        return Array.from(groupMap.values())
            .map((grp) => {
                const els = grp.elements;
                const planned = els.filter((e: any) => !e.status || e.status === "Planned" || e.status === "Not Started").length;
                const inProd = els.filter((e: any) => e.status === "In Production").length;
                const casted = els.filter((e: any) => e.status === "Casted" || e.status === "Demoulded").length;
                const yardDispatched = els.filter((e: any) => e.status === "Yard" || e.status === "Dispatched" || e.status === "Delivered").length;
                const erected = els.filter((e: any) => e.status === "Erected").length;
                const typesSet = new Set<string>();
                els.forEach((e: any) => {
                    const { type: pT, sub_type: pS } = parseElementTypeFromMark(e.mark);
                    const t = e.sub_type || pS || e.type || pT;
                    if (t) typesSet.add(t);
                });

                let derivedStatus = grp.orderStatus;
                if (els.length > 0) {
                    if (erected === els.length) derivedStatus = "Completed";
                    else if (yardDispatched === els.length) derivedStatus = "Dispatched";
                    else if (inProd > 0 || casted > 0 || yardDispatched > 0) derivedStatus = "In Progress";
                }

                return {
                    ...grp,
                    derivedStatus,
                    elementTypes: Array.from(typesSet),
                    counts: {
                        total: els.length,
                        planned,
                        inProd,
                        casted,
                        yardDispatched,
                        erected,
                    },
                };
            })
            .sort((a, b) => {
                // Keep numeric/active orders first, unassigned last
                if (a.woKey === "__UNASSIGNED__") return 1;
                if (b.woKey === "__UNASSIGNED__") return -1;
                return b.woNumber.localeCompare(a.woNumber, undefined, { numeric: true });
            });
    }, [elementsList, allWorkOrders, project, projectId, projectCode, availableWOs]);

    const upperProjectCode = (projectCode || "").toUpperCase();
    const isDivisionProject = ["PR-TANKS", "PR-CW", "PR-DRAIN", "PR-TOILET"].includes(upperProjectCode);
    const hasMultipleWOs = availableWOs.length > 0 || workOrderGroups.length > 0;
    const isWorkOrderFolderMode = isDivisionProject || (hasMultipleWOs && availableWOs.length >= 1);
    const isShowingWorkOrderSummary = isWorkOrderFolderMode && filterWO === "ALL_WO";

    const activeWorkOrderGroup = useMemo(() => {
        if (filterWO === "ALL_WO") return null;
        return workOrderGroups.find((g) => g.woKey === filterWO) || null;
    }, [workOrderGroups, filterWO]);

    const filteredWorkOrderGroups = useMemo(() => {
        const q = searchWO.trim().toLowerCase();
        if (!q) return workOrderGroups;
        return workOrderGroups.filter(
            (g) =>
                g.woNumber.toLowerCase().includes(q) ||
                g.clientName.toLowerCase().includes(q) ||
                g.elementTypes.some((t: string) => t.toLowerCase().includes(q))
        );
    }, [workOrderGroups, searchWO]);

    // Elements scoped to selected Work Order (used for top KPI cards & dropdowns)
    const woScopedElements = useMemo(() => {
        if (filterWO === "ALL_WO") return elementsList;
        if (filterWO === "__UNASSIGNED__") return elementsList.filter((el: any) => !(el.wo || "").trim());
        return elementsList.filter((el: any) => (el.wo || "").trim() === filterWO);
    }, [elementsList, filterWO]);

    // Memoize element types and counts (scoped to current Work Order when drilled in)
    const elementTypesInProject = useMemo(() => {
        const types = new Set<string>();
        woScopedElements.forEach((el: any) => {
            if (el.type) types.add(el.type);
        });
        return Array.from(types).sort();
    }, [woScopedElements]);

    const elementTypeCounts = useMemo(() => {
        const counts: Record<string, number> = {};
        woScopedElements.forEach((el: any) => {
            if (el.type) {
                counts[el.type] = (counts[el.type] || 0) + 1;
            }
        });
        return counts;
    }, [woScopedElements]);

    const filteredElements = useMemo(() => {
        return woScopedElements.map((e: any) => {
            const { type: parsedType, sub_type: parsedSub } = parseElementTypeFromMark(e.mark);
            const { floor: parsedFloor, sortOrder: floorSortOrder } = parseFloorFromMark(e.mark, e.floor);
            return {
                ...e,
                displayFloor: parsedFloor,
                displayType: e.sub_type || parsedSub || e.type || parsedType,
                floorSortOrder
            };
        }).filter((e: any) => {
            const matchesMark = !searchMark || e.mark?.toLowerCase().includes(searchMark.toLowerCase());
            const matchesType = !filterType || filterType === "ALL_TYPES" || e.displayType === filterType || e.type === filterType;
            return matchesMark && matchesType;
        }).sort((a: any, b: any) => {
            if (a.floorSortOrder !== b.floorSortOrder) {
                return a.floorSortOrder - b.floorSortOrder;
            }
            return a.mark.localeCompare(b.mark);
        });
    }, [woScopedElements, searchMark, filterType]);

    const handleSelectWorkOrder = (woKey: string | null) => {
        setSearchMark("");
        setFilterType("");
        setSelectedIds(new Set());
        if (!woKey) {
            setFilterWO("ALL_WO");
            navigate({ search: (prev: any) => ({ ...prev, wo: undefined }), replace: true });
        } else {
            setFilterWO(woKey);
            navigate({ search: (prev: any) => ({ ...prev, wo: woKey }), replace: true });
        }
    };

    // Fetch elements list from Supabase and merge local storage cache
    const { data: dbElements, refetch } = useQuery({
        queryKey: ["project_elements_list", projectCode],
        queryFn: async () => {
            const code = projectCode || "PR-2401";
            if (code.toUpperCase() === "PR-2601") return [];
            const clean = code.replace(/^PR-?/i, "");
            const codeVariants = Array.from(new Set([code, clean, `PR-${clean}`])).filter(Boolean);
            let list: any[] = [];
            try {
                const { data, error } = await supabase
                    .from("project_elements" as any)
                    .select("*")
                    .in("project_code", codeVariants)
                    .order("created_at", { ascending: false });
                if (!error && data && data.length > 0) {
                    list = data.filter((e: any) => {
                        const m = (e.mark || "").toUpperCase();
                        const p = (e.project_code || "").toUpperCase();
                        return p !== "PR-2601" && !m.startsWith("PR-2601");
                    });
                }
            } catch (err) {
                console.warn("Supabase query error:", err);
            }

            // If only layout rows exist with contained panels in mould_data
            const realElements = list.filter((e: any) => e.mark !== "__LAYOUT_3D__");
            if (realElements.length > 0) return realElements;

            for (const lr of list) {
                const md = lr.mould_data;
                // 1. Primary check: Use real itemized precast elements from the Configurator
                if (md && Array.isArray(md.elements) && md.elements.length > 0) {
                    return md.elements.map((el: any) => ({
                        ...el,
                        id: el.id || `${lr.id}-${el.mark}`,
                        project_code: el.project_code || code,
                        status: el.status || "Planned",
                        mould_dwg: el.mould_dwg || el.canonicalMouldDwg || `${el.mark}_M`,
                        steel_dwg: el.steel_dwg || el.canonicalSteelDwg || `${el.mark}_S`,
                    }));
                }
                // 2. Secondary fallback: Concrete solid boxes only (strictly exclude water or non-concrete layers)
                if (md && Array.isArray(md.boxes) && md.boxes.length > 0) {
                    const concreteBoxes = md.boxes.filter((b: any) => b.layer === "concrete" && b.group !== "Water");
                    return concreteBoxes.map((b: any, idx: number) => ({
                        id: `${lr.id}-box-${idx}`,
                        mark: b.element_mark || b.mark || `PNL-${String(idx + 1).padStart(2, "0")}`,
                        name: b.element_name || b.name || `${b.group || "Precast"} Unit ${idx + 1}`,
                        type: b.element_type || b.group || lr.type || "Precast Panel",
                        sub_type: b.group || "Precast Panel",
                        floor: "Ground Level",
                        project_code: code,
                        grade: md.inputs?.grade || "M40",
                        length: b.w || b.length,
                        width: b.d || b.width,
                        height: b.h || b.height,
                        volume: b.volume || ((Number(b.w || 0) * Number(b.d || 0) * Number(b.h || 0)) / 1e9).toFixed(3),
                        status: "Planned",
                    }));
                }
            }

            return list.filter((e: any) => e.mark !== "__LAYOUT_3D__");
        },
    });

    // Sync local state when db data changes
    useEffect(() => {
        if (dbElements) {
            setElementsList(dbElements);
        }
    }, [dbElements]);

    // Live update listener when elements are loaded from configurator
    useEffect(() => {
        const handler = () => refetch();
        window.addEventListener("precast:project_elements_updated", handler);
        window.addEventListener("storage", handler);
        return () => {
            window.removeEventListener("precast:project_elements_updated", handler);
            window.removeEventListener("storage", handler);
        };
    }, [refetch]);

    // Dialog control states
    const [isNewOpen, setIsNewOpen] = useState(false);
    const [isImportOpen, setIsImportOpen] = useState(false);

    // Bulk Element ID Entry Form States
    const [bulkWO, setBulkWO] = useState("");
    const [bulkSubType, setBulkSubType] = useState("");
    const [bulkElType, setBulkElType] = useState("");
    const [bulkFloor, setBulkFloor] = useState("Ground Floor");
    const [bulkFloorMode, setBulkFloorMode] = useState<"select" | "custom">("select");
    const [bulkGroup, setBulkGroup] = useState("");
    const [bulkTypeVal, setBulkTypeVal] = useState("");
    const [bulkZone, setBulkZone] = useState("");
    const [bulkElevation, setBulkElevation] = useState("");
    const [bulkDirection, setBulkDirection] = useState("");
    const [bulkPrefix, setBulkPrefix] = useState("");
    const [bulkStartNo, setBulkStartNo] = useState("");
    const [bulkEndNo, setBulkEndNo] = useState("");
    const [bulkSuffix, setBulkSuffix] = useState("");
    const [bulkStatus, setBulkStatus] = useState("Planned");
    const [bulkMixDesigns, setBulkMixDesigns] = useState<Record<string, string>>({});
    const [builtPreview, setBuiltPreview] = useState<{ mark: string; type: string; sub_type: string; ifc_guid?: string | null; steelMatValues?: Record<string, string>; concreteParamValues?: Record<string, string> }[]>([]);

    // Form states for new element
    const [mark, setMark] = useState("");
    const [type, setType] = useState("Wall");
    const [floor, setFloor] = useState("L1");
    const [status, setStatus] = useState("Not Started");

    // Reset Form Fields
    const resetForm = () => {
        setMark("");
        setType("Wall");
        setFloor("L1");
        setStatus("Not Started");
    };

    // Toggle Select row
    const toggleSelect = (id: string) => {
        const next = new Set(selectedIds);
        if (next.has(id)) {
            next.delete(id);
        } else {
            next.add(id);
        }
        setSelectedIds(next);
    };

    // Toggle Select All rows
    const toggleSelectAll = () => {
        if (selectedIds.size === filteredElements.length) {
            setSelectedIds(new Set());
        } else {
            setSelectedIds(new Set(filteredElements.map(e => e.id)));
        }
    };

    // Action: Delete Single Element
    const handleDeleteElement = async (el: any) => {
        if (!confirm(`Are you sure you want to delete element "${el.mark}"?`)) return;
        try {
            let deletedCount = 0;
            if (el.id) {
                await (supabase as any).from("production_order_elements").delete().eq("element_id", el.id);
                await (supabase as any).from("tank_units").update({ element_id: null }).eq("element_id", el.id);
                const { data: deleted, error } = await (supabase as any)
                    .from("project_elements")
                    .delete()
                    .eq("id", el.id)
                    .select("id");
                if (error) throw error;
                deletedCount = deleted?.length || 0;
            } else {
                const { data: deleted, error } = await (supabase as any)
                    .from("project_elements")
                    .delete()
                    .eq("mark", el.mark)
                    .eq("project_code", el.project_code || projectCode)
                    .select("id");
                if (error) throw error;
                deletedCount = deleted?.length || 0;
            }

            if (deletedCount === 0) {
                throw new Error("0 rows deleted — check Supabase RLS DELETE policy on project_elements or refresh the page.");
            }

            toast.success(`Element ${el.mark} deleted successfully`);
            await refetch();
        } catch (err: any) {
            toast.error("Failed to delete element: " + err.message);
        }
    };

    // Action: Bulk Delete Selected Elements
    const handleBulkDelete = async () => {
        if (selectedIds.size === 0) return;
        if (!confirm(`Are you sure you want to delete the ${selectedIds.size} selected element(s)?`)) return;
        try {
            const idsToDelete = Array.from(selectedIds);
            await (supabase as any).from("production_order_elements").delete().in("element_id", idsToDelete);
            await (supabase as any).from("tank_units").update({ element_id: null }).in("element_id", idsToDelete);
            const { data: deleted, error } = await (supabase as any)
                .from("project_elements")
                .delete()
                .in("id", idsToDelete)
                .select("id");
            if (error) throw error;

            const deletedCount = deleted?.length || 0;
            if (deletedCount === 0) {
                throw new Error("0 rows deleted — check Supabase RLS DELETE policy on project_elements.");
            }

            toast.success(`Deleted ${deletedCount} element(s) successfully`);
            setSelectedIds(new Set());
            await refetch();
        } catch (err: any) {
            toast.error("Failed to delete elements: " + err.message);
        }
    };

    // Action: Save New Element
    const handleSaveNew = async () => {
        if (!mark) {
            toast.error("Element Mark is required");
            return;
        }

        const activeWO = filterWO !== "ALL_WO" && filterWO !== "__UNASSIGNED__" ? filterWO : null;
        const newEl = {
            mark,
            type,
            floor,
            status,
            project_code: projectCode || "PR-2401",
            ...(activeWO ? { wo: activeWO } : {}),
        };

        const { error } = await supabase.from('project_elements' as any).insert([newEl]);

        if (error) {
            toast.error("Failed to save element to database: " + error.message);
            // Fallback to local state if db is not setup yet
            setElementsList(prev => [{ ...newEl, id: `el-new-${Date.now()}` }, ...prev]);
        } else {
            toast.success(`Element ${mark} created and saved successfully`);
            refetch();
        }

        resetForm();
        setIsNewOpen(false);
    };

    // Action: Build Elements Preview
    const handleBuildElements = () => {
        if (!bulkStartNo || !bulkEndNo) {
            toast.error("Start No and End No are required to build element IDs");
            return;
        }

        const start = parseInt(bulkStartNo);
        const end = parseInt(bulkEndNo);

        if (isNaN(start) || isNaN(end)) {
            toast.error("Start No and End No must be valid numbers");
            return;
        }

        if (start > end) {
            toast.error("Start No cannot be greater than End No");
            return;
        }

        if (end - start > 100) {
            toast.error("You can generate a maximum of 100 elements at a time");
            return;
        }

        const preview: { mark: string; type: string; sub_type: string; ifc_guid?: string }[] = [];
        const paddingLength = bulkStartNo.length;
        for (let i = start; i <= end; i++) {
            const paddedNumber = String(i).padStart(paddingLength, '0');
            preview.push({
                mark: `${bulkPrefix}${paddedNumber}${bulkSuffix}`,
                type: bulkElType,
                sub_type: bulkSubType
            });
        }

        setBuiltPreview(preview);
        toast.success(`Generated preview for ${preview.length} elements!`);
    };

    // Action: Import PDF Elements
    const handlePdfImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        try {
            const arrayBuffer = await file.arrayBuffer();
            const pdfjsLib = await import('pdfjs-dist');
            pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;

            const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
            let fullText = "";
            for (let i = 1; i <= pdf.numPages; i++) {
                const page = await pdf.getPage(i);
                const textContent = await page.getTextContent();
                const pageText = textContent.items.map((item: any) => item.str).join(" ");
                fullText += pageText + " ";
            }

            // Regex to match Assembly Mark and then a 22-character IfcGUID or 5-10 digit Revit ID
            // We use (?:^|\s) to ensure we don't accidentally match "mm-" inside "8mm-5.87"
            const regex = /(?:^|\s)([A-Z]{2,}-[A-Z0-9]+(?:-[A-Z0-9]+)?)(?:\s+([A-Za-z0-9_$]{22}|\d{5,10}))?/gi;
            const matches = [...fullText.matchAll(regex)];

            console.log(`[handlePdfImport] Raw PDF Text length:`, fullText.length);
            console.log(`[handlePdfImport] Raw PDF Text snippet:`, fullText.substring(0, 500));
            console.log(`[handlePdfImport] Regex matches found:`, matches.length);

            if (matches.length === 0) {
                toast.error("No Assembly Marks found in the PDF. Please check the PDF format.");
                return;
            }

            // Deduplicate by mark and extract parameters
            const uniqueMap = new Map<string, any>();
            for (let i = 0; i < matches.length; i++) {
                const match = matches[i];
                const mark = match[1].toUpperCase();
                const guid = match[2];

                // Extract text between this match and the next
                const startIndex = match.index + match[0].length;
                const endIndex = i < matches.length - 1 ? matches[i + 1].index : fullText.length;
                let detailsText = fullText.substring(startIndex, endIndex).trim();

                // Clean trailing S.NO
                detailsText = detailsText.replace(/\s+\d+$/, '');

                let steelRaw = "";
                let concreteRaw = "";

                const areaIndex = detailsText.indexOf("Area:");
                if (areaIndex !== -1) {
                    steelRaw = detailsText.substring(0, areaIndex).trim();
                    concreteRaw = detailsText.substring(areaIndex).trim();
                } else if (detailsText.endsWith("-")) {
                    steelRaw = detailsText.substring(0, detailsText.length - 1).trim();
                    concreteRaw = "-";
                } else {
                    steelRaw = detailsText;
                }

                if (steelRaw === "-") steelRaw = "";

                const steelMatValues: Record<string, string> = {};
                if (steelRaw) {
                    const steelRegex = /(\d+)mm-([\d.]+)\s*kg/gi;
                    let m;
                    while ((m = steelRegex.exec(steelRaw)) !== null) {
                        const dia = m[1].padStart(2, '0');
                        const weightInKgs = parseFloat(m[2]);
                        const weightInTonnes = (weightInKgs / 1000).toString();
                        steelMatValues[`steel_${dia}`] = weightInTonnes;
                    }
                }

                const concreteParamValues: Record<string, string> = {};
                if (concreteRaw && concreteRaw !== "-") {
                    const areaM = concreteRaw.match(/Area:\s*([\d.]+)/i);
                    const lM = concreteRaw.match(/L:\s*([\d.]+)/i);
                    const hM = concreteRaw.match(/H:\s*([\d.]+)/i);
                    const thkM = concreteRaw.match(/Thk:\s*([\d.]+)/i);
                    const volM = concreteRaw.match(/Vol:\s*([\d.]+)/i);

                    if (areaM) concreteParamValues['area'] = areaM[1];
                    if (lM) concreteParamValues['length'] = (parseFloat(lM[1]) / 1000).toString();
                    if (hM) concreteParamValues['width'] = (parseFloat(hM[1]) / 1000).toString();
                    if (thkM) concreteParamValues['thickness'] = (parseFloat(thkM[1]) / 1000).toString();
                    if (volM) concreteParamValues['volume'] = volM[1];
                }

                if (!uniqueMap.has(mark) || (guid && !uniqueMap.get(mark).guid)) {
                    uniqueMap.set(mark, { guid, steelMatValues, concreteParamValues });
                }
            }

            const extractMapping = (mark: string) => {
                const upperMark = mark.toUpperCase();
                if (upperMark.startsWith("PW")) return { sub_type: "Precast Wall", type: "Precast Wall" };
                if (upperMark.startsWith("CW")) return { sub_type: "Precast Wall", type: "Cladding wall" };
                if (upperMark.startsWith("HCS")) return { sub_type: "HCS", type: "HCS-200" };
                if (upperMark.startsWith("PB")) return { sub_type: "Precast Beam", type: "Precast Beam" };
                if (upperMark.startsWith("SS")) return { sub_type: "Solid Slab", type: "Solid slab" };
                if (upperMark.startsWith("ST")) return { sub_type: "Staircase", type: "Staircase" };
                if (upperMark.startsWith("WP")) return { sub_type: "Wall Panel", type: "Precast Wall" };
                return { sub_type: bulkSubType || "Precast Wall", type: bulkElType || "Precast Wall" };
            };

            const preview = Array.from(uniqueMap.entries()).map(([mark, data]) => ({
                mark,
                ifc_guid: data.guid,
                steelMatValues: data.steelMatValues,
                concreteParamValues: data.concreteParamValues,
                ...extractMapping(mark)
            }));

            setBuiltPreview(prev => [...prev, ...preview]);
            toast.success(`Extracted ${uniqueMap.size} elements from PDF`);

            e.target.value = '';
        } catch (error) {
            console.error("PDF Parsing error:", error);
            toast.error("Failed to parse PDF file");
        }
    };

    // Action: Save Bulk Generated Elements
    const handleSaveBulkElements = async () => {
        if (builtPreview.length === 0) {
            toast.error("Please click 'Build' to generate elements first");
            return;
        }

        const newElements = builtPreview.map((item) => {
            const today = new Date().toISOString().split('T')[0];
            const mixDesign = bulkMixDesigns[item.type] || "";

            const mouldData = item.concreteParamValues && Object.keys(item.concreteParamValues).length > 0 ? {
                info: {
                    drawingNo: `${item.mark}_M`,
                    drawingDate: today,
                    approvalStatus: "Pending",
                    mixDesign: mixDesign,
                    revisionNo: "0",
                    drawingStatus: "Draft"
                },
                paramValues: item.concreteParamValues,
                matValues: {}
            } : null;

            const steelData = item.steelMatValues && Object.keys(item.steelMatValues).length > 0 ? {
                info: {
                    drawingNo: `${item.mark}_S`,
                    drawingDate: today,
                    approvalStatus: "Pending",
                    mixDesign: mixDesign,
                    revisionNo: "0",
                    drawingStatus: "Draft"
                },
                matValues: item.steelMatValues
            } : null;

            return {
                mark: item.mark,
                type: item.type,
                floor: bulkFloor,
                status: bulkStatus || "Planned",
                project_code: projectCode || "PR-2401",
                wo: bulkWO || (filterWO !== "ALL_WO" && filterWO !== "__UNASSIGNED__" ? filterWO : ""),
                sub_type: item.sub_type,
                element_group: bulkGroup,
                type_val: bulkTypeVal,
                zone: bulkZone,
                elevation: bulkElevation,
                direction: bulkDirection,
                ifc_guid: item.ifc_guid,
                mould_dwg: mouldData ? mouldData.info.drawingNo : null,
                steel_dwg: steelData ? steelData.info.drawingNo : null,
                mould_data: mouldData,
                steel_data: steelData
            };
        });

        const { error } = await supabase.from('project_elements' as any).insert(newElements);

        if (error) {
            toast.error("Failed to save elements to database: " + error.message);
            // Fallback to local state if db is not setup yet
            setElementsList(prev => [...newElements.map((e, idx) => ({ ...e, id: `el-gen-${Date.now()}-${idx}`, group: e.element_group })), ...prev]);
        } else {
            toast.success(`Successfully added ${newElements.length} elements to the database!`);
            refetch();
        }

        setIsImportOpen(false);
        setBuiltPreview([]);
        // Reset states
        setBulkPrefix("");
        setBulkStartNo("");
        setBulkEndNo("");
        setBulkSuffix("");
    };

    // Action: PDF Export
    const handlePdfExport = () => {
        const printWindow = window.open("", "_blank");
        if (!printWindow) {
            toast.error("Could not open print window. Please allow popups.");
            return;
        }

        const title = activeWorkOrderGroup
            ? `Project Elements - ${projectCode || "Project"} (WO #${activeWorkOrderGroup.woNumber})`
            : `Project Elements - ${projectCode || "All Projects"}`;
        const exportSource = activeWorkOrderGroup ? filteredElements : elementsList;
        const rowsHtml = exportSource.map(e => `
            <tr>
                <td style="font-family: monospace; font-weight: bold; color: #0f172a; padding: 10px; border-bottom: 1px solid #e2e8f0;">${e.mark}</td>
                <td style="padding: 10px; border-bottom: 1px solid #e2e8f0;">${e.type}</td>
                <td style="padding: 10px; border-bottom: 1px solid #e2e8f0; font-family: monospace;">${e.floor}</td>
                <td style="padding: 10px; border-bottom: 1px solid #e2e8f0;"><span style="background: #e2e8f0; color: #334155; padding: 3px 8px; border-radius: 4px; font-size: 10px; font-weight: 600; text-transform: uppercase;">${e.status}</span></td>
            </tr>
        `).join("");

        const html = `
            <html>
            <head>
                <title>${title}</title>
                <style>
                    body {
                        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
                        color: #1e293b;
                        margin: 40px;
                        line-height: 1.5;
                    }
                    .header {
                        border-bottom: 2px solid #0f172a;
                        padding-bottom: 20px;
                        margin-bottom: 30px;
                    }
                    .title {
                        font-size: 24px;
                        font-weight: bold;
                        color: #0f172a;
                        margin: 0;
                    }
                    .subtitle {
                        font-size: 14px;
                        color: #64748b;
                        margin-top: 5px;
                        margin-bottom: 0;
                    }
                    table {
                        width: 100%;
                        border-collapse: collapse;
                        text-align: left;
                        font-size: 12px;
                    }
                    th {
                        background-color: #f8fafc;
                        color: #475569;
                        font-weight: 600;
                        padding: 12px 10px;
                        border-bottom: 2px solid #cbd5e1;
                        text-transform: uppercase;
                        font-size: 10px;
                        letter-spacing: 0.05em;
                    }
                    .footer {
                        margin-top: 50px;
                        font-size: 10px;
                        color: #94a3b8;
                        text-align: center;
                        border-top: 1px solid #e2e8f0;
                        padding-top: 15px;
                    }
                </style>
            </head>
            <body>
                <div class="header">
                    <h1 class="title">PRECAST FLOW FORGE - ELEMENT LIST</h1>
                    <h2 class="subtitle">Project: ${project?.project_name || "Marina Bay Tower"} (${projectCode || "PR-2401"}) | Generated on ${new Date().toLocaleDateString()}</h2>
                </div>
                <table>
                    <thead>
                        <tr>
                            <th>Mark</th>
                            <th>Type</th>
                            <th>Floor</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rowsHtml}
                    </tbody>
                </table>
                <div class="footer">
                    VME Precast ERP Production Suite - Confidential & Proprietary Report
                </div>
                <script>
                    window.onload = function() {
                        setTimeout(function() {
                            window.print();
                            window.close();
                        }, 500);
                    }
                </script>
            </body>
            </html>
        `;
        printWindow.document.write(html);
        printWindow.document.close();
    };

    const kpiSourceElements = isShowingWorkOrderSummary ? elementsList : woScopedElements;

    return (
        <div>
            <div className="flex items-center gap-2 px-6 pt-6 -mb-4 flex-wrap">
                <Button variant="ghost" size="sm" className="gap-1 px-2 text-muted-foreground hover:text-primary" asChild>
                    <Link to="/planning-project-master">
                        <ChevronLeft className="h-4 w-4" /> Back to Project Master
                    </Link>
                </Button>
                {isWorkOrderFolderMode && !isShowingWorkOrderSummary && (
                    <>
                        <span className="text-muted-foreground/40 text-xs">/</span>
                        <Button
                            variant="ghost"
                            size="sm"
                            className="gap-1 px-2 text-foreground hover:text-primary font-medium"
                            onClick={() => handleSelectWorkOrder(null)}
                        >
                            <ChevronLeft className="h-4 w-4" /> All Work Orders ({workOrderGroups.length})
                        </Button>
                    </>
                )}
            </div>

            <PageHeader
                title={
                    activeWorkOrderGroup
                        ? `WO #${activeWorkOrderGroup.woNumber} · ${activeWorkOrderGroup.clientName}`
                        : project?.project_name
                        ? `Element List · ${project.project_name}`
                        : `Element List · ${projectCode || "Marina Bay Tower"}`
                }
                actions={
                    <div className="flex items-center gap-2 flex-wrap">
                        {/* New Element Button */}
                        <Button size="sm" className="gap-1.5" onClick={() => { resetForm(); setIsNewOpen(true); }}>
                            <Plus className="h-3.5 w-3.5" /> New Element
                        </Button>

                        {/* Bulk Import Button */}
                        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => { if (filterWO !== "ALL_WO" && filterWO !== "__UNASSIGNED__") setBulkWO(filterWO); setIsImportOpen(true); }}>
                            <Upload className="h-3.5 w-3.5" /> Bulk Import
                        </Button>

                        {/* PDF Export */}
                        <Button size="sm" variant="outline" className="gap-1.5" onClick={handlePdfExport}>
                            <FileDown className="h-3.5 w-3.5 text-muted-foreground" /> PDF Report
                        </Button>
                    </div>
                }
            />

            <div className="p-6 space-y-5">
                {/* Stats cards for quick overview */}
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                    {isShowingWorkOrderSummary ? (
                        <div className="bg-card border border-border p-4 rounded-sm">
                            <div className="text-[10px] uppercase tracking-wider mono text-muted-foreground">Work Orders</div>
                            <div className="display text-2xl font-bold mt-1 tabular-nums text-primary">{workOrderGroups.length}</div>
                        </div>
                    ) : (
                        <div className="bg-card border border-border p-4 rounded-sm">
                            <div className="text-[10px] uppercase tracking-wider mono text-muted-foreground">Total Elements</div>
                            <div className="display text-2xl font-bold mt-1 tabular-nums text-primary">{kpiSourceElements.length}</div>
                        </div>
                    )}
                    <div className="bg-card border border-border p-4 rounded-sm">
                        <div className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                            {isShowingWorkOrderSummary ? "Total Elements" : "Planned / Not Started"}
                        </div>
                        <div className="display text-2xl font-bold mt-1 tabular-nums text-foreground">
                            {isShowingWorkOrderSummary
                                ? kpiSourceElements.length
                                : kpiSourceElements.filter(e => e.status === "Planned" || e.status === "Not Started" || !e.status).length}
                        </div>
                    </div>
                    <div className="bg-card border border-border p-4 rounded-sm">
                        <div className="text-[10px] uppercase tracking-wider mono text-muted-foreground">Casted / Demoulded</div>
                        <div className="display text-2xl font-bold mt-1 tabular-nums text-foreground">
                            {kpiSourceElements.filter(e => e.status === "Casted" || e.status === "Demoulded").length}
                        </div>
                    </div>
                    <div className="bg-card border border-border p-4 rounded-sm">
                        <div className="text-[10px] uppercase tracking-wider mono text-muted-foreground">In Yard / Dispatched</div>
                        <div className="display text-2xl font-bold mt-1 tabular-nums text-foreground">
                            {kpiSourceElements.filter(e => e.status === "Yard" || e.status === "Dispatched" || e.status === "Delivered").length}
                        </div>
                    </div>
                    <div className="bg-card border border-border p-4 rounded-sm">
                        <div className="text-[10px] uppercase tracking-wider mono text-muted-foreground">Erected</div>
                        <div className="display text-2xl font-bold mt-1 tabular-nums text-foreground">
                            {kpiSourceElements.filter(e => e.status === "Erected").length}
                        </div>
                    </div>
                </div>

                {/* VIEW 1: WORK-ORDER-WISE SUB-PROJECT LIST (clean executive finish) */}
                {isShowingWorkOrderSummary ? (
                    <div className="bg-card border border-border rounded-sm overflow-hidden shadow-xs">
                        <div className="flex flex-wrap justify-between items-center px-5 py-3.5 border-b border-border gap-4 bg-muted/20">
                            <div>
                                <div className="text-sm font-semibold text-foreground tracking-tight">
                                    Work Orders ({filteredWorkOrderGroups.length})
                                </div>
                                <div className="text-xs text-muted-foreground">
                                    Select a Work Order to inspect its detailed element schedule.
                                </div>
                            </div>
                            <div className="relative">
                                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
                                <Input
                                    className="h-8 w-[240px] pl-8 text-xs bg-background"
                                    placeholder="Search Work Order # or Client..."
                                    value={searchWO}
                                    onChange={(e) => setSearchWO(e.target.value)}
                                />
                            </div>
                        </div>

                        <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="bg-muted/30 border-b border-border">
                                    <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                                        <th className="px-5 py-3 font-medium whitespace-nowrap">Work Order</th>
                                        <th className="px-5 py-3 font-medium">Client / Order</th>
                                        <th className="px-5 py-3 font-medium">Element Types</th>
                                        <th className="px-5 py-3 font-medium text-center whitespace-nowrap">Elements</th>
                                        <th className="px-5 py-3 font-medium text-right whitespace-nowrap">Order Value</th>
                                        <th className="px-5 py-3 font-medium">Status</th>
                                        <th className="px-5 py-3 font-medium text-right whitespace-nowrap">Action</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border/60">
                                    {filteredWorkOrderGroups.length === 0 ? (
                                        <tr>
                                            <td colSpan={7} className="px-5 py-12 text-center text-sm text-muted-foreground">
                                                No Work Orders found under {project?.project_name || projectCode}. Create a Sales Order or add elements with a Work Order number.
                                            </td>
                                        </tr>
                                    ) : (
                                        filteredWorkOrderGroups.map((grp) => (
                                            <tr
                                                key={grp.woKey}
                                                onClick={() => handleSelectWorkOrder(grp.woKey)}
                                                className="hover:bg-muted/30 transition-colors cursor-pointer group"
                                            >
                                                <td className="px-5 py-3.5 whitespace-nowrap">
                                                    <div className="inline-flex items-center gap-2 font-mono font-semibold text-xs text-primary group-hover:underline">
                                                        <ClipboardList className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary transition-colors" />
                                                        <span>{grp.woKey === "__UNASSIGNED__" ? grp.woNumber : `WO-${grp.woNumber}`}</span>
                                                    </div>
                                                </td>
                                                <td className="px-5 py-3.5">
                                                    <div className="font-medium text-foreground text-[13px] leading-snug">
                                                        {grp.clientName}
                                                    </div>
                                                    <div className="text-[11px] text-muted-foreground mt-0.5 font-mono">
                                                        {grp.woType}{grp.orderDate ? ` · ${grp.orderDate}` : ""}
                                                    </div>
                                                </td>
                                                <td className="px-5 py-3.5 text-xs text-muted-foreground">
                                                    {grp.elementTypes.length > 0 ? grp.elementTypes.join(", ") : "—"}
                                                </td>
                                                <td className="px-5 py-3.5 text-center whitespace-nowrap">
                                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-medium bg-muted/70 text-foreground border border-border whitespace-nowrap">
                                                        {grp.counts.total} {grp.counts.total === 1 ? "element" : "elements"}
                                                    </span>
                                                </td>
                                                <td className="px-5 py-3.5 text-right whitespace-nowrap font-mono text-xs font-medium text-foreground tabular-nums">
                                                    {grp.totalValue != null && grp.totalValue > 0
                                                        ? `₹${grp.totalValue.toLocaleString("en-IN")}`
                                                        : "—"}
                                                </td>
                                                <td className="px-5 py-3.5 whitespace-nowrap">
                                                    <StatusBadge status={grp.derivedStatus} />
                                                </td>
                                                <td className="px-5 py-3.5 text-right whitespace-nowrap">
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="outline"
                                                        className="h-7 px-2.5 text-xs gap-1.5 text-muted-foreground group-hover:text-foreground group-hover:border-foreground/30 transition-colors"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleSelectWorkOrder(grp.woKey);
                                                        }}
                                                    >
                                                        <span>View Elements</span>
                                                        <ArrowRight className="h-3 w-3" />
                                                    </Button>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                ) : (
                /* VIEW 2: DETAILED ELEMENTS TABLE (for clicked Work Order or regular standalone project) */
                <div className="bg-card border border-border rounded-sm overflow-hidden shadow-xs">
                    {isWorkOrderFolderMode && activeWorkOrderGroup && (
                        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 bg-muted/25 border-b border-border">
                            <div className="flex items-center gap-3 flex-wrap">
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 text-xs gap-1"
                                    onClick={() => handleSelectWorkOrder(null)}
                                >
                                    <ChevronLeft className="h-3.5 w-3.5" />
                                    Back to Work Orders
                                </Button>
                                <div className="flex items-center gap-2.5 text-xs">
                                    <span className="px-2 py-0.5 rounded bg-primary text-primary-foreground font-mono font-semibold">
                                        {activeWorkOrderGroup.woKey === "__UNASSIGNED__"
                                            ? activeWorkOrderGroup.woNumber
                                            : `WO-${activeWorkOrderGroup.woNumber}`}
                                    </span>
                                    <span className="font-semibold text-foreground">{activeWorkOrderGroup.clientName}</span>
                                    {activeWorkOrderGroup.orderDate && (
                                        <span className="text-muted-foreground font-mono">· {activeWorkOrderGroup.orderDate}</span>
                                    )}
                                    {activeWorkOrderGroup.totalValue != null && activeWorkOrderGroup.totalValue > 0 && (
                                        <span className="font-mono font-medium text-foreground">
                                            · ₹{activeWorkOrderGroup.totalValue.toLocaleString("en-IN")}
                                        </span>
                                    )}
                                </div>
                            </div>
                            <StatusBadge status={activeWorkOrderGroup.derivedStatus} />
                        </div>
                    )}

                    <div className="flex flex-wrap justify-between items-center p-4 border-b border-border gap-4">
                        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
                            <span>Selected {selectedIds.size} of {filteredElements.length} elements</span>
                            {selectedIds.size > 0 && (
                                <button
                                    type="button"
                                    onClick={handleBulkDelete}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-destructive bg-destructive/10 hover:bg-destructive/20 border border-destructive/30 rounded cursor-pointer transition-colors"
                                >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Delete Selected ({selectedIds.size})
                                </button>
                            )}
                        </div>
                        <div className="flex items-center gap-4 flex-wrap">
                            {workOrderGroups.length > 0 && (
                                <div className="flex items-center gap-2">
                                    <span className="text-[13px] text-muted-foreground">Work Order:</span>
                                    <Select value={filterWO} onValueChange={(v) => handleSelectWorkOrder(v === "ALL_WO" ? null : v)}>
                                        <SelectTrigger className="h-8 w-[200px] text-xs font-mono">
                                            <SelectValue placeholder="All Work Orders" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="ALL_WO">All Work Orders ({workOrderGroups.length})</SelectItem>
                                            {workOrderGroups.map((g) => (
                                                <SelectItem key={g.woKey} value={g.woKey} className="font-mono">
                                                    {g.woKey === "__UNASSIGNED__" ? g.woNumber : `WO-${g.woNumber}`} ({g.counts.total})
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            )}
                            <div className="flex items-center gap-2">
                                <span className="text-[13px] text-muted-foreground">Search Mark:</span>
                                <Input
                                    className="h-8 w-[180px] text-xs"
                                    placeholder="Filter by Mark..."
                                    value={searchMark}
                                    onChange={(e) => setSearchMark(e.target.value)}
                                />
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="text-[13px] text-muted-foreground">Element Type:</span>
                                <Select value={filterType || "ALL_TYPES"} onValueChange={(val) => setFilterType(val === "ALL_TYPES" ? "" : val)}>
                                    <SelectTrigger className="h-8 w-[180px] text-xs">
                                        <SelectValue placeholder="All Types" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="ALL_TYPES">All Types</SelectItem>
                                        {elementTypesInProject.map((type) => (
                                            <SelectItem key={type} value={type}>
                                                {type} ({elementTypeCounts[type] || 0})
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead className="bg-muted/30 border-b border-border">
                                <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                                    <th className="px-4 py-2.5 w-[50px]">
                                        <button onClick={toggleSelectAll} className="text-muted-foreground hover:text-primary transition-colors">
                                            {filteredElements.length > 0 && selectedIds.size === filteredElements.length ? (
                                                <CheckSquare className="h-4 w-4 text-primary" />
                                            ) : (
                                                <Square className="h-4 w-4" />
                                            )}
                                        </button>
                                    </th>
                                    <th className="px-4 py-2.5 font-medium">Element ID</th>
                                    <th className="px-4 py-2.5 font-medium">Work Order</th>
                                    <th className="px-4 py-2.5 font-medium">Element Type</th>
                                    <th className="px-4 py-2.5 font-medium">Casted Date</th>
                                    <th className="px-4 py-2.5 font-medium">Group</th>
                                    <th className="px-4 py-2.5 font-medium">Floor</th>
                                    <th className="px-4 py-2.5 font-medium">Mould Dwg</th>
                                    <th className="px-4 py-2.5 font-medium">Steel Dwg</th>
                                    <th className="px-4 py-2.5 font-medium">Status</th>
                                    <th className="px-4 py-2.5 font-medium w-[80px] text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredElements.map((row) => (
                                    <tr
                                        key={row.id}
                                        className={`border-b border-border/60 hover:bg-accent/5 transition-colors ${selectedIds.has(row.id) ? "bg-accent/10" : ""}`}
                                    >
                                        <td className="px-4 py-2.5">
                                            <button onClick={() => toggleSelect(row.id)} className="text-muted-foreground hover:text-primary transition-colors">
                                                {selectedIds.has(row.id) ? (
                                                    <CheckSquare className="h-4 w-4 text-primary" />
                                                ) : (
                                                    <Square className="h-4 w-4" />
                                                )}
                                            </button>
                                        </td>
                                        <td className="px-4 py-2.5">
                                            <div className="font-semibold text-primary mono text-xs">{row.mark}</div>
                                        </td>
                                        <td className="px-4 py-2.5 font-mono text-xs">
                                            {row.wo ? (
                                                <button
                                                    type="button"
                                                    onClick={() => handleSelectWorkOrder(row.wo)}
                                                    className="px-2 py-0.5 rounded bg-muted/60 text-foreground font-semibold border border-border hover:border-primary/40 hover:text-primary transition-colors cursor-pointer"
                                                    title="Filter by this Work Order"
                                                >
                                                    {row.wo}
                                                </button>
                                            ) : (
                                                <span className="text-muted-foreground/40">-</span>
                                            )}
                                        </td>
                                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400 font-medium">{row.displayType || row.type || row.sub_type || "-"}</td>
                                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">{row.casted_date || "-"}</td>
                                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">{row.element_group || "-"}</td>
                                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400 font-mono font-medium">{row.displayFloor || row.floor || "-"}</td>
                                        <td className="px-4 py-2.5 font-mono text-xs">
                                            {(() => {
                                                const mData = typeof row.mould_data === 'string' ? JSON.parse(row.mould_data || '{}') : (row.mould_data || {});
                                                const dwg = row.mould_dwg || mData?.info?.drawingNo || (row.mark ? `${row.mark}_M` : "-");
                                                return (
                                                    <Link
                                                        to="/element-drawings"
                                                        search={{ elementId: row.id, elementMark: row.mark, projectCode: row.project_code || projectCode, tab: "mould" }}
                                                        className="text-primary font-semibold hover:underline cursor-pointer"
                                                        title="Open Mould Drawing"
                                                    >
                                                        {dwg}
                                                    </Link>
                                                );
                                            })()}
                                        </td>
                                        <td className="px-4 py-2.5 font-mono text-xs">
                                            {(() => {
                                                const sData = typeof row.steel_data === 'string' ? JSON.parse(row.steel_data || '{}') : (row.steel_data || {});
                                                const dwg = row.steel_dwg || sData?.info?.drawingNo || (row.mark ? `${row.mark}_S` : "-");
                                                return (
                                                    <Link
                                                        to="/element-drawings"
                                                        search={{ elementId: row.id, elementMark: row.mark, projectCode: row.project_code || projectCode, tab: "steel" }}
                                                        className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
                                                        title="Open Steel Drawing"
                                                    >
                                                        {dwg}
                                                    </Link>
                                                );
                                            })()}
                                        </td>
                                        <td className="px-4 py-2.5">
                                            <StatusBadge status={row.status || "Planned"} />
                                        </td>
                                        <td className="px-4 py-2.5 text-right">
                                            <div className="inline-flex items-center justify-end gap-1">
                                                <Link
                                                    to="/element-drawings"
                                                    search={{ elementId: row.id, elementMark: row.mark, projectCode: row.project_code || projectCode, tab: "mould" }}
                                                    className="inline-flex items-center justify-center p-1.5 text-muted-foreground hover:text-primary hover:bg-accent rounded-sm transition-colors"
                                                    title="Open Mould & Steel Drawings"
                                                >
                                                    <Edit className="h-4 w-4" />
                                                </Link>
                                                <button
                                                    type="button"
                                                    onClick={() => handleDeleteElement(row)}
                                                    className="inline-flex items-center justify-center p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-sm transition-colors cursor-pointer"
                                                    title={`Delete Element ${row.mark}`}
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                                {filteredElements.length === 0 && (
                                    <tr>
                                        <td colSpan={11} className="px-4 py-8 text-center text-muted-foreground border-b border-border/60">
                                            No elements found for this selection. Please use Bulk Import or New Element to add elements.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
                )}
            </div>

            {/* Dialog: New Element */}
            <Dialog open={isNewOpen} onOpenChange={(o) => { setIsNewOpen(o); if (!o) resetForm(); }}>
                <DialogContent className="max-w-4xl">
                    <DialogHeader>
                        <DialogTitle>New Precast Element</DialogTitle>
                    </DialogHeader>
                    <div className="grid grid-cols-4 gap-4 items-end">
                        <div className="space-y-2">
                            <label className="text-[13px] font-medium text-muted-foreground">Element Mark</label>
                            <Input className="h-9" placeholder="e.g. W-104" value={mark} onChange={e => setMark(e.target.value)} />
                        </div>
                        <div className="space-y-2">
                            <label className="text-[13px] font-medium text-muted-foreground">Element Type</label>
                            <Select value={type} onValueChange={setType}>
                                <SelectTrigger className="h-9">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {ELEMENT_TYPES.map(t => (
                                        <SelectItem key={t} value={t}>{t}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <label className="text-[13px] font-medium text-muted-foreground">Floor Level</label>
                            <Input className="h-9" placeholder="e.g. L1" value={floor} onChange={e => setFloor(e.target.value)} />
                        </div>
                        <div className="space-y-2">
                            <label className="text-[13px] font-medium text-muted-foreground">Initial Status</label>
                            <Select value={status} onValueChange={setStatus}>
                                <SelectTrigger className="h-9">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="Not Started">Not Started</SelectItem>
                                    <SelectItem value="Planned">Planned</SelectItem>
                                    <SelectItem value="Casted">Casted</SelectItem>
                                    <SelectItem value="Demoulded">Demoulded</SelectItem>
                                    <SelectItem value="Yard">Yard</SelectItem>
                                    <SelectItem value="Dispatched">Dispatched</SelectItem>
                                    <SelectItem value="Erected">Erected</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <div className="mt-6 flex justify-center gap-3">
                        <Button variant="default" className="h-9 px-6" onClick={handleSaveNew}>
                            Save Element
                        </Button>
                        <Button variant="outline" className="h-9 px-6" onClick={() => { setIsNewOpen(false); resetForm(); }}>
                            Cancel
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Dialog: Bulk Element ID Entry */}
            <Dialog open={isImportOpen} onOpenChange={(o) => { setIsImportOpen(o); if (!o) { setBuiltPreview([]); } }}>
                <DialogContent className="max-w-6xl max-h-[90vh] flex flex-col p-6 overflow-hidden">
                    <DialogHeader className="shrink-0 pb-3 border-b border-border">
                        <DialogTitle>Bulk Element ID Entry</DialogTitle>
                    </DialogHeader>

                    <div className="overflow-y-auto flex-1 py-4 space-y-4 text-slate-800 dark:text-slate-100 pr-2">
                        {/* Row 1: WO, Element Sub Type, Element Type */}
                        <div className="grid grid-cols-12 gap-4">
                            <div className="col-span-6 space-y-1.5">
                                <label className="text-[13px] font-medium text-slate-500 dark:text-slate-400">WO</label>
                                <Select value={bulkWO} onValueChange={setBulkWO}>
                                    <SelectTrigger className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                                        <SelectValue placeholder="Select the WO" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {workOrderGroups
                                            .filter((g) => g.woKey !== "__UNASSIGNED__")
                                            .map((g) => (
                                                <SelectItem key={g.woKey} value={g.woKey}>
                                                    {`WO #${g.woNumber} — ${g.clientName}`}
                                                </SelectItem>
                                            ))}
                                        <SelectItem value="STOCK">STOCK (Self-Cast Yard Stock)</SelectItem>
                                        {WO_OPTIONS.map(opt => (
                                            <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="col-span-3 space-y-1.5">
                                <label className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Element Sub Type</label>
                                <Select value={bulkSubType} onValueChange={(val) => {
                                    setBulkSubType(val);
                                    setBulkElType("");
                                }}>
                                    <SelectTrigger className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                                        <SelectValue placeholder="Select the element sub type" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {SUB_TYPES.map(opt => (
                                            <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="col-span-3 space-y-1.5">
                                <label className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Element Type</label>
                                <Select value={bulkElType} onValueChange={setBulkElType}>
                                    <SelectTrigger className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                                        <SelectValue placeholder="Select the element type" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {(ELEMENT_TYPE_MAPPING[bulkSubType] || ELEMENT_TYPES).map(opt => (
                                            <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        {/* Row 2: Floor, Group, Type, Zone, Elevation, Direction, Prefix */}
                        <div className="grid grid-cols-7 gap-3">
                            <div className="space-y-1.5">
                                <div className="flex justify-between items-center">
                                    <label className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Floor</label>
                                    <button
                                        type="button"
                                        onClick={() => setBulkFloorMode(m => m === "select" ? "custom" : "select")}
                                        className="text-[10px] text-blue-500 dark:text-blue-400 hover:underline"
                                    >
                                        {bulkFloorMode === "select" ? "Enter Manually" : "Select from list"}
                                    </button>
                                </div>
                                {bulkFloorMode === "custom" ? (
                                    <Input
                                        className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                                        placeholder="Enter floor"
                                        value={bulkFloor}
                                        onChange={e => setBulkFloor(e.target.value)}
                                    />
                                ) : (
                                    <Select value={bulkFloor} onValueChange={setBulkFloor}>
                                        <SelectTrigger className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                                            <SelectValue placeholder="Select the floor" />
                                        </SelectTrigger>
                                        <SelectContent className="max-h-[300px]">
                                            {FLOORS.map(opt => (
                                                <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                )}
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Group</label>
                                <Input className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200" placeholder="Group" value={bulkGroup} onChange={e => setBulkGroup(e.target.value)} />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Type</label>
                                <Select value={bulkTypeVal} onValueChange={setBulkTypeVal}>
                                    <SelectTrigger className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                                        <SelectValue placeholder="Select the type" />
                                    </SelectTrigger>
                                    <SelectContent className="max-h-[300px]">
                                        {NUMBERS_1_TO_50.map(opt => (
                                            <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Zone</label>
                                <Select value={bulkZone} onValueChange={setBulkZone}>
                                    <SelectTrigger className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                                        <SelectValue placeholder="Select the zone" />
                                    </SelectTrigger>
                                    <SelectContent className="max-h-[300px]">
                                        {NUMBERS_1_TO_50.map(opt => (
                                            <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Elevation</label>
                                <Select value={bulkElevation} onValueChange={setBulkElevation}>
                                    <SelectTrigger className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                                        <SelectValue placeholder="Select the elevation" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {ELEVATIONS.map(opt => (
                                            <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Direction</label>
                                <Select value={bulkDirection} onValueChange={setBulkDirection}>
                                    <SelectTrigger className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                                        <SelectValue placeholder="Select the direction" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {DIRECTIONS.map(opt => (
                                            <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Prefix</label>
                                <Input className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200" placeholder="Prefix" value={bulkPrefix} onChange={e => setBulkPrefix(e.target.value.toUpperCase())} />
                            </div>
                        </div>

                        {/* Row 3: Start No, End No, Suffix, Status, Build Button */}
                        <div className="grid grid-cols-12 gap-3 items-end">
                            <div className="col-span-2 space-y-1.5">
                                <label className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Start No</label>
                                <Input className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200" placeholder="Starting Number" value={bulkStartNo} onChange={e => setBulkStartNo(e.target.value)} />
                            </div>
                            <div className="col-span-2 space-y-1.5">
                                <label className="text-[13px] font-medium text-slate-500 dark:text-slate-400">End No</label>
                                <Input className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200" placeholder="Ending Number" value={bulkEndNo} onChange={e => setBulkEndNo(e.target.value)} />
                            </div>
                            <div className="col-span-2 space-y-1.5">
                                <label className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Suffix</label>
                                <Input className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200" placeholder="Suffix" value={bulkSuffix} onChange={e => setBulkSuffix(e.target.value.toUpperCase())} />
                            </div>
                            <div className="col-span-2 space-y-1.5">
                                <label className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Status</label>
                                <Select value={bulkStatus} onValueChange={setBulkStatus}>
                                    <SelectTrigger className="h-9.5 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                                        <SelectValue placeholder="Status" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="Planned">Planned</SelectItem>
                                        <SelectItem value="Not Started">Not Started</SelectItem>
                                        <SelectItem value="Casted">Casted</SelectItem>
                                        <SelectItem value="Yard">Yard</SelectItem>
                                        <SelectItem value="Erected">Erected</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="col-span-2">
                                <button
                                    onClick={handleBuildElements}
                                    className="w-full bg-[#2ecc71] hover:bg-[#27ae60] active:scale-95 transition-all text-white font-medium text-[13px] h-9.5 rounded-sm select-none flex items-center justify-center gap-1"
                                >
                                    Build
                                </button>
                            </div>
                            <div className="col-span-2">
                                <label className="w-full bg-blue-600 hover:bg-blue-700 active:scale-95 transition-all text-white font-medium text-[13px] h-9.5 rounded-sm select-none flex items-center justify-center cursor-pointer gap-1.5">
                                    <Upload className="h-3.5 w-3.5" />
                                    Import PDF
                                    <input type="file" accept=".pdf" className="hidden" onChange={handlePdfImport} />
                                </label>
                            </div>
                        </div>

                        {/* Preview list of built elements */}
                        {builtPreview.length > 0 && (
                            <>
                                <div className="mt-4 p-4 bg-amber-50 dark:bg-amber-950/20 rounded-sm border border-amber-200 dark:border-amber-900/30">
                                    <div className="text-xs font-semibold text-amber-700 dark:text-amber-500 uppercase tracking-wide mb-3">Assign Mix Designs by Element Type</div>
                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                        {Array.from(new Set(builtPreview.map(item => item.type).filter(Boolean))).map(t => (
                                            <div key={t} className="space-y-1.5">
                                                <label className="text-[12px] font-medium text-slate-700 dark:text-slate-300">{t}</label>
                                                <Select value={bulkMixDesigns[t] || ""} onValueChange={v => setBulkMixDesigns(p => ({ ...p, [t]: v }))}>
                                                    <SelectTrigger className="h-8 text-xs bg-white dark:bg-slate-800">
                                                        <SelectValue placeholder="Select Mix Design" />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {CONCRETE_GRADES.map(grade => (
                                                            <SelectItem key={grade} value={grade}>{grade}</SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                <div className="mt-4 p-4 bg-slate-100 dark:bg-slate-800/50 rounded-sm border border-slate-200 dark:border-slate-800">
                                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2 flex justify-between">
                                        <span>Generated Elements Preview ({builtPreview.length} items)</span>
                                        <button onClick={() => setBuiltPreview([])} className="text-red-500 dark:text-red-400 hover:text-red-600 dark:text-red-400 hover:underline cursor-pointer lowercase text-[10px]">clear all</button>
                                    </div>
                                    <div className="flex flex-wrap gap-2 max-h-[300px] overflow-y-auto pt-1">
                                        {builtPreview.map((item, idx) => (
                                            <div key={idx} className="flex flex-col p-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-xs gap-1 min-w-[160px] shadow-sm">
                                                <div className="font-bold flex justify-between items-center mb-1 text-primary mono">
                                                    <span>{item.mark}</span>
                                                    <button onClick={() => {
                                                        setBuiltPreview(prev => prev.filter((_, i) => i !== idx));
                                                    }} className="text-slate-400 hover:text-red-500 dark:text-red-400">
                                                        <X className="h-3 w-3" />
                                                    </button>
                                                </div>
                                                <div className="flex flex-col gap-1.5">
                                                    <select
                                                        value={item.sub_type}
                                                        onChange={e => {
                                                            const val = e.target.value;
                                                            setBuiltPreview(prev => prev.map((p, i) => i === idx ? { ...p, sub_type: val, type: ELEMENT_TYPE_MAPPING[val]?.[0] || p.type } : p));
                                                        }}
                                                        className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] p-1 rounded text-slate-700 dark:text-slate-300"
                                                    >
                                                        <option value="">Select Sub Type</option>
                                                        {SUB_TYPES.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                                                    </select>
                                                    <select
                                                        value={item.type}
                                                        onChange={e => {
                                                            const val = e.target.value;
                                                            setBuiltPreview(prev => prev.map((p, i) => i === idx ? { ...p, type: val } : p));
                                                        }}
                                                        className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] p-1 rounded text-slate-700 dark:text-slate-300"
                                                    >
                                                        <option value="">Select Type</option>
                                                        {(ELEMENT_TYPE_MAPPING[item.sub_type] || ELEMENT_TYPES).map(opt => <option key={opt} value={opt}>{opt}</option>)}
                                                    </select>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </>
                        )}
                    </div>

                    <div className="flex justify-center gap-2.5 border-t border-slate-200 dark:border-slate-800 pt-4 mt-auto shrink-0 bg-background">
                        <button
                            onClick={handleSaveBulkElements}
                            disabled={builtPreview.length === 0}
                            className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium text-[13px] px-6 py-2 rounded-sm select-none"
                        >
                            Save
                        </button>
                        <button
                            onClick={() => { setIsImportOpen(false); setBuiltPreview([]); }}
                            className="bg-[#5c6b73] hover:bg-[#48565e] text-white font-medium text-[13px] px-6 py-2 rounded-sm select-none"
                        >
                            Cancel
                        </button>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}
