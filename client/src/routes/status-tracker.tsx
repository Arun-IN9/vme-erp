import { createFileRoute, Link } from "@tanstack/react-router";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { IfcViewer, normalizeFloorName } from "@/components/viewer/IfcViewer";
import { toast } from "sonner";
import {
  Box as BoxIcon,
  Layers,
  Layers3,
  CheckCircle2,
  Clock,
  Truck,
  HardHat,
  Factory,
  Warehouse,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Sparkles,
  Filter,
  Search,
  ArrowRight,
  Play,
  Pause,
  Compass,
  FileText,
  Check,
  ExternalLink,
  RefreshCw,
  AlertCircle,
  Eye,
  EyeOff,
  Maximize2,
  Calendar,
  Grid,
  Sun,
  Moon,
  Laptop,
  Focus,
  Wand2,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { Camera, VIEWS, basis, bounds, project, toScreen, type Poly, type Vec } from "@/lib/projection";
import type { Box } from "@/lib/engine";
import { fetchProject3DLayout } from "@/lib/project-3d-service";

export const Route = createFileRoute("/status-tracker")({
  head: () => ({ meta: [{ title: "Status Tracker · Precast Production to Erection" }] }),
  component: Page,
});

// Normalized Lifecycle Stages from Factory Production to Site Erection
export type ElementStage =
  | "Planned"
  | "In Production"
  | "Casted"
  | "In Yard"
  | "Dispatched"
  | "Erected";

export const STAGE_META: Record<
  ElementStage,
  {
    label: string;
    shortLabel: string;
    color: string;
    textColor: string;
    bgClass: string;
    borderClass: string;
    description: string;
    icon: typeof Clock;
  }
> = {
  Planned: {
    label: "Planned / Not Started",
    shortLabel: "Planned",
    color: "#64748B", // Slate
    textColor: "text-slate-400",
    bgClass: "bg-slate-500/10",
    borderClass: "border-slate-500/30",
    description: "Design finalized & scheduled in BOM",
    icon: Clock,
  },
  "In Production": {
    label: "In Production",
    shortLabel: "Production",
    color: "#0284C7", // Sky Blue
    textColor: "text-sky-400",
    bgClass: "bg-sky-500/10",
    borderClass: "border-sky-500/30",
    description: "Mould set, rebar cage tied & pouring",
    icon: Factory,
  },
  Casted: {
    label: "Casted",
    shortLabel: "Casted",
    color: "#F59E0B", // Amber Yellow
    textColor: "text-amber-400",
    bgClass: "bg-amber-500/10",
    borderClass: "border-amber-500/30",
    description: "Cast and ready to dispatch",
    icon: Layers,
  },
  "In Yard": {
    label: "In Yard / QC Passed",
    shortLabel: "In Yard",
    color: "#8B5CF6", // Purple
    textColor: "text-purple-400",
    bgClass: "bg-purple-500/10",
    borderClass: "border-purple-500/30",
    description: "Stored in factory yard & QA approved",
    icon: Warehouse,
  },
  Dispatched: {
    label: "Dispatched / Transit",
    shortLabel: "Dispatched",
    color: "#F97316", // Orange
    textColor: "text-orange-400",
    bgClass: "bg-orange-500/10",
    borderClass: "border-orange-500/30",
    description: "Loaded on trailer & en route to site",
    icon: Truck,
  },
  Erected: {
    label: "Erected / Installed",
    shortLabel: "Erected",
    color: "#10B981", // Emerald Green
    textColor: "text-emerald-400",
    bgClass: "bg-emerald-500/10",
    borderClass: "border-emerald-500/30",
    description: "Hoisted by crane, aligned & anchored on site",
    icon: CheckCircle2,
  },
};

export const STAGE_ORDER: ElementStage[] = [
  "Planned",
  "In Production",
  "Casted",
  "In Yard",
  "Dispatched",
  "Erected",
];

export function normalizeStage(status?: string): ElementStage {
  if (!status) return "Planned";
  const s = status.toLowerCase();
  if (s.includes("erect") || s.includes("installed") || s.includes("complete")) return "Erected";
  if (s.includes("dispatch") || s.includes("transit") || s.includes("transport")) return "Dispatched";
  if (s.includes("yard") || s.includes("stock") || s.includes("qc")) return "In Yard";
  if (s.includes("cast") || s.includes("cure") || s.includes("demould")) return "Casted";
  if (s.includes("prod") || s.includes("mould") || s.includes("rebar") || s.includes("pour")) return "In Production";
  return "Planned";
}

export type VisualTheme = "studio" | "blueprint" | "dark";

function Page() {
  const [selectedProject, setSelectedProject] = useState<string>("1112");
  const [viewMode, setViewMode] = useState<"3d" | "2d" | "ifc">("3d");
  const [stageFilter, setStageFilter] = useState<ElementStage | "All">("All");
  const [ghostOthers, setGhostOthers] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedElementMark, setSelectedElementMark] = useState<string | null>(null);
  const [localStatusOverrides, setLocalStatusOverrides] = useState<Record<string, ElementStage>>({});
  const [isUpdatingStatus, setIsUpdatingStatus] = useState<boolean>(false);
  const [selectedFloor, setSelectedFloor] = useState<string>("All");

  // Reset floor filter when changing project
  useEffect(() => {
    setSelectedFloor("All");
  }, [selectedProject]);
  const [visualTheme, setVisualTheme] = useState<VisualTheme>(() => {
    try {
      return (localStorage.getItem("precast:3d_viewer_theme") as VisualTheme) || "studio";
    } catch {
      return "studio";
    }
  });

  const handleThemeChange = (newTheme: VisualTheme) => {
    setVisualTheme(newTheme);
    try {
      localStorage.setItem("precast:3d_viewer_theme", newTheme);
    } catch {}
  };

  // Scroll to selected element in the list automatically
  useEffect(() => {
    if (selectedElementMark) {
      const elNode = document.getElementById(`tracker-el-${selectedElementMark}`);
      if (elNode) {
        elNode.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
  }, [selectedElementMark]);

  // 1. Fetch real projects from Supabase & LocalStorage
  const { data: projects = [], refetch: refetchProjects } = useQuery({
    queryKey: ["project_master_list_all"],
    queryFn: async () => {
      const list: Array<{ id: string; project_code: string; project_name: string }> = [];

      try {
        const { data, error } = await supabase
          .from("project_master")
          .select("id, project_code, project_name")
          .order("created_at", { ascending: false });
        if (!error && data) {
          data.forEach(p => {
            if (p.project_code && !list.some(x => x.project_code === p.project_code)) {
              list.push({ id: p.id, project_code: p.project_code, project_name: p.project_name || p.project_code });
            }
          });
        }
      } catch (e) {
        console.warn("Supabase project_master notice:", e);
      }

      // Also discover projects with elements or 3D layouts in Supabase
      try {
        const { data: elProj } = await (supabase as any)
          .from("project_elements")
          .select("project_code")
          .limit(200);
        if (elProj && Array.isArray(elProj)) {
          elProj.forEach((p: any) => {
            const code = (p.project_code || "").trim();
            if (code && !list.some(x => x.project_code.toUpperCase() === code.toUpperCase())) {
              list.push({ id: code, project_code: code, project_name: code });
            }
          });
        }
      } catch {}

      if (list.length === 0) {
        list.push({ id: "1112", project_code: "1112", project_name: "Tank 25KL" });
      }

      return list;
    },
  });

  useEffect(() => {
    if (projects.length > 0 && (!selectedProject || !projects.some(p => p.project_code === selectedProject))) {
      setSelectedProject(projects[0]!.project_code);
    }
  }, [projects, selectedProject]);

  // 2. Fetch real elements for selected project
  const { data: elements = [], refetch: refetchElements } = useQuery({
    queryKey: ["project_elements_tracker", selectedProject],
    staleTime: 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      let combined: any[] = [];
      const selUpper = (selectedProject || "").trim().toUpperCase();

      // 1. Supabase Fetch
      try {
        let query = supabase.from("project_elements" as any).select("*");
        if (selectedProject !== "all") {
          query = query.eq("project_code", selectedProject);
        } else {
          query = query.limit(1000);
        }
        const { data, error } = await query;
        if (!error && data && Array.isArray(data)) {
          combined = [...data];
        }
      } catch (err) {
        console.warn("Supabase fetch notice:", err);
      }

      return combined.filter((e: any) => e.mark !== "__LAYOUT_3D__");
    },
  });

  const currentProject = useMemo(() => {
    return projects.find(
      (p: any) => p.project_code === selectedProject || p.id === selectedProject
    );
  }, [projects, selectedProject]);
  const currentProjectName = currentProject?.project_name || selectedProject;

  // 2.5 Query 3D layout from Database (Supabase project_3d_layouts table + Backend REST server storage)
  const { data: dbModel3d, refetch: refetchDbModel } = useQuery({
    queryKey: ["project_3d_layout_db", selectedProject, currentProjectName],
    queryFn: async () => {
      if (!selectedProject || selectedProject === "all") return null;
      return await fetchProject3DLayout(selectedProject, currentProjectName);
    },
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  // Real-time synchronization when 3D layouts are updated or saved into database
  useEffect(() => {
    const handle3DUpdate = (e: any) => {
      const pCode = e?.detail?.project_code;
      if (!pCode || pCode === selectedProject || pCode.toUpperCase() === (selectedProject || "").toUpperCase()) {
        refetchDbModel();
      }
    };
    window.addEventListener("precast:project_3d_updated", handle3DUpdate);

    // Supabase realtime channel on project_3d_layouts and project_elements tables
    const channel = supabase
      .channel("project-3d-layouts-realtime")
      .on(
        "postgres_changes" as any,
        { event: "*", schema: "public", table: "project_3d_layouts" },
        (payload: any) => {
          const rec: any = payload?.new;
          if (
            rec?.project_code === selectedProject ||
            (selectedProject && rec?.project_code?.toUpperCase() === selectedProject.toUpperCase()) ||
            rec?.project_name === currentProjectName
          ) {
            refetchDbModel();
          }
        }
      )
      .on(
        "postgres_changes" as any,
        { event: "*", schema: "public", table: "project_elements" },
        (payload: any) => {
          const rec: any = payload?.new;
          if (rec?.mark === "__LAYOUT_3D__") {
            refetchDbModel();
          }
        }
      )
      .subscribe();

    return () => {
      window.removeEventListener("precast:project_3d_updated", handle3DUpdate);
      supabase.removeChannel(channel);
    };
  }, [selectedProject, currentProjectName, refetchDbModel]);

  // Helper to identify if a project is a civil/building project (Revit IFC / 2D) vs an ERP Configurator product (Compound Wall, Tank, Drain)
  // Helper to identify if a project is a civil/building project vs an ERP Configurator product (Compound Wall, Tank, Drain)
  const getProjectCategory = useCallback((code: string, name: string, elementsList: any[] = []): "building" | "wall" | "drain" | "tank" | "toilet" | "other" => {
    const cLower = (code || "").toLowerCase().trim();
    const nLower = (name || "").toLowerCase().trim();

    // 1. FIRST PRIORITY: Inspect the actual elements loaded in the project
    if (elementsList && elementsList.length > 0) {
      let wallScore = 0;
      let drainScore = 0;
      let tankScore = 0;
      let toiletScore = 0;

      for (const el of elementsList) {
        const m = (el.mark || "").toUpperCase();
        const n = (el.name || "").toUpperCase();
        const t = (el.type || "").toUpperCase();
        const sub = (el.sub_type || "").toUpperCase();
        const combined = `${m} ${n} ${t} ${sub}`;

        if (
          m.includes("CW-") || m.includes("PF-") || m.includes("BAY") ||
          combined.includes("POST") || combined.includes("COLUMN") || combined.includes("COPING") ||
          combined.includes("PLINTH") || combined.includes("SOCKET") || combined.includes("FOOTING") ||
          combined.includes("WALL") || combined.includes("PLANK") || combined.includes("FENCE")
        ) {
          wallScore++;
        }

        if (
          m.includes("UD-") || combined.includes("DRAIN") || combined.includes("TROUGH") ||
          combined.includes("CHANNEL") || combined.includes("GRATE") || combined.includes("CULVERT")
        ) {
          drainScore++;
        }

        if (
          m.includes("PW-") || combined.includes("TANK") || combined.includes("SUMP") ||
          combined.includes("RESERVOIR") || combined.includes("MANHOLE") || combined.includes("25KL") ||
          combined.includes("10KL")
        ) {
          tankScore++;
        }

        if (
          m.includes("PTC-") || combined.includes("TOILET") || combined.includes("CUBICLE") ||
          combined.includes("LINTEL") || combined.includes("PARTITION")
        ) {
          toiletScore++;
        }
      }

      if (wallScore > 0 && wallScore >= drainScore && wallScore >= tankScore && wallScore >= toiletScore) {
        return "wall";
      }
      if (drainScore > 0 && drainScore >= wallScore && drainScore >= tankScore && drainScore >= toiletScore) {
        return "drain";
      }
      if (tankScore > 0 && tankScore >= wallScore && tankScore >= drainScore && tankScore >= toiletScore) {
        return "tank";
      }
      if (toiletScore > 0) {
        return "toilet";
      }
    }

    // 2. SECOND PRIORITY: Check project name & code keywords
    if (
      nLower.includes("compound wall") ||
      nLower.includes("boundary wall") ||
      nLower.includes("wall") ||
      cLower.includes("wall") ||
      cLower.includes("cpw") ||
      cLower.includes("cw")
    ) {
      return "wall";
    }

    if (
      nLower.includes("tank") ||
      nLower.includes("sump") ||
      nLower.includes("kl") ||
      nLower.includes("litres") ||
      cLower.includes("tank") ||
      cLower === "pr-2602" ||
      cLower === "pr-2603" ||
      cLower === "1112"
    ) {
      return "tank";
    }

    if (
      nLower.includes("drain") ||
      nLower.includes("trough") ||
      nLower.includes("channel") ||
      cLower.includes("drain") ||
      cLower.includes("ud")
    ) {
      return "drain";
    }

    if (
      nLower.includes("toilet") ||
      nLower.includes("cubicle") ||
      cLower.includes("toilet") ||
      cLower.includes("ptc")
    ) {
      return "toilet";
    }

    // Civil & building projects (imported from Revit IFC or 2D): ONLY if explicitly named Apollo, Hostel, Building, etc.
    if (
      cLower === "apollo" ||
      nLower.includes("apollo") ||
      nLower.includes("hostel") ||
      nLower.includes("building") ||
      nLower.includes("tower") ||
      nLower.includes("villa") ||
      nLower.includes("hospital")
    ) {
      return "building";
    }

    return "other";
  }, []);

  // 3. Load 3D model geometry from Configurator if authentic 3D model exists for this project
  const rawModel3d = useMemo(() => {
    if (!selectedProject || selectedProject === "all") return null;
    const selUpper = selectedProject.trim().toUpperCase();
    const nameLower = (currentProjectName || "").trim().toLowerCase();

    const isValidModel = (parsed: any) => {
      return parsed && Array.isArray(parsed.boxes) && parsed.boxes.length > 0;
    };

    const cat = getProjectCategory(selectedProject, currentProjectName, elements);

    const isModelMatchingProject = (m: any) => {
      if (!isValidModel(m)) return false;
      const mCode = (m.project_code || "").trim().toUpperCase();
      const mName = (m.project_name || "").trim().toLowerCase();
      const codeMatch = mCode === selUpper;
      const nameMatch = nameLower && (mName === nameLower || mName.includes(nameLower) || nameLower.includes(mName));
      if (!codeMatch && !nameMatch) return false;

      // Reject category mismatch (e.g. wall model assigned to a tank, drain, or civil building project)
      if (cat === "tank" && m.product_key && m.product_key !== "tank") return false;
      if (cat === "drain" && m.product_key && m.product_key !== "drain") return false;
      if (cat === "toilet" && m.product_key && m.product_key !== "toilet") return false;
      if (cat === "building") return false;

      // Reject auto-generated compound walls with baysConfig if project is not a wall
      if (m.inputs?.baysConfig && cat !== "wall") return false;

      return true;
    };

    // 1. Direct Database model from Supabase / REST Server
    if (dbModel3d && isModelMatchingProject(dbModel3d)) {
      return {
        ...dbModel3d,
        project_code: selectedProject,
        product_name: dbModel3d.product_name || currentProjectName || "Precast 3D Model",
      };
    }

    // No random fallbacks (no active, no latest, no generic wall generators).
    // If no authentic 3D model exists for this project, return null.
    return null;
  }, [selectedProject, currentProjectName, dbModel3d, elements, getProjectCategory]);

  // Tag boxes with element marks matching real project elements accurately
  const model3d = useMemo(() => {
    if (!rawModel3d || !rawModel3d.boxes) return null;

    const taggedBoxes = rawModel3d.boxes.map((box: Box, bIdx: number) => {
      const gLower = (box.group || "").toLowerCase();
      const existingMark = (box as any).element_mark;

      // 1. If box already has an element_mark that exists in elements, keep that exact element!
      let matched = existingMark
        ? elements.find((el: any) => el.mark === existingMark || el.mark?.toUpperCase() === existingMark.toUpperCase())
        : null;

      // 2. Otherwise match by type, name, group, or index
      if (!matched && elements.length > 0) {
        matched = elements.find((el: any) => {
          const eName = (el.name || "").toLowerCase();
          const eType = (el.type || "").toLowerCase();
          const eMark = (el.mark || "").toLowerCase();

          const isPost = (gLower.includes("post") || gLower.includes("col")) && (eType.includes("column") || eName.includes("post") || eName.includes("column") || eMark.includes("col") || eMark.includes("post"));
          const isPanel = (gLower.includes("panel") || gLower.includes("bay") || gLower.includes("plank") || gLower.includes("pw-")) && (eType.includes("slab") || eName.includes("panel") || eName.includes("plank") || eType.includes("wall") || eMark.includes("pnl") || eMark.includes("bay"));
          const isFooting = (gLower.includes("footing") || gLower.startsWith("pf-")) && (eType.includes("footing") || eName.includes("footing") || eMark.includes("ftg") || eMark.includes("pf"));
          const isCoping = gLower.includes("coping") && (eType.includes("coping") || eName.includes("coping") || eMark.includes("cop"));
          const isDrainTrough = (gLower.includes("u channel") || gLower.includes("trough") || gLower.includes("ud-")) && (eType.includes("drain") || eName.includes("trough") || eMark.includes("ud"));
          const isCover = (gLower.includes("cover") || gLower.includes("ss-01")) && (eType.includes("cover") || eName.includes("cover"));
          const isRoof = (gLower.includes("roof") || gLower.includes("ss-02")) && (eType.includes("roof") || eName.includes("roof") || eType.includes("slab"));

          const matchKind = isPost || isPanel || isFooting || isCoping || isDrainTrough || isCover || isRoof || gLower === eType || gLower === eName;
          if (!matchKind) return false;

          if (box.item !== undefined) {
            const itemNum = box.item + 1;
            const padded = String(itemNum).padStart(2, "0");
            return el.mark.endsWith(`-${padded}`) || el.mark.endsWith(`-${itemNum}`);
          }
          return true;
        });

        // If not matched by index, assign elements of matching type sequentially
        if (!matched) {
          const typeMatches = elements.filter((el: any) => {
            const eName = (el.name || "").toLowerCase();
            const eType = (el.type || "").toLowerCase();
            const eMark = (el.mark || "").toLowerCase();
            if (gLower.includes("post") || gLower.includes("col")) return eType.includes("column") || eName.includes("post") || eMark.includes("col");
            if (gLower.includes("panel") || gLower.includes("bay")) return eType.includes("slab") || eName.includes("panel") || eMark.includes("pnl");
            if (gLower.includes("footing")) return eType.includes("footing") || eName.includes("footing") || eMark.includes("ftg");
            return false;
          });
          if (typeMatches.length > 0) {
            matched = typeMatches[bIdx % typeMatches.length];
          }
        }
      }

      const finalMark = matched?.mark || existingMark || `${selectedProject}-${box.group || "EL"}-${(box.item ?? bIdx) + 1}`;
      const finalName = matched?.name || (box as any).element_name || `${box.group || "Element"} Unit ${(box.item ?? bIdx) + 1}`;
      const finalType = matched?.type || (box as any).element_type || box.group || "Precast Element";

      return {
        ...box,
        element_mark: finalMark,
        element_id: matched?.id || (box as any).element_id || `el-${selectedProject}-${finalMark}`,
        element_name: finalName,
        element_type: finalType,
      };
    });

    return {
      ...rawModel3d,
      boxes: taggedBoxes,
    };
  }, [rawModel3d, elements, selectedProject]);

  // Real-time Supabase sync
  useEffect(() => {
    const channel = supabase
      .channel("status-tracker-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "project_elements" },
        () => {
          refetchElements();
        }
      )
      .subscribe();

    const handleStorage = () => refetchElements();
    window.addEventListener("storage", handleStorage);
    window.addEventListener("precast:project_elements_updated", handleStorage);
    window.addEventListener("precast:project_3d_updated", handleStorage);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("precast:project_elements_updated", handleStorage);
      window.removeEventListener("precast:project_3d_updated", handleStorage);
    };
  }, [refetchElements]);

  // Status Change Handler with instant optimistic update
  const handleStatusChange = async (elementId: string, mark: string, newStage: ElementStage) => {
    setIsUpdatingStatus(true);

    setLocalStatusOverrides(prev => ({
      ...prev,
      [mark]: newStage,
      [elementId]: newStage,
    }));

    try {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(elementId || ""));
      const q = (supabase as any).from("project_elements").update({ status: newStage });
      if (isUuid) {
        await q.or(`id.eq.${elementId},mark.eq.${mark}`);
      } else {
        await q.eq("mark", mark);
      }
    } catch (err) {
      console.warn("Supabase update notice:", err);
    }

    toast.success(`✓ Element ${mark} updated to "${STAGE_META[newStage].label}"`, {
      description: `3D model color shifted instantly.`,
      duration: 3500,
    });

    setIsUpdatingStatus(false);
    refetchElements();
  };

  // Build element status lookup map
  const elementStatusMap = useMemo(() => {
    const map = new Map<string, ElementStage>();
    elements.forEach((el: any) => {
      const overridden = localStatusOverrides[el.mark] || localStatusOverrides[el.id];
      const stage = overridden || normalizeStage(el.status);
      map.set(el.mark, stage);
      if (el.id) map.set(el.id, stage);
    });

    if (model3d?.boxes) {
      model3d.boxes.forEach((b: any) => {
        if (b.element_mark && !map.has(b.element_mark)) {
          const overridden = localStatusOverrides[b.element_mark];
          map.set(b.element_mark, overridden || "Planned");
        }
      });
    }

    return map;
  }, [elements, localStatusOverrides, model3d]);

  const has3dModel = !!(model3d && model3d.boxes && model3d.boxes.length > 0);

  // Consolidated clean project elements list:
  const projectElementsList = useMemo(() => {
    let list: any[] = [];
    if (elements.length > 0) {
      list = [...elements];
    } else if (has3dModel && model3d?.boxes) {
      list = model3d.boxes.map((b: any) => ({
        id: b.element_id || `el-${selectedProject}-${b.element_mark || b.group}`,
        mark: b.element_mark || (b.group ? `${selectedProject}-${b.group}` : `${selectedProject}-EL`),
        name: b.element_name || b.group || "Precast Element",
        type: b.element_type || b.group || "Precast Unit",
        status: elementStatusMap.get(b.element_mark) || "Planned",
        length: b.w,
        width: b.d,
        height: b.h,
      }));
    }
    return list;
  }, [elements, has3dModel, model3d, elementStatusMap, selectedProject]);

  // Quick Demo Progression Pipeline Action (sets sample stages across bays)
  const applySampleProgressPipeline = () => {
    const targetMarks: string[] = [];
    if (projectElementsList.length > 0) {
      projectElementsList.forEach((el: any) => targetMarks.push(el.mark));
    }

    if (targetMarks.length === 0) {
      toast.info("No elements available in this project to apply sample progress.");
      return;
    }

    const newOverrides: Record<string, ElementStage> = {};
    targetMarks.forEach((mark, idx) => {
      const stageIdx = idx % STAGE_ORDER.length;
      const stage = STAGE_ORDER[stageIdx]!;
      newOverrides[mark] = stage;
    });

    setLocalStatusOverrides(prev => ({ ...prev, ...newOverrides }));
    toast.success("Applied multi-colored lifecycle pipeline sample!", {
      description: "Now viewing elements across Planned, Production, Casted, Yard, Dispatched & Erected.",
      duration: 5000,
    });
  };

  // Unique floors available in this project (normalized without SSL/FFL technical jargon)
  const uniqueFloors = useMemo(() => {
    const floorsSet = new Set<string>();
    projectElementsList.forEach((e: any) => {
      if (e.floor) {
        const norm = normalizeFloorName(e.floor);
        if (norm && norm !== "All") floorsSet.add(norm);
      }
      const m = (e.mark || "").toUpperCase();
      const match = m.match(/-(\d+F|GF)-/);
      if (match) {
        floorsSet.add(match[1]);
      }
    });

    const FLOOR_ORDER = ["GF", "1F", "2F", "3F", "4F", "5F", "6F", "7F", "Terrace / Roof"];
    const sorted = Array.from(floorsSet).sort((a, b) => {
      const iA = FLOOR_ORDER.indexOf(a);
      const iB = FLOOR_ORDER.indexOf(b);
      if (iA !== -1 && iB !== -1) return iA - iB;
      if (iA !== -1) return -1;
      if (iB !== -1) return 1;
      return a.localeCompare(b);
    });

    return ["All", ...sorted];
  }, [projectElementsList]);

  // Floor matching helper for element marks & metadata
  const matchesFloor = useCallback((el: any, floor: string): boolean => {
    if (!floor || floor === "All") return true;
    const sel = normalizeFloorName(floor).toUpperCase();

    if (el.floor) {
      const elNorm = normalizeFloorName(el.floor).toUpperCase();
      if (elNorm === sel) return true;
    }

    const mark = (el.mark || "").toUpperCase();
    const match = mark.match(/-(\d+F|GF)-/);
    if (match && match[1] === sel) return true;

    if (mark.includes(`-${sel}-`) || mark.startsWith(`${sel}-`) || mark.includes(`_${sel}_`)) {
      return true;
    }

    return false;
  }, []);

  // Elements belonging to the active floor
  const activeFloorElements = useMemo(() => {
    if (selectedFloor === "All") return projectElementsList;
    return projectElementsList.filter((el: any) => matchesFloor(el, selectedFloor));
  }, [projectElementsList, selectedFloor, matchesFloor]);

  // Stage counts for quick KPI pills (calculated from activeFloorElements)
  const stageCounts = useMemo(() => {
    const counts: Record<ElementStage, number> = {
      Planned: 0,
      "In Production": 0,
      Casted: 0,
      "In Yard": 0,
      Dispatched: 0,
      Erected: 0,
    };

    activeFloorElements.forEach((el: any) => {
      const st = elementStatusMap.get(el.mark) || normalizeStage(el.status);
      counts[st] = (counts[st] || 0) + 1;
    });

    return counts;
  }, [activeFloorElements, elementStatusMap]);

  const totalElementsCount = activeFloorElements.length;
  const erectedCount = stageCounts.Erected || 0;
  const erectionPercentage =
    totalElementsCount > 0 ? Math.round((erectedCount / totalElementsCount) * 100) : 0;

  // Auto-scroll element into view in the right-side list when selected in 3D
  useEffect(() => {
    if (selectedElementMark) {
      const el = document.getElementById(`tracker-el-${selectedElementMark}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
  }, [selectedElementMark]);

  // Filtered elements for list (filtered by selectedFloor, stageFilter, and search query)
  const filteredElements = useMemo(() => {
    return activeFloorElements.filter((el: any) => {
      const st = elementStatusMap.get(el.mark) || normalizeStage(el.status);
      if (stageFilter !== "All" && st !== stageFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const mark = (el.mark || "").toLowerCase();
        const name = (el.name || "").toLowerCase();
        const type = (el.type || "").toLowerCase();
        if (!mark.includes(q) && !name.includes(q) && !type.includes(q)) return false;
      }
      return true;
    });
  }, [activeFloorElements, elementStatusMap, stageFilter, searchQuery]);

  return (
    <div className="flex flex-col min-h-screen bg-background">
      <div className="flex-1 p-3 lg:p-3.5 space-y-2">
        {/* Top Control Bar: View Mode Switcher, Project Selector, Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-card border border-border px-3 py-1.5 rounded-lg text-xs shadow-2xs">
          {/* Left: View Mode Switcher */}
          <div className="flex items-center bg-muted/70 p-0.5 rounded-md border border-border">
            <button
              onClick={() => setViewMode("3d")}
              className={cn(
                "flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded transition-all cursor-pointer",
                viewMode === "3d"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
            >
              <BoxIcon className="size-3.5" />
              <span>3D Visualizer</span>
              {has3dModel ? (
                <span className="size-1.5 rounded-full bg-emerald-400 ml-0.5" title="Configurator 3D model active" />
              ) : (
                <span className="text-[9.5px] opacity-60 ml-0.5 font-normal">(No 3D)</span>
              )}
            </button>
            <button
              onClick={() => setViewMode("2d")}
              className={cn(
                "flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded transition-all cursor-pointer",
                viewMode === "2d"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
            >
              <Grid className="size-3.5" />
              <span>2D Plan Layout</span>
              {projectElementsList.length > 0 && (
                <span className="font-mono text-[9.5px] opacity-80 ml-0.5">({projectElementsList.length})</span>
              )}
            </button>
            <button
              onClick={() => setViewMode("ifc")}
              className={cn(
                "flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded transition-all cursor-pointer",
                viewMode === "ifc"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
            >
              <HardHat className="size-3.5" />
              <span>IFC BIM File</span>
            </button>
          </div>

          {/* Right: Project Dropdown + Floor Filter + Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-muted-foreground hidden sm:inline">Project:</span>
              <Select value={selectedProject} onValueChange={setSelectedProject}>
                <SelectTrigger className="w-[200px] sm:w-[260px] h-8 text-xs font-medium bg-background">
                  <SelectValue placeholder="Select a project" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Projects Combined</SelectItem>
                  {projects.map(p => {
                    const cleanName = p.project_name?.startsWith(`${p.project_code} · `)
                      ? p.project_name.slice(p.project_code.length + 3)
                      : p.project_name?.startsWith(`${p.project_code} - `)
                      ? p.project_name.slice(p.project_code.length + 3)
                      : p.project_name;
                    return (
                      <SelectItem key={p.project_code || p.id} value={p.project_code || p.id}>
                        <span className="font-mono font-bold">{p.project_code}</span> · {cleanName}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            {/* Floor Filter Selector (Active for multi-floor projects) */}
            {uniqueFloors.length > 2 && (
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-medium text-muted-foreground hidden sm:inline">Floor:</span>
                <Select value={selectedFloor} onValueChange={setSelectedFloor}>
                  <SelectTrigger className="w-[110px] sm:w-[130px] h-8 text-xs font-medium bg-background">
                    <SelectValue placeholder="All Floors" />
                  </SelectTrigger>
                  <SelectContent>
                    {uniqueFloors.map(f => (
                      <SelectItem key={f} value={f}>
                        {f === "All" ? "All Floors" : `Floor: ${f}`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Demo Multi-Color Progress Button */}
            <Button
              variant="outline"
              size="sm"
              className="h-8 px-2.5 text-xs gap-1.5 cursor-pointer border-primary/30 text-primary hover:bg-primary/10"
              onClick={applySampleProgressPipeline}
              title="Apply sample lifecycle progress to see elements in all stage colors"
            >
              <Wand2 className="size-3.5" />
              <span className="hidden md:inline">Demo Colors</span>
            </Button>

            {/* Sync Button */}
            <Button
              variant="outline"
              size="sm"
              className="h-8 px-2.5 text-xs gap-1.5 cursor-pointer"
              onClick={() => {
                refetchProjects();
                refetchElements();
                toast.success("Synchronized with ERP & project master!");
              }}
            >
              <RefreshCw className="size-3.5" />
              <span className="hidden sm:inline">Sync</span>
            </Button>
          </div>
        </div>

        {/* Streamlined Lifecycle Status & Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-card border border-border px-3 py-1.5 rounded-lg text-xs shadow-2xs">
          <div className="flex flex-wrap items-center gap-2">
            {/* Total Precast Metrics in text */}
            <div className="flex items-center gap-1.5 font-mono text-xs pr-2.5 border-r border-border/80">
              <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider font-sans">
                Total{selectedFloor !== "All" ? ` (${selectedFloor})` : ""}:
              </span>
              <span className="font-bold text-foreground">{totalElementsCount}</span>
              <span className="text-[11px] text-muted-foreground">units</span>
              {selectedFloor !== "All" && (
                <span className="text-[10px] text-muted-foreground">/ {projectElementsList.length} total</span>
              )}
              <span className="text-muted-foreground/40 font-normal">·</span>
              <span className="font-bold text-emerald-500">{erectionPercentage}%</span>
              <span className="text-[11px] text-muted-foreground">erected</span>
            </div>

            {/* Stage Filter Buttons */}
            <div className="flex flex-wrap items-center gap-1">
              <span className="font-mono text-[10px] text-muted-foreground uppercase font-bold tracking-wider mr-0.5">
                Stage:
              </span>
              <button
                onClick={() => setStageFilter("All")}
                className={cn(
                  "px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer",
                  stageFilter === "All"
                    ? "bg-foreground text-background font-bold shadow-xs"
                    : "bg-background/80 hover:bg-background text-muted-foreground border border-border"
                )}
              >
                All Stages ({totalElementsCount})
              </button>
              {STAGE_ORDER.map(s => {
                const count = stageCounts[s] || 0;
                const pct = totalElementsCount > 0 ? Math.round((count / totalElementsCount) * 100) : 0;
                const isSelected = stageFilter === s;
                const meta = STAGE_META[s];

                return (
                  <button
                    key={s}
                    onClick={() => setStageFilter(isSelected ? "All" : s)}
                    className={cn(
                      "px-2 py-0.5 rounded text-[11px] font-medium transition-colors flex items-center gap-1 cursor-pointer",
                      isSelected
                        ? "shadow-xs text-foreground font-bold"
                        : "bg-background/80 hover:bg-background text-muted-foreground border border-border"
                    )}
                    style={
                      isSelected
                        ? {
                            backgroundColor: `color-mix(in srgb, ${meta.color} 22%, var(--background))`,
                            borderColor: meta.color,
                          }
                        : {}
                    }
                  >
                    <span className="size-2 rounded-full shrink-0" style={{ backgroundColor: meta.color }} />
                    <span>{meta.shortLabel}</span>
                    <span className="font-mono text-[10px] tabular-nums font-semibold" style={{ color: isSelected ? meta.color : undefined }}>
                      ({count}
                      <span className="opacity-60 text-[9px] ml-0.5 font-normal">· {pct}%</span>)
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Controls: X-Ray Ghost & Reset */}
          <div className="flex items-center gap-2.5 ml-auto">
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none hover:text-foreground transition-colors">
              <input
                type="checkbox"
                checked={ghostOthers}
                onChange={e => setGhostOthers(e.target.checked)}
                className="size-3.5 rounded border-border accent-primary cursor-pointer"
              />
              <span className="text-[11px]">X-Ray Ghost Non-Active</span>
            </label>
            {stageFilter !== "All" && (
              <Button
                variant="ghost"
                size="sm"
                className="h-5 text-[10px] px-1.5 text-primary hover:underline cursor-pointer"
                onClick={() => setStageFilter("All")}
              >
                Reset Filter
              </Button>
            )}
          </div>
        </div>

        {/* Main View Area: 3D Visualizer / 2D Layout / IFC */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
          {/* Left Canvas Panel */}
          <div className="lg:col-span-8 xl:col-span-9 bg-card border border-border rounded-xl shadow-xs overflow-hidden flex flex-col h-[calc(100vh-175px)] min-h-[580px] relative">
            {viewMode === "3d" && (
              has3dModel ? (
                <Interactive3DVisualizer
                  boxes={model3d?.boxes || []}
                  elementStatusMap={elementStatusMap}
                  stageFilter={stageFilter}
                  ghostOthers={ghostOthers}
                  selectedElementMark={selectedElementMark}
                  onSelectElement={mark => setSelectedElementMark(mark)}
                  productTitle={model3d?.product_name || `Project ${selectedProject} Precast Layout`}
                  visualTheme={visualTheme}
                  onThemeChange={handleThemeChange}
                />
              ) : (
                <No3DModelView
                  selectedProject={selectedProject}
                  projectName={currentProjectName}
                  elementsCount={projectElementsList.length}
                  onSwitchTo2D={() => setViewMode("2d")}
                  onSwitchToIfc={() => setViewMode("ifc")}
                />
              )
            )}

            {viewMode === "2d" && (
              <PlanLayoutTracker
                elements={filteredElements}
                elementStatusMap={elementStatusMap}
                stageFilter={stageFilter}
                selectedElementMark={selectedElementMark}
                onSelectElement={mark => setSelectedElementMark(mark)}
              />
            )}

            {viewMode === "ifc" && (
              <div className="relative w-full h-full">
                <IfcViewer
                  projectId={selectedProject}
                  elements={projectElementsList}
                  viewMode="3d"
                  selectedFloor={selectedFloor}
                  onFloorChange={setSelectedFloor}
                  onStatusChange={async (elId, status) => {
                    const el = projectElementsList.find((e: any) => e.id === elId);
                    if (el) handleStatusChange(elId, el.mark, normalizeStage(status));
                  }}
                />
              </div>
            )}
          </div>

          {/* Right Elements Explorer Panel (Full Height - Lifecycle Inspector Removed) */}
          <div className="lg:col-span-4 xl:col-span-3">
            <div className="rounded-xl border border-border bg-card p-3 shadow-xs flex flex-col h-[calc(100vh-175px)] min-h-[580px]">
              <div className="flex items-center justify-between pb-2 border-b border-border">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-mono text-xs font-bold uppercase tracking-wider truncate">
                    Project Elements ({filteredElements.length})
                  </span>
                  {selectedFloor !== "All" && (
                    <Badge variant="outline" className="text-[10px] h-5 px-1.5 font-mono bg-primary/10 text-primary border-primary/30">
                      {selectedFloor}
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {selectedFloor !== "All" && (
                    <button
                      onClick={() => setSelectedFloor("All")}
                      className="text-[10px] text-primary hover:underline font-mono cursor-pointer"
                      title="Show elements from all floors"
                    >
                      All Floors
                    </button>
                  )}
                  <span className="text-[10px] text-muted-foreground font-mono">
                    {stageFilter !== "All" ? `${stageFilter} only` : ""}
                  </span>
                </div>
              </div>

              {/* Search Box */}
              <div className="relative my-2">
                <Search className="absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Filter by Mark or Name..."
                  className="h-8 pl-8 text-xs bg-muted/40"
                />
              </div>

              {/* Elements List */}
              <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 text-xs">
                {filteredElements.length === 0 ? (
                  <p className="py-8 text-center text-xs text-muted-foreground">No matching elements found.</p>
                ) : (
                  filteredElements.map((el: any, i: number) => {
                    const st = elementStatusMap.get(el.mark) || normalizeStage(el.status);
                    const meta = STAGE_META[st];
                    const isSelected = selectedElementMark === el.mark;

                    return (
                      <div
                        key={el.mark || el.id || i}
                        id={`tracker-el-${el.mark}`}
                        onClick={() => setSelectedElementMark(el.mark === selectedElementMark ? null : el.mark)}
                        className={cn(
                          "flex items-center justify-between p-2 rounded-lg border transition-all cursor-pointer scroll-mt-2 gap-2",
                          isSelected
                            ? "border-primary bg-primary/20 shadow-sm ring-2 ring-primary/60 font-medium"
                            : "border-border/70 hover:border-border hover:bg-muted/40"
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-foreground truncate">{el.mark}</span>
                            <span
                              className="size-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: meta.color }}
                            />
                            {isSelected && (
                              <span className="text-[9px] text-primary font-bold px-1 py-0.2 bg-primary/15 rounded">
                                Selected
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-muted-foreground truncate">{el.name || el.type}</p>
                        </div>

                        {/* Direct Stage Update Dropdown Pill */}
                        <div onClick={e => e.stopPropagation()}>
                          <Select
                            value={st}
                            disabled={isUpdatingStatus}
                            onValueChange={(newStage: ElementStage) => handleStatusChange(el.id, el.mark, newStage)}
                          >
                            <SelectTrigger
                              className="h-6 px-1.5 py-0 text-[10px] font-mono font-bold uppercase rounded border shrink-0 w-auto gap-1 cursor-pointer"
                              style={{
                                backgroundColor: `color-mix(in srgb, ${meta.color} 18%, transparent)`,
                                color: meta.color,
                                borderColor: meta.color,
                              }}
                            >
                              <span>{meta.shortLabel}</span>
                            </SelectTrigger>
                            <SelectContent align="end" className="text-xs">
                              {STAGE_ORDER.map(stageOption => {
                                const sm = STAGE_META[stageOption];
                                return (
                                  <SelectItem key={stageOption} value={stageOption} className="text-xs cursor-pointer">
                                    <span className="inline-block size-2 rounded-full mr-1.5" style={{ backgroundColor: sm.color }} />
                                    {sm.label}
                                  </SelectItem>
                                );
                              })}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// -------------------------------------------------------------
// Interactive 3D Visualizer with Real Angled Alignment & 3D Axes
// -------------------------------------------------------------
function Interactive3DVisualizer({
  boxes,
  elementStatusMap,
  stageFilter,
  ghostOthers,
  selectedElementMark,
  onSelectElement,
  productTitle,
  visualTheme,
  onThemeChange,
}: {
  boxes: Box[];
  elementStatusMap: Map<string, ElementStage>;
  stageFilter: ElementStage | "All";
  ghostOthers: boolean;
  selectedElementMark: string | null;
  onSelectElement: (mark: string) => void;
  productTitle: string;
  visualTheme: VisualTheme;
  onThemeChange: (theme: VisualTheme) => void;
}) {
  // Use exact VIEWS.ISO camera as default (matching Configurator 3D model)
  const [cam, setCam] = useState<Camera>(VIEWS.ISO);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hoveredBox, setHoveredBox] = useState<Box | null>(null);
  const [isAutoOrbit, setIsAutoOrbit] = useState(false);
  const dragRef = useRef<{ x: number; y: number; shift: boolean } | null>(null);
  const animationRef = useRef<number | null>(null);

  // Auto-Orbit animation
  useEffect(() => {
    if (!isAutoOrbit) {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
      return;
    }

    const orbitLoop = () => {
      setCam(c => ({ ...c, az: (c.az + 0.35) % 360 }));
      animationRef.current = requestAnimationFrame(orbitLoop);
    };
    animationRef.current = requestAnimationFrame(orbitLoop);

    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [isAutoOrbit]);

  // Project 3D boxes with their real 3D corners intact!
  const polys = useMemo(() => {
    if (!boxes || boxes.length === 0) return [];
    return project(boxes, cam);
  }, [boxes, cam]);

  // Compute frame bounds
  const frame = useMemo(() => {
    if (!polys || polys.length === 0) return { x: 0, y: 0, w: 100, h: 100 };
    return bounds(polys);
  }, [polys]);

  const pad = Math.max(frame.w, frame.h) * 0.12;
  const vw = (frame.w + 2 * pad) / zoom;
  const vh = (frame.h + 2 * pad) / zoom;
  const vb = [frame.x + frame.w / 2 - vw / 2 + pan.x, frame.y + frame.h / 2 - vh / 2 + pan.y, vw, vh];

  // 3D Reference Axes vectors (matching Configurator)
  const { r, u } = useMemo(() => basis(cam), [cam]);
  const axisLen = Math.max(frame.w, frame.h) * 0.12;
  const axis = useCallback((v: Vec) => [
    (v[0] * r[0] + v[1] * r[1] + v[2] * r[2]) * axisLen,
    -(v[0] * u[0] + v[1] * u[1] + v[2] * u[2]) * axisLen,
  ], [r, u, axisLen]);

  // Focus and Zoom in tightly on a specific clicked element
  const focusOnElement = useCallback((targetMark: string) => {
    if (!boxes || boxes.length === 0 || !targetMark) return;

    // Find all matching boxes for this element mark (supports exact mark, partial suffix, group, id, or name)
    const matchingBoxes = boxes.filter((b: any) => {
      const m = (b.element_mark || "").toLowerCase();
      const tm = targetMark.toLowerCase();
      const g = (b.group || "").toLowerCase();
      const id = (b.id || "").toLowerCase();
      return (
        m === tm ||
        (m && tm && (m.endsWith(tm) || tm.endsWith(m))) ||
        id === tm ||
        g === tm ||
        (b.element_name && b.element_name.toLowerCase() === tm)
      );
    });

    if (matchingBoxes.length === 0) return;

    // Collect 3D corners of all matching boxes for exact projection
    const corners3D: [number, number, number][] = [];
    matchingBoxes.forEach((b: any) => {
      if (b.corners && Array.isArray(b.corners) && b.corners.length === 8) {
        corners3D.push(...b.corners);
      } else {
        const x0 = b.x || 0, x1 = x0 + (b.w || 250);
        const y0 = b.y || 0, y1 = y0 + (b.d || 250);
        const z0 = b.z || 0, z1 = z0 + (b.h || 2000);
        corners3D.push(
          [x0, y0, z0], [x1, y0, z0], [x0, y1, z0], [x1, y1, z0],
          [x0, y0, z1], [x1, y0, z1], [x0, y1, z1], [x1, y1, z1]
        );
      }
    });

    // Project 3D corners to camera view plane coordinates
    const screenPts = corners3D.map(pt => toScreen(pt, cam));
    const minX = Math.min(...screenPts.map(p => p[0]));
    const maxX = Math.max(...screenPts.map(p => p[0]));
    const minY = Math.min(...screenPts.map(p => p[1]));
    const maxY = Math.max(...screenPts.map(p => p[1]));

    const targetCenterX = (minX + maxX) / 2;
    const targetCenterY = (minY + maxY) / 2;
    const elemW = Math.max(maxX - minX, 30);
    const elemH = Math.max(maxY - minY, 30);

    // Current full model frame bounds
    const currentPolys = project(boxes, cam);
    const currentFrame = bounds(currentPolys);
    const frameCenter = [currentFrame.x + currentFrame.w / 2, currentFrame.y + currentFrame.h / 2];

    // Compute target zoom so the element occupies ~35-50% of the viewport (crisp & clearly focused)
    const baseW = currentFrame.w + 2 * (Math.max(currentFrame.w, currentFrame.h) * 0.12);
    const baseH = currentFrame.h + 2 * (Math.max(currentFrame.w, currentFrame.h) * 0.12);
    const desiredVw = Math.max(elemW * 2.8, 450);
    const desiredVh = Math.max(elemH * 2.8, 450);

    const zoomW = baseW / desiredVw;
    const zoomH = baseH / desiredVh;
    const calculatedZoom = Math.min(zoomW, zoomH);
    const targetZoom = Math.min(35, Math.max(2.5, calculatedZoom));

    setPan({
      x: targetCenterX - frameCenter[0],
      y: targetCenterY - frameCenter[1],
    });
    setZoom(Number(targetZoom.toFixed(2)));
  }, [boxes, cam]);

  // Screen anchor for 3D Target Pin above the selected element
  const selectedAnchor = useMemo(() => {
    if (!selectedElementMark || !boxes || boxes.length === 0) return null;
    const matchingBoxes = boxes.filter((b: any) => {
      const m = (b.element_mark || "").toLowerCase();
      const tm = selectedElementMark.toLowerCase();
      return (
        m === tm ||
        (m && tm && (m.endsWith(tm) || tm.endsWith(m))) ||
        b.id === selectedElementMark
      );
    });
    if (matchingBoxes.length === 0) return null;

    const corners3D: [number, number, number][] = [];
    matchingBoxes.forEach((b: any) => {
      if (b.corners && Array.isArray(b.corners) && b.corners.length === 8) {
        corners3D.push(...b.corners);
      } else {
        const x0 = b.x || 0, x1 = x0 + (b.w || 250);
        const y0 = b.y || 0, y1 = y0 + (b.d || 250);
        const z0 = b.z || 0, z1 = z0 + (b.h || 2000);
        corners3D.push(
          [x0, y0, z0], [x1, y0, z0], [x0, y1, z0], [x1, y1, z0],
          [x0, y0, z1], [x1, y0, z1], [x0, y1, z1], [x1, y1, z1]
        );
      }
    });

    const screenPts = corners3D.map(pt => toScreen(pt, cam));
    const minX = Math.min(...screenPts.map(p => p[0]));
    const maxX = Math.max(...screenPts.map(p => p[0]));
    const minY = Math.min(...screenPts.map(p => p[1]));
    return {
      x: (minX + maxX) / 2,
      y: minY,
    };
  }, [selectedElementMark, boxes, cam]);

  const lastFocusedRef = useRef<string | null>(null);

  // Synchronize 3D camera focus with selected element
  useEffect(() => {
    if (selectedElementMark && selectedElementMark !== lastFocusedRef.current) {
      lastFocusedRef.current = selectedElementMark;
      focusOnElement(selectedElementMark);
    } else if (!selectedElementMark && lastFocusedRef.current) {
      lastFocusedRef.current = null;
      setPan({ x: 0, y: 0 });
      setZoom(1);
    }
  }, [selectedElementMark, focusOnElement]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { x: e.clientX, y: e.clientY, shift: e.shiftKey };
    if (isAutoOrbit) setIsAutoOrbit(false);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    dragRef.current = { ...dragRef.current, x: e.clientX, y: e.clientY };

    if (dragRef.current.shift) {
      const scale = vw / e.currentTarget.clientWidth;
      setPan(p => ({ x: p.x - dx * scale, y: p.y - dy * scale }));
    } else {
      setCam(c => ({
        az: (c.az - dx * 0.5 + 360) % 360,
        el: Math.min(88, Math.max(3, c.el + dy * 0.5)),
      }));
    }
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    if (e.ctrlKey || e.metaKey || !e.shiftKey) {
      const factor = e.deltaY < 0 ? 1.15 : 0.85;
      setZoom(z => Math.max(0.2, Math.min(60, z * factor)));
    } else {
      const dx = e.deltaX || e.deltaY;
      setPan(p => ({ ...p, x: p.x + dx * (vw / 600) }));
    }
  };

  // Find hovered element information
  const hoveredInfo = useMemo(() => {
    if (!hoveredBox) return null;
    const mark = (hoveredBox as any).element_mark || `${hoveredBox.group}-${hoveredBox.item ?? 1}`;
    const stage = elementStatusMap.get(mark) || "Planned";
    const name = (hoveredBox as any).element_name || hoveredBox.group;
    return { mark, stage, name };
  }, [hoveredBox, elementStatusMap]);

  // Compute theme background and lighting tokens
  const themeStyles = useMemo(() => {
    if (visualTheme === "studio") {
      return {
        bg: "bg-white text-slate-800",
        gridPattern: "linear-gradient(rgba(203, 213, 225, 0.45) 1px, transparent 1px), linear-gradient(90deg, rgba(203, 213, 225, 0.45) 1px, transparent 1px)",
        gridSize: "28px 28px",
        hudBg: "bg-white/95 border-slate-300 text-slate-800 shadow-xl",
        toolbarBg: "bg-white/95 border-slate-200 shadow-sm",
        btnText: "text-slate-700 hover:text-slate-950 hover:bg-slate-100",
      };
    } else if (visualTheme === "blueprint") {
      return {
        bg: "bg-[#0B132B] text-slate-100",
        gridPattern: "linear-gradient(rgba(30, 58, 138, 0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(30, 58, 138, 0.5) 1px, transparent 1px)",
        gridSize: "28px 28px",
        hudBg: "bg-slate-900/95 border-sky-800/80 text-white shadow-xl",
        toolbarBg: "bg-slate-900/95 border-slate-700 shadow-md",
        btnText: "text-slate-200 hover:text-white hover:bg-slate-800",
      };
    } else {
      return {
        bg: "bg-[#18181B] text-slate-100",
        gridPattern: "linear-gradient(rgba(39, 39, 42, 0.7) 1px, transparent 1px), linear-gradient(90deg, rgba(39, 39, 42, 0.7) 1px, transparent 1px)",
        gridSize: "28px 28px",
        hudBg: "bg-zinc-900/95 border-zinc-700 text-white shadow-xl",
        toolbarBg: "bg-zinc-900/95 border-zinc-700 shadow-md",
        btnText: "text-zinc-200 hover:text-white hover:bg-zinc-800",
      };
    }
  }, [visualTheme]);

  return (
    <div
      className={cn("relative w-full h-full flex flex-col overflow-hidden select-none transition-colors duration-300", themeStyles.bg)}
      style={{
        backgroundImage: themeStyles.gridPattern,
        backgroundSize: themeStyles.gridSize,
      }}
    >
      {/* Top Floating Controls Bar */}
      <div className="absolute top-3 left-3 right-3 z-10 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        {/* Left: Camera Presets & Dynamic Engine Badge */}
        <div className="flex items-center gap-2 pointer-events-auto">
          <div className={cn("flex items-center gap-1 p-1 rounded-xl backdrop-blur-md border", themeStyles.toolbarBg)}>
          <button
            onClick={() => {
              setCam(VIEWS.ISO);
              setPan({ x: 0, y: 0 });
              setZoom(1);
              onSelectElement("");
              lastFocusedRef.current = null;
            }}
            className={cn("px-2.5 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer flex items-center gap-1", themeStyles.btnText)}
            title="Full Overview - Fit View"
          >
            <RotateCcw className="size-3" />
            <span>Fit View</span>
          </button>
          <button
            onClick={() => {
              setCam(VIEWS.ISO);
              setPan({ x: 0, y: 0 });
              setZoom(1);
            }}
            className={cn("px-2.5 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer", themeStyles.btnText)}
          >
            3D Iso
          </button>
          <button
            onClick={() => {
              setCam(VIEWS.FRONT);
              setPan({ x: 0, y: 0 });
              setZoom(1.15);
            }}
            className={cn("px-2.5 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer", themeStyles.btnText)}
            title="Front elevation view"
          >
            Front Elevation
          </button>
          <button
            onClick={() => {
              setCam(VIEWS.TOP);
              setPan({ x: 0, y: 0 });
            }}
            className={cn("px-2.5 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer", themeStyles.btnText)}
          >
            Top Plan
          </button>
          <button
            onClick={() => {
              setCam(VIEWS.RIGHT);
              setPan({ x: 0, y: 0 });
            }}
            className={cn("px-2.5 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer", themeStyles.btnText)}
          >
            Side
          </button>
          <button
            onClick={() => {
              setCam({ az: 38, el: 22 });
              setZoom(2.2);
              setPan({ x: -vw * 0.15, y: 0 });
            }}
            className={cn("px-2.5 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer flex items-center gap-1", themeStyles.btnText)}
            title="Zoom directly into bays"
          >
            <Focus className="size-3" />
            <span>Bay Zoom</span>
          </button>
          <div className="h-4 w-px bg-border/60 mx-0.5" />
          <button
            onClick={() => setIsAutoOrbit(o => !o)}
            className={cn(
              "px-2 py-1 text-[11px] font-semibold rounded transition-colors flex items-center gap-1 cursor-pointer",
              isAutoOrbit ? "bg-primary text-primary-foreground" : themeStyles.btnText
            )}
            title="Auto-orbit rotation"
          >
            {isAutoOrbit ? <Pause className="size-3" /> : <Play className="size-3" />}
            <span className="hidden sm:inline">Orbit</span>
          </button>
        </div>

        {/* Dynamic 3D Engine Badge */}
        <div className="hidden md:flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-2 py-1 font-mono text-[9.5px] font-bold text-primary shadow-xs">
          <Zap className="size-3 text-primary animate-pulse" />
          <span>3D Live Interactive Engine Active</span>
        </div>
      </div>

        {/* Right: Theme Selector & Zoom Controls */}
        <div className="flex items-center gap-2 pointer-events-auto">
          {/* Theme Selector Pills */}
          <div className={cn("flex items-center gap-1 p-1 rounded-xl backdrop-blur-md border", themeStyles.toolbarBg)}>
            <button
              onClick={() => onThemeChange("studio")}
              className={cn(
                "px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all flex items-center gap-1 cursor-pointer",
                visualTheme === "studio"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : themeStyles.btnText
              )}
              title="Clean Architectural Light Studio (Recommended)"
            >
              <Sun className="size-3" />
              <span>Studio</span>
            </button>
            <button
              onClick={() => onThemeChange("blueprint")}
              className={cn(
                "px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all flex items-center gap-1 cursor-pointer",
                visualTheme === "blueprint"
                  ? "bg-sky-600 text-white shadow-xs"
                  : themeStyles.btnText
              )}
              title="Technical Blueprint CAD Mode"
            >
              <Laptop className="size-3" />
              <span>Blueprint</span>
            </button>
            <button
              onClick={() => onThemeChange("dark")}
              className={cn(
                "px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all flex items-center gap-1 cursor-pointer",
                visualTheme === "dark"
                  ? "bg-zinc-800 text-white shadow-xs"
                  : themeStyles.btnText
              )}
              title="Charcoal Dark Pro Mode"
            >
              <Moon className="size-3" />
              <span>Dark Pro</span>
            </button>
          </div>

          {/* Zoom Buttons */}
          <div className={cn("flex items-center gap-1 p-1 rounded-xl backdrop-blur-md border", themeStyles.toolbarBg)}>
            <button
              onClick={() => setZoom(z => Math.min(60, z * 1.25))}
              className={cn("p-1 rounded transition-colors cursor-pointer", themeStyles.btnText)}
              title="Zoom In"
            >
              <ZoomIn className="size-3.5" />
            </button>
            <button
              onClick={() => setZoom(z => Math.max(0.2, z * 0.8))}
              className={cn("p-1 rounded transition-colors cursor-pointer", themeStyles.btnText)}
              title="Zoom Out"
            >
              <ZoomOut className="size-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Empty State */}
      {boxes.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-muted-foreground space-y-3">
          <BoxIcon className="size-12 opacity-30 animate-pulse text-primary" />
          <div>
            <h3 className="text-base font-bold text-foreground">No 3D Elements Available Yet</h3>
            <p className="text-xs text-muted-foreground mt-1 max-w-md">
              Configure Compound Wall, U-Drain, or Tank in the Configurator to view the live 3D model here.
            </p>
          </div>
        </div>
      ) : (
        /* SVG 3D Canvas with Real Angled Orientation & Daylight Shading */
        <svg
          role="img"
          aria-label="3D Status Tracker Model"
          viewBox={vb.join(" ")}
          className="w-full h-full cursor-grab active:cursor-grabbing touch-none select-none"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
        >
          {/* Glowing Shadow Filters for Highlighting Selected Precast Element */}
          <defs>
            <filter id="element-highlight-glow" x="-50%" y="-50%" width="200%" height="200%">
              <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor="#00B4D8" floodOpacity="1" />
              <feDropShadow dx="0" dy="0" stdDeviation="10" floodColor="#38BDF8" floodOpacity="0.8" />
              <feDropShadow dx="0" dy="0" stdDeviation="1.5" floodColor="#FFFFFF" floodOpacity="1" />
            </filter>
          </defs>

          {/* 3D Coordinate Reference Axes (X, Y, Z) - Exact Configurator Match */}
          <g>
            {([
              [[1, 0, 0], "#EF4444", "X"],
              [[0, 1, 0], "#10B981", "Y"],
              [[0, 0, 1], "#3B82F6", "Z"],
            ] as const).map(([v, color, name]) => {
              const [ax, ay] = axis(v as unknown as Vec);
              return (
                <g key={name}>
                  <line
                    x1={0}
                    y1={0}
                    x2={ax}
                    y2={ay}
                    stroke={color}
                    strokeWidth={2.2}
                    vectorEffect="non-scaling-stroke"
                  />
                  <text
                    x={ax * 1.25}
                    y={ay * 1.25}
                    fill={color}
                    fontSize={Math.max(12, axisLen * 0.22)}
                    fontWeight="bold"
                    fontFamily="monospace"
                    textAnchor="middle"
                    dominantBaseline="central"
                  >
                    {name}
                  </text>
                </g>
              );
            })}
          </g>

          {/* Solid Precast Polygons with Surface Shading following the real angled trajectory */}
          {polys.map((p, k) => {
            const mark = (p.box as any).element_mark || `${p.box.group}-${p.box.item ?? 1}`;
            const stage = elementStatusMap.get(mark) || "Planned";
            const baseColor = STAGE_META[stage].color;

            const isMatchingStage = stageFilter === "All" || stage === stageFilter;
            const isGhost = !isMatchingStage && ghostOthers;
            const isSelected = !!selectedElementMark && (
              selectedElementMark === mark ||
              selectedElementMark.toLowerCase() === mark.toLowerCase() ||
              mark.toLowerCase().endsWith(selectedElementMark.toLowerCase()) ||
              selectedElementMark.toLowerCase().endsWith(mark.toLowerCase())
            );
            const isHovered = hoveredBox === p.box;

            let fillColor: string;
            let strokeColor: string;
            let strokeWidth: number;
            let fillOpacity: number;

            if (isSelected) {
              // Vibrant highlighted styling!
              fillColor = "#00B4D8";
              strokeColor = "#FFFFFF";
              strokeWidth = 3.8;
              fillOpacity = 1;
            } else if (selectedElementMark) {
              // Soften unselected elements so the selected element stands out with brilliant contrast
              if (isGhost) {
                fillColor = visualTheme === "studio" ? "rgba(203, 213, 225, 0.15)" : "rgba(30, 41, 59, 0.18)";
                strokeColor = "rgba(148, 163, 184, 0.25)";
                strokeWidth = 0.6;
                fillOpacity = 0.2;
              } else {
                fillColor = `color-mix(in srgb, ${baseColor} 55%, transparent)`;
                strokeColor = visualTheme === "studio" ? "rgba(148, 163, 184, 0.6)" : "rgba(100, 116, 139, 0.5)";
                strokeWidth = 0.8;
                fillOpacity = 0.65;
              }
            } else if (isGhost) {
              fillColor = visualTheme === "studio" ? "rgba(203, 213, 225, 0.22)" : "rgba(30, 41, 59, 0.25)";
              strokeColor = visualTheme === "studio" ? "rgba(148, 163, 184, 0.35)" : "rgba(71, 85, 105, 0.35)";
              strokeWidth = 0.8;
              fillOpacity = 0.25;
            } else if (isHovered) {
              fillColor = `color-mix(in srgb, ${baseColor} 80%, #38BDF8)`;
              strokeColor = visualTheme === "studio" ? "#0284C7" : "#67E8F9";
              strokeWidth = 2.4;
              fillOpacity = 1;
            } else {
              // High-contrast daylight rendering
              if (visualTheme === "studio") {
                if (p.shade > 0.75) {
                  fillColor = `color-mix(in srgb, ${baseColor} 72%, #FFFFFF)`;
                } else if (p.shade < 0.50) {
                  fillColor = `color-mix(in srgb, ${baseColor} 78%, #334155)`;
                } else {
                  fillColor = `color-mix(in srgb, ${baseColor} 92%, #475569)`;
                }
                strokeColor = "rgba(15, 23, 42, 0.85)"; // crisp architectural ink edge
                strokeWidth = 1.0;
                fillOpacity = 0.98;
              } else if (visualTheme === "blueprint") {
                const lightness = Math.round(p.shade * 70 + 25);
                fillColor = `color-mix(in srgb, ${baseColor} ${lightness}%, #0B132B)`;
                strokeColor = "rgba(226, 232, 240, 0.9)";
                strokeWidth = 1.0;
                fillOpacity = 0.94;
              } else {
                const lightness = Math.round(p.shade * 80 + 20);
                fillColor = `color-mix(in srgb, ${baseColor} ${lightness}%, #18181B)`;
                strokeColor = "rgba(226, 232, 240, 0.8)";
                strokeWidth = 1.0;
                fillOpacity = 0.95;
              }
            }

            const pts = p.pts.map(([x, y]) => `${x},${y}`).join(" ");

            return (
              <polygon
                key={k}
                points={pts}
                fill={fillColor}
                fillOpacity={fillOpacity}
                stroke={strokeColor}
                strokeWidth={strokeWidth}
                filter={isSelected ? "url(#element-highlight-glow)" : undefined}
                vectorEffect="non-scaling-stroke"
                className="cursor-pointer transition-colors duration-100"
                onPointerEnter={() => setHoveredBox(p.box)}
                onPointerLeave={() => setHoveredBox(null)}
                onClick={e => {
                  e.stopPropagation();
                  if (selectedElementMark === mark) {
                    onSelectElement("");
                    setPan({ x: 0, y: 0 });
                    setZoom(1);
                    lastFocusedRef.current = null;
                  } else {
                    onSelectElement(mark);
                    focusOnElement(mark);
                  }
                }}
              />
            );
          })}

          {/* 3D Floating Target Pin & Marker above selected element */}
          {selectedAnchor && selectedElementMark && (
            <g transform={`translate(${selectedAnchor.x}, ${selectedAnchor.y - 14})`} className="pointer-events-none">
              {/* Animated Ping Wave */}
              <circle cx="0" cy="0" r="16" fill="none" stroke="#00B4D8" strokeWidth="2" opacity="0.8" className="animate-ping" />

              {/* Target Pin Pointer */}
              <polygon points="0,0 -7,-14 7,-14" fill="#00B4D8" filter="url(#element-highlight-glow)" />
              <circle cx="0" cy="-14" r="9" fill="#0284C7" stroke="#FFFFFF" strokeWidth="2.5" />
              <circle cx="0" cy="-14" r="3.5" fill="#FFFFFF" />

              {/* Floating Mark Tag */}
              <g transform="translate(0, -32)">
                <rect
                  x="-75"
                  y="-13"
                  width="150"
                  height="26"
                  rx="6"
                  fill="#0F172A"
                  stroke="#00B4D8"
                  strokeWidth="1.5"
                  filter="drop-shadow(0 4px 10px rgba(0,0,0,0.35))"
                />
                <text
                  x="0"
                  y="3"
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontFamily="monospace"
                  fontSize="11"
                  fontWeight="bold"
                >
                  {selectedElementMark}
                </text>
              </g>
            </g>
          )}
        </svg>
      )}

      {/* Floating Selected Element Zoom HUD */}
      {selectedElementMark && (
        <div className={cn("absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5 px-4 py-2 rounded-full border backdrop-blur-md shadow-xl animate-in fade-in slide-in-from-bottom-2", themeStyles.hudBg)}>
          <span
            className="size-2.5 rounded-full shrink-0 animate-ping"
            style={{ backgroundColor: STAGE_META[elementStatusMap.get(selectedElementMark) || "Planned"].color }}
          />
          <div className="flex items-center gap-1.5 text-xs">
            <span className="font-mono font-bold text-foreground">{selectedElementMark}</span>
            <span className="text-[11px] text-muted-foreground font-medium">· Focused & Zoomed In</span>
          </div>
          <button
            onClick={() => {
              onSelectElement("");
              setPan({ x: 0, y: 0 });
              setZoom(1);
              lastFocusedRef.current = null;
            }}
            className="ml-2 text-[10.5px] font-bold text-primary hover:underline cursor-pointer bg-primary/10 hover:bg-primary/20 px-2.5 py-0.5 rounded-full transition-colors"
          >
            Reset Zoom ✕
          </button>
        </div>
      )}

      {/* Floating Hover Badge (when not selected) */}
      {!selectedElementMark && hoveredInfo && (
        <div className={cn("absolute left-4 bottom-4 z-20 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs backdrop-blur-md animate-in fade-in slide-in-from-bottom-2", themeStyles.hudBg)}>
          <span
            className="size-3 rounded-full shrink-0 shadow-xs"
            style={{ backgroundColor: STAGE_META[hoveredInfo.stage].color }}
          />
          <div className="flex flex-col">
            <span className="font-mono font-bold text-foreground">{hoveredInfo.mark}</span>
            <span className="text-[10px] text-muted-foreground">{hoveredInfo.name}</span>
          </div>
          <Badge
            variant="outline"
            className="ml-2 text-[9px] font-mono uppercase font-bold"
            style={{
              backgroundColor: `color-mix(in srgb, ${STAGE_META[hoveredInfo.stage].color} 20%, transparent)`,
              color: STAGE_META[hoveredInfo.stage].color,
              borderColor: STAGE_META[hoveredInfo.stage].color,
            }}
          >
            {STAGE_META[hoveredInfo.stage].label}
          </Badge>
        </div>
      )}

      {/* Model Title & Navigation hint */}
      <div className="absolute right-4 bottom-4 z-10 hidden sm:flex items-center gap-2 text-[10px] font-mono text-muted-foreground bg-background/80 px-2.5 py-1 rounded-md border border-border/80 shadow-2xs">
        <span className="font-semibold text-foreground">{productTitle}</span>
        <span>·</span>
        <span>Click Element: Zoom In</span>
        <span>·</span>
        <span>Drag: Orbit</span>
        <span>·</span>
        <span>Shift+Drag: Pan</span>
        <span>·</span>
        <span>Wheel: Zoom</span>
      </div>
    </div>
  );
}

// -------------------------------------------------------------
// No 3D Model Available Component (Strict isolation per project)
// -------------------------------------------------------------
function No3DModelView({
  selectedProject,
  projectName,
  elementsCount,
  onSwitchTo2D,
  onSwitchToIfc,
}: {
  selectedProject: string;
  projectName: string;
  elementsCount: number;
  onSwitchTo2D: () => void;
  onSwitchToIfc: () => void;
}) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-6 lg:p-10 text-center relative overflow-hidden bg-gradient-to-b from-card/80 to-muted/20">
      {/* Subtle decorative radial background */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-primary/5 via-transparent to-transparent pointer-events-none" />

      <div className="relative z-10 max-w-lg mx-auto flex flex-col items-center space-y-4">
        {/* Visual Badge Icon */}
        <div className="relative">
          <div className="size-16 rounded-2xl bg-muted/80 border border-border flex items-center justify-center shadow-xs">
            <BoxIcon className="size-8 text-muted-foreground/60" />
          </div>
          <span className="absolute -bottom-1 -right-1 size-5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-500 text-[10px] font-bold flex items-center justify-center">
            !
          </span>
        </div>

        {/* Title and Project Details */}
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono bg-muted text-muted-foreground border border-border">
            <span className="text-[10.5px] uppercase tracking-wider text-muted-foreground">Project</span>
            <span className="font-bold text-foreground">{selectedProject}</span>
            <span>·</span>
            <span className="truncate max-w-[240px] font-medium text-foreground">{projectName}</span>
          </div>

          <h3 className="text-lg font-bold text-foreground tracking-tight">
            No 3D Configurator Layout Available
          </h3>

          <p className="text-xs text-muted-foreground leading-relaxed max-w-md mx-auto">
            This project has no 3D layout from the Precast Configurator (Compound Wall, U-Drain, Tank).
            Civil & building projects load 3D models via the <strong className="text-foreground font-semibold">IFC BIM File</strong> (Revit) or can be inspected in the <strong className="text-foreground font-semibold">2D Plan Layout</strong>.
          </p>
        </div>

        {/* Action Buttons to Switch to 2D or IFC */}
        <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-2 w-full justify-center">
          <Button
            variant="default"
            size="default"
            onClick={onSwitchTo2D}
            className="w-full sm:w-auto h-10 px-4 text-xs font-semibold gap-2 shadow-xs cursor-pointer"
          >
            <Grid className="size-4" />
            <span>Switch to 2D Plan Layout ({elementsCount} Elements)</span>
          </Button>

          <Button
            variant="outline"
            size="default"
            onClick={onSwitchToIfc}
            className="w-full sm:w-auto h-10 px-4 text-xs font-semibold gap-2 border-primary/40 text-primary hover:bg-primary/10 cursor-pointer"
          >
            <HardHat className="size-4" />
            <span>Open Revit IFC BIM Model</span>
          </Button>
        </div>

        {/* Helpful Footnote / Link to Configurator */}
        <div className="pt-3 border-t border-border/60 w-full">
          <div className="text-[11px] text-muted-foreground flex items-center justify-center gap-1">
            <span>Configuring precast drain, compound wall, or tank?</span>
            <Link
              to="/configurator"
              className="text-primary font-medium hover:underline inline-flex items-center gap-0.5 ml-1"
            >
              Open Configurator <ArrowRight className="size-3" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

// -------------------------------------------------------------
// 2D Plan Layout Tracker Component
// -------------------------------------------------------------
function PlanLayoutTracker({
  elements,
  elementStatusMap,
  stageFilter,
  selectedElementMark,
  onSelectElement,
}: {
  elements: any[];
  elementStatusMap: Map<string, ElementStage>;
  stageFilter: ElementStage | "All";
  selectedElementMark: string | null;
  onSelectElement: (mark: string) => void;
}) {
  return (
    <div className="p-4 overflow-y-auto flex-1 bg-card">
      <div className="mb-4">
        <h3 className="font-bold text-sm text-foreground">2D Plan Layout Grid</h3>
        <p className="text-xs text-muted-foreground">
          Top-down schematic view of all project elements with production-to-erection status coloring.
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
        {elements.map((el, idx) => {
          const st = elementStatusMap.get(el.mark) || normalizeStage(el.status);
          const meta = STAGE_META[st];
          const isSelected = selectedElementMark === el.mark;
          const isMatching = stageFilter === "All" || st === stageFilter;

          return (
            <div
              key={el.mark || el.id || idx}
              onClick={() => onSelectElement(el.mark)}
              className={cn(
                "p-3 rounded-xl border transition-all cursor-pointer flex flex-col justify-between h-28 relative group",
                isSelected
                  ? "border-primary ring-2 ring-primary bg-primary/10 shadow-sm"
                  : isMatching
                  ? "border-border bg-card hover:border-border/80 hover:bg-muted/30 shadow-2xs"
                  : "border-border/40 opacity-40 bg-muted/20"
              )}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-foreground truncate">{el.mark}</span>
                <span
                  className="size-2 rounded-full shrink-0"
                  style={{ backgroundColor: meta.color }}
                />
              </div>

              <div className="my-1">
                <p className="text-[10px] text-muted-foreground truncate">{el.name || el.type}</p>
                <p className="font-mono text-[9.5px] text-muted-foreground mt-0.5">
                  {el.length || 0}×{el.width || 0}mm
                </p>
              </div>

              <div
                className="px-2 py-0.5 rounded text-[9.5px] font-mono font-bold uppercase tracking-wider text-center"
                style={{
                  backgroundColor: `color-mix(in srgb, ${meta.color} 18%, transparent)`,
                  color: meta.color,
                }}
              >
                {meta.shortLabel}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
