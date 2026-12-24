import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError } from "@/lib/db-errors";
import { useState, useEffect, useMemo, Fragment } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/StatusBadge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ArrowLeft, Save, Printer, AlertTriangle, Plus, ChevronDown, ChevronRight, CheckCircle2, Settings, Trash2, Building2, Lock, BadgePercent, Sparkles, Layers, CheckCircle } from "lucide-react";
import { getProjectRate, getAllProjectRates, type ProjectProductionRate } from "@/lib/project-rates";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { calculateElementCost, fetchDynamicRates, DEFAULT_RATES, getRatesAsOf } from "@/utils/costingCalculator";
import { generateProductionOrderPDF } from "@/lib/pdfExport";
import { calculateElementActiveMargin } from "@/utils/marginSnapshot";
import {
  validateAndDeductCastingStock,
  reconcileCastingStockDeltaForElement,
  sanitizeElementSteelMatValues,
  getSteelMatValueInMT,
  isCorruptedActualReinMT,
} from "@/lib/inventory-service";
import { toast } from "sonner";
import { initialSubcontractors } from "@/routes/subcontractor-master";
import { cn } from "@/lib/utils";
import { RawMaterialPage } from "./production-orders.raw-material.$orderId";
import { STEEL_MATERIAL_REQUIREMENTS } from "./element-drawings";
import { getElementDesignSteelKg } from "@/lib/steel-units";
import { useTopbarTitle } from "@/lib/topbar-title";
import { parseElementTypeFromMark, parseFloorFromMark } from "@/lib/revit-sync";

const MOULD_OPTIONS = [
  "Circular Tank", "Column Bed-01", "Concrete Bed-01", "Concrete Bed-02", "Concrete Bed-03",
  "Concrete Bed-04", "DM-01", "DM-02", "DM-03", "DM-04", "DM-05", "DM-06", "DM-07",
  "DM-08", "DM-09", "DM-10", "DM-11", "DM-12", "DM-13", "Double-T", "Double-T Mould",
  "ET-01", "ET-02", "ET-03", "ET-04", "ET-05", "ET-06", "ET-07", "ET-08", "ET-09", "ET-10",
  "HCS Bed-01", "HCS Bed-02", "HCS Bed-03", "HCS Bed-04", "LB-01", "LB-02", "PT Bed",
  "PT Slab-01", "PT Slab-02", "RCC Bed-01", "RCC Bed-02", "RCC Bed-03", "REC Tank",
  "SM-01", "SM-02", "SM-03", "SM-04", "SM-05", "SM-06", "SM-07", "ST-01", "ST-02", "ST-03",
  "ST-04", "ST-05", "ST-06", "ST-07", "Staircase-01", "Staircase-02", "Staircase-03",
  "Tank Cover", "TL-01", "TL-02", "TLF-01", "TLF-02", "TLF-03", "TLF-04", "WC Toping",
  "WC-01", "WC-02", "WC-04", "WC-05", "WC-06", "WC-07", "WC-08", "WC-09", "WC-10", "WC-11", "WC-12"
];

/** Rebar sizes for per-diameter consumption entry (steel_XX keys match steel_data.matValues and inventory). */
const REBAR_DIAS: Array<{ key: string; dia: number }> = [
  { key: "steel_06", dia: 6 }, { key: "steel_08", dia: 8 }, { key: "steel_10", dia: 10 }, { key: "steel_12", dia: 12 },
  { key: "steel_16", dia: 16 }, { key: "steel_20", dia: 20 }, { key: "steel_25", dia: 25 }, { key: "steel_32", dia: 32 },
];

/** Line categories of the Configurator estimate that are measured on the shop floor (concrete, steel, steel labour).
 *  The other heads (consumables, plant, overheads, mould, painting) are not measured per element, so they are
 *  carried into the actual cost at their estimated value. */
const MEASURED_ESTIMATE_CATEGORIES = new Set(["Concrete", "Steel", "Steel Labour"]);

/** Compact one-row summary strip (replaces tall stat cards so the element table stays on screen). */
function KpiStrip({ items }: { items: Array<{ label: string; value: string; sub?: string; tone?: "good" | "bad" | "primary" }> }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-flow-col lg:auto-cols-fr border border-border rounded-sm bg-card divide-x divide-y lg:divide-y-0 divide-border overflow-hidden">
      {items.map((it) => (
        <div key={it.label} className="px-3 py-2 min-w-0">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">{it.label}</div>
          <div className={cn(
            "text-sm sm:text-base font-bold tabular truncate",
            it.tone === "good" ? "text-emerald-600" : it.tone === "bad" ? "text-red-600" : it.tone === "primary" ? "text-primary" : "text-foreground",
          )} title={it.value}>{it.value}</div>
          {it.sub && <div className="text-[10px] text-muted-foreground truncate" title={it.sub}>{it.sub}</div>}
        </div>
      ))}
    </div>
  );
}

export const isUuid = (val?: string): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(val || ""));

export async function safeUpdateProjectElement(
  supabaseClient: any,
  el: any,
  updatePayload: any
): Promise<{ error?: any; newId?: string }> {
  try {
    let updatedRows: any[] | null = null;
    let updateError: any = null;

    // 1. If el.id is a valid UUID, attempt standard update by id
    if (isUuid(el?.id)) {
      const res = await supabaseClient
        .from("project_elements")
        .update(updatePayload)
        .eq("id", el.id)
        .select("id");
      updateError = res.error;
      updatedRows = res.data;
    }

    // 2. If el.id is NOT a UUID (or no row found by id), update by mark + project_code
    if (!isUuid(el?.id) || (!updateError && (!updatedRows || updatedRows.length === 0))) {
      if (el?.mark && el?.project_code) {
        const resByMark = await supabaseClient
          .from("project_elements")
          .update(updatePayload)
          .eq("project_code", el.project_code)
          .eq("mark", el.mark)
          .select("id");
        if (!resByMark.error && resByMark.data && resByMark.data.length > 0) {
          updatedRows = resByMark.data;
          updateError = null;
          if (resByMark.data[0]?.id) el.id = resByMark.data[0].id;
        } else if (resByMark.error && !updateError) {
          updateError = resByMark.error;
        }
      }
    }

    // 3. If element does not exist in Supabase Cloud at all (legacy local entry), insert it now!
    if (!updatedRows || updatedRows.length === 0) {
      try {
        const targetId = isUuid(el.id)
          ? el.id
          : (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : undefined);

        const currentMd = typeof el.mould_data === "string" ? JSON.parse(el.mould_data || "{}") : (el.mould_data || {});
        const updateMd = typeof updatePayload.mould_data === "string" ? JSON.parse(updatePayload.mould_data || "{}") : (updatePayload.mould_data || {});

        const insertPayload: any = {
          project_code: el.project_code || "PR-2401",
          mark: el.mark,
          type: el.type || "Precast Element",
          sub_type: el.sub_type || el.type || "Precast Element",
          element_group: el.element_group || el.group || el.type || "Precast Element",
          floor: el.floor || "Ground Level",
          zone: el.zone || "Production Bay",
          status: updatePayload.status || el.status || "Planned",
          mould_dwg: el.mould_dwg || null,
          steel_dwg: el.steel_dwg || null,
          mould_data: {
            ...currentMd,
            ...updateMd,
            name: el.name,
            volume: el.volume ?? currentMd.volume,
            steel_weight: el.steel_weight ?? el.steel ?? currentMd.steel_weight,
            length: el.length ?? currentMd.length,
            width: el.width ?? currentMd.width,
            height: el.height ?? currentMd.height,
            thickness: el.thickness ?? currentMd.thickness,
            formwork_area: el.formwork_area ?? currentMd.formwork_area,
          },
          steel_data: typeof el.steel_data === "string" ? JSON.parse(el.steel_data || "{}") : (el.steel_data || {}),
          casted_date: updatePayload.casted_date || el.casted_date || null,
          created_at: new Date().toISOString(),
        };

        if (targetId) {
          insertPayload.id = targetId;
        }

        const { data: insData, error: insErr } = await supabaseClient
          .from("project_elements")
          .insert([insertPayload])
          .select("id");

        if (!insErr && insData && insData.length > 0) {
          const generatedId = insData[0].id;
          el.id = generatedId;
          updateError = null;
          updatedRows = insData;
        } else if (insErr) {
          console.warn("[Production Order] Element cloud insert notice:", insErr.message);
        }
      } catch (insertEx) {
        console.warn("[Production Order] Element cloud insert notice:", insertEx);
      }
    }

    return { error: updateError, newId: updatedRows?.[0]?.id || el?.id };
  } catch (err) {
    console.warn("[Production Order] safeUpdateProjectElement notice:", err);
    return { error: err };
  }
}

export const Route = createFileRoute("/production-orders/$orderId")({
  head: () => ({ meta: [{ title: "Production Order Details · Precast ERP" }] }),
  component: ProductionOrderDetailsPage,
});

function ProductionOrderDetailsPage() {
  const { orderId } = Route.useParams();

  const [showFields, setShowFields] = useState(false);
  const [selectedProject, setSelectedProject] = useState("");
  const [selectedElementType, setSelectedElementType] = useState("");
  const [selectedZone, setSelectedZone] = useState("");
  const [selectedFloor, setSelectedFloor] = useState("");
  const [searchMark, setSearchMark] = useState("");
  const [selectedMould, setSelectedMould] = useState("");
  const [hasBuilt, setHasBuilt] = useState(false);
  const [selectedElements, setSelectedElements] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [viewMode, setViewMode] = useState<"production" | "costing" | "labour" | "raw-material" | "completion">("production");
  const [showPOElementsList, setShowPOElementsList] = useState(true);
  const [expandedElements, setExpandedElements] = useState<Record<string, boolean>>({});
  const [expandedSubcontractors, setExpandedSubcontractors] = useState<Record<string, boolean>>({});

  const [activityType, setActivityType] = useState<string>("Mould_Prep");
  const [selectedSubcontractor, setSelectedSubcontractor] = useState<string>("");

  // State for Rate Settings Dialog
  const [isRateSettingsOpen, setIsRateSettingsOpen] = useState(false);
  const [rateConfigs, setRateConfigs] = useState<Array<{ 
    id: string; 
    projectCode?: string; 
    mouldRateTypeId?: string;
    mouldRateTypeName?: string;
    mouldLab: string; 
    steelLab: string; 
    concLab: string; 
    selectedElements: string[];
  }>>([
    { id: "group-1", projectCode: "", mouldRateTypeId: "", mouldRateTypeName: "", mouldLab: "350", steelLab: "5", concLab: "150", selectedElements: [] }
  ]);

  const [nsInputs, setNsInputs] = useState<Record<string, { type: string, amount: string, subcontractorId: string }>>({});
  const [localRefresh, setLocalRefresh] = useState(0);

  const [completionSelectedElements, setCompletionSelectedElements] = useState<string[]>([]);
  const [actualVolumes, setActualVolumes] = useState<Record<string, string>>({});
  const [actualSteels, setActualSteels] = useState<Record<string, string>>({});
  const [isNsDialogOpen, setIsNsDialogOpen] = useState(false);
  const [nsDialogSubcontractor, setNsDialogSubcontractor] = useState<{ id: string; name: string } | null>(null);
  const [nsDialogElementId, setNsDialogElementId] = useState("");
  const [nsDialogDescription, setNsDialogDescription] = useState("");
  const [nsDialogAmount, setNsDialogAmount] = useState("");

  const [inlineActivityTypes, setInlineActivityTypes] = useState<Record<string, string>>({});
  const [inlineSubcontractors, setInlineSubcontractors] = useState<Record<string, string>>({});
  const [inlineRmConcrete, setInlineRmConcrete] = useState<Record<string, string>>({});
  const [inlineRmReinforcement, setInlineRmReinforcement] = useState<Record<string, string>>({});
  const [inlineRmStrands, setInlineRmStrands] = useState<Record<string, string>>({});
  // Per-diameter reinforcement consumption being edited, in kg: { [elementId]: { steel_08: "120.5", ... } }
  const [inlineRmDia, setInlineRmDia] = useState<Record<string, Record<string, string>>>({});
  const [inlineSubcontractorsMould, setInlineSubcontractorsMould] = useState<Record<string, string>>({});
  const [inlineSubcontractorsSteel, setInlineSubcontractorsSteel] = useState<Record<string, string>>({});
  const [inlineSubcontractorsConcrete, setInlineSubcontractorsConcrete] = useState<Record<string, string>>({});
  
  // State for steel details popup dialog
  const [steelDetailsEl, setSteelDetailsEl] = useState<{el: any, matValues: any} | null>(null);

  const handleInlineBatchActivities = async (el: any) => {
    const subMould = inlineSubcontractorsMould[el.id];
    const subSteel = inlineSubcontractorsSteel[el.id];
    const subConcrete = inlineSubcontractorsConcrete[el.id];

    if (!subMould && !subSteel && !subConcrete) {
      toast.error("Please select a contractor for at least one activity.");
      return;
    }

    const status = el.status || "Planned";
    const toLog: string[] = [];
    if (subMould) toLog.push("Mould_Prep");
    if (subSteel) toLog.push("Steel_Tied");
    if (subConcrete) toLog.push("Casted");

    // Validate transitions if element is not already Casted
    if (status !== "Casted") {
      if (toLog.includes("Mould_Prep")) {
        if (status === "Mould Prepared" || status === "Steel Tied") {
          toast.error(`Mould Prep is already completed for ${el.mark}.`);
          return;
        }
      }
      if (toLog.includes("Steel_Tied")) {
        if (status === "Steel Tied") {
          toast.error(`Steel Tied is already completed for ${el.mark}.`);
          return;
        }
        if (status !== "Mould Prepared" && !toLog.includes("Mould_Prep")) {
          toast.error(`Mould Prep must be completed (or selected) before Steel Tying.`);
          return;
        }
      }
      if (toLog.includes("Casted")) {
        if (status !== "Steel Tied" && !toLog.includes("Steel_Tied")) {
          toast.error(`Steel Tying must be completed (or selected) before Casting.`);
          return;
        }
      }
    }

    setIsSaving(true);
    try {
      const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data) : (el.mould_data || {});
      const steelData = typeof el.steel_data === 'string' ? JSON.parse(el.steel_data) : (el.steel_data || {});
      const matValues = { ...(mouldData?.matValues || {}), ...(steelData?.matValues || {}) };

      const concreteTheo = getPlannedVolume(el);
      const plannedSteel = getPlannedSteel(el);
      const cleanMatValues = sanitizeElementSteelMatValues(matValues, steelData, el);

      let reinTheo = 0;
      STEEL_MATERIAL_REQUIREMENTS.filter((r: any) => r.type === "Reinforcement").forEach((col: any) => {
        reinTheo += getSteelMatValueInMT(col.id, cleanMatValues[col.id]);
      });

      if (plannedSteel > 0 && (reinTheo === 0 || reinTheo < plannedSteel)) {
        reinTheo = plannedSteel;
      }

      let strandTheo = 0;
      STEEL_MATERIAL_REQUIREMENTS.filter((r: any) => r.type === "Strands").forEach((col: any) => {
        strandTheo += getSteelMatValueInMT(col.id, cleanMatValues[col.id]);
      });

      // Update mouldData subcontractors object
      const contractors = elementContractorsMap[el.id] || {};
      const subMouldObj = subcontractors.find((s: any) => s.id === subMould);
      const subSteelObj = subcontractors.find((s: any) => s.id === subSteel);
      const subConcObj = subcontractors.find((s: any) => s.id === subConcrete);

      mouldData.subcontractors = {
        mouldDoneBy: subMouldObj?.name || mouldData?.subcontractors?.mouldDoneBy || contractors.mouldDoneBy || "—",
        steelDoneBy: subSteelObj?.name || mouldData?.subcontractors?.steelDoneBy || contractors.steelDoneBy || "—",
        concreteDoneBy: subConcObj?.name || mouldData?.subcontractors?.concreteDoneBy || contractors.concreteDoneBy || "—",
        mouldDoneById: subMould || mouldData?.subcontractors?.mouldDoneById || contractors.mouldDoneById,
        steelDoneById: subSteel || mouldData?.subcontractors?.steelDoneById || contractors.steelDoneById,
        concreteDoneById: subConcrete || mouldData?.subcontractors?.concreteDoneById || contractors.concreteDoneById,
      };

      const dprRecords = [];

      if (toLog.includes("Mould_Prep")) {
        dprRecords.push({
          project_code: el.project_code || "PR-2401",
          element_id: el.mark,
          activity_type: "Mould_Prep",
          subcontractor_id: subMould,
          quantity: 1,
          unit: "Nos",
          status: "Approved",
          work_date: new Date().toISOString().split('T')[0]
        });
      }

      if (toLog.includes("Steel_Tied")) {
        dprRecords.push({
          project_code: el.project_code || "PR-2401",
          element_id: el.mark,
          activity_type: "Steel_Tied",
          subcontractor_id: subSteel,
          quantity: (reinTheo + strandTheo) * 1000,
          unit: "kg",
          status: "Approved",
          work_date: new Date().toISOString().split('T')[0]
        });
      }

      if (toLog.includes("Casted")) {
        dprRecords.push({
          project_code: el.project_code || "PR-2401",
          element_id: el.mark,
          activity_type: "Casted",
          subcontractor_id: subConcrete,
          quantity: concreteTheo,
          unit: "m3",
          status: "Approved",
          work_date: new Date().toISOString().split('T')[0]
        });
      }

      // Activity log is written while the stock check / element update run (not one after another)
      const dprInsert: Promise<void> =
        dprRecords.length > 0
          ? (supabase as any)
              .from("daily_progress_reports")
              .insert(dprRecords)
              .then(({ error: dprError }: any) => {
                if (dprError) console.error("DPR Insert notice:", dprError);
              })
          : Promise.resolve();

      const hasMould = Boolean(contractors.mouldDoneById || subMould || mouldData.subcontractors?.mouldDoneById);
      const hasSteel = Boolean(contractors.steelDoneById || subSteel || mouldData.subcontractors?.steelDoneById);
      const hasConc = Boolean(contractors.concreteDoneById || subConcrete || mouldData.subcontractors?.concreteDoneById);
      const allSubcontractorsLogged = hasMould && hasSteel && hasConc;

      // Concrete casting logged without "Save Consumption" first: record the consumption shown
      // on screen (typed values, else the design quantities) so the element can be Casted now.
      const consumptionAlreadySaved = Boolean(
        (mouldData?.actuals?.consumption_saved === true || mouldData?.consumption_saved === true) &&
        Number(mouldData?.actuals?.Concrete) > 0
      );
      if (!consumptionAlreadySaved && allSubcontractorsLogged) {
        const num = (v: unknown, fallback: number) => (v !== undefined && v !== "" && !isNaN(Number(v)) ? Number(v) : fallback);
        const typedDia = Object.entries(inlineRmDia[el.id] || {}).filter(([, v]) => v !== "" && !isNaN(Number(v)) && Number(v) >= 0);
        const diaKg = typedDia.reduce((a, [, v]) => a + Number(v), 0);
        const concrete = num(inlineRmConcrete[el.id], concreteTheo);
        const rein = typedDia.length > 0 ? diaKg / 1000 : num(inlineRmReinforcement[el.id], reinTheo);
        const strands = num(inlineRmStrands[el.id], strandTheo);
        if (concrete > 0) {
          mouldData.actuals = {
            ...(mouldData.actuals || {}),
            Concrete: Number(concrete.toFixed(3)),
            Reinforcement: Number(rein.toFixed(4)),
            Strands: Number(strands.toFixed(4)),
            ...(typedDia.length > 0
              ? { steelByDia: Object.fromEntries(typedDia.map(([k, v]) => [k, Number((Number(v) / 1000).toFixed(4))])) }
              : {}),
            consumption_saved: true,
          };
          mouldData.consumption_saved = true;
        }
      }

      const hasSavedConsumption = Boolean(
        (mouldData?.actuals?.consumption_saved === true || mouldData?.consumption_saved === true) &&
        Number(mouldData?.actuals?.Concrete) > 0
      );

      const canCast = allSubcontractorsLogged && hasSavedConsumption;

      // Inventory Stock Availability Check & Deduction ONLY when element actually transitions to Casted!
      if (canCast && status !== "Casted") {
        const proj = projects.find((p: any) => p.project_code === el.project_code || p.id === el.project_code);
        const targetLocation = proj?.location || "Factory";
        const invResult = await validateAndDeductCastingStock(
          [{
            ...el,
            concrete_volume: Number(mouldData?.actuals?.Concrete),
            mould_data: mouldData
          }],
          order?.po_no || orderId,
          projectDesignMixList,
          targetLocation
        );
        if (!invResult.ok) {
          toast.error(invResult.message, { duration: 9000 });
          // Save mouldData with updated subcontractors, but do NOT cast!
          await Promise.all([safeUpdateProjectElement(supabase, el, { mould_data: mouldData }), dprInsert]);
          queryClient.invalidateQueries({ queryKey: ["daily_progress_reports_for_po"] });
          queryClient.invalidateQueries({ queryKey: ["po_elements"] });
          return; // HARD BLOCK: cannot cast when stock is insufficient at target location!
        } else if (invResult.deductedMaterialsCount > 0) {
          toast.info(invResult.message);
        }
      }

      let newStatus = status;
      if (canCast) {
        newStatus = "Casted";
      } else if (hasSteel || toLog.includes("Steel_Tied")) {
        newStatus = "Steel Tied";
      } else if (hasMould || toLog.includes("Mould_Prep")) {
        newStatus = "Mould Prepared";
      }

      if (newStatus !== status || newStatus === "Casted" || mouldData) {
        const updatePayload: any = { status: newStatus };
        if (newStatus === "Casted") {
          updatePayload.casted_date = el.casted_date || new Date().toISOString().split('T')[0];
          const updatedMouldData = calculateElementActiveMargin(
            el,
            projectRateRevisionsList,
            projectRateAnalysisList,
            projectRawRatesList,
            projectDesignMixList,
            projects,
            dbRates,
            mouldData
          );
          updatePayload.mould_data = updatedMouldData;
        } else {
          updatePayload.mould_data = mouldData;
        }
        const { error: elError } = await safeUpdateProjectElement(supabase, el, updatePayload);
        if (elError) {
          console.warn("[Production Order] Element update notice:", elError);
        }
      }
      await dprInsert;

      if (newStatus === "Casted") {
        toast.success(`Activities logged! Element ${el.mark} status automatically changed to Casted.`);
      } else if (allSubcontractorsLogged && !hasSavedConsumption) {
        toast.warning(`Activities logged for ${el.mark}, but it has no concrete quantity. Enter the concrete used and click 'Save Consumption' to mark it Casted.`);
      } else {
        toast.success(`Successfully logged activities for ${el.mark}!`);
      }

      // Trigger auto-complete if all completed
      const otherCompleted = poElements.filter(other => other.id !== el.id && other.status === "Casted").length;
      if (newStatus === "Casted" && otherCompleted + 1 === poElements.length) {
        await (supabase as any).from("production_orders").update({ status: "Casted" }).eq("id", orderId);
        toast.success("All elements Casted. Production Order status updated to Casted!");
      }

      // Clear only logged subcontractors
      if (toLog.includes("Mould_Prep")) setInlineSubcontractorsMould(prev => ({ ...prev, [el.id]: "" }));
      if (toLog.includes("Steel_Tied")) setInlineSubcontractorsSteel(prev => ({ ...prev, [el.id]: "" }));
      if (toLog.includes("Casted")) setInlineSubcontractorsConcrete(prev => ({ ...prev, [el.id]: "" }));

      queryClient.invalidateQueries({ queryKey: ["daily_progress_reports_for_po"] });
      queryClient.invalidateQueries({ queryKey: ["po_raw_material_elements"] });
      queryClient.invalidateQueries({ queryKey: ["po_elements"] });
      queryClient.invalidateQueries({ queryKey: ["production_order", orderId] });
      queryClient.invalidateQueries({ queryKey: ["production_orders"] });
      queryClient.invalidateQueries({ queryKey: ["inventory_raw_materials"] });
      queryClient.invalidateQueries({ queryKey: ["inventory_transactions"] });
      queryClient.invalidateQueries({ queryKey: ["inventory_raw_materials"] });
      queryClient.invalidateQueries({ queryKey: ["inventory_transactions"] });
    } catch (e: any) {
      toast.error("Failed to log activity: " + e.message);
    } finally {
      setIsSaving(false);
    }
  };

  const { data: dbRates = DEFAULT_RATES } = useQuery({
    queryKey: ["dynamic_rates"],
    queryFn: fetchDynamicRates,
  });

  const { data: rateHistory = [] } = useQuery({
    queryKey: ["rate_history_list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("rate_history" as any)
        .select("*")
        .order("effective_date", { ascending: false });
      if (error) throw error;
      return data || [];
    }
  });

  // Fetch PO details with nested elements
  const { data: order } = useQuery({
    queryKey: ["production_order", orderId],
    queryFn: async () => {
      const isIdUuid = isUuid(orderId);
      let query = supabase
        .from("production_orders" as any)
        .select(`
          *,
          production_order_elements (
            id,
            element_id,
            production_order_id,
            project_elements (
              id,
              mark,
              name,
              type,
              sub_type,
              status,
              mould_data,
              steel_data,
              project_code,
              casted_date
            )
          )
        `);

      if (isIdUuid) {
        query = query.eq("id", orderId);
      } else {
        query = query.eq("po_no", orderId);
      }

      const { data, error } = await query.maybeSingle();
      if (error) reportLoadError("elements of this production order", error);
      if (!error && data) {
        return data as any;
      }

      // Fallback: try the other field if first didn't match
      let fallbackQuery = supabase
        .from("production_orders" as any)
        .select(`
          *,
          production_order_elements (
            id,
            element_id,
            production_order_id,
            project_elements (
              id,
              mark,
              name,
              type,
              sub_type,
              status,
              mould_data,
              steel_data,
              project_code,
              casted_date
            )
          )
        `);

      if (isIdUuid) {
        fallbackQuery = fallbackQuery.eq("po_no", orderId);
      } else {
        fallbackQuery = fallbackQuery.eq("id", orderId);
      }

      const { data: fbData } = await fallbackQuery.maybeSingle();
      if (fbData) return fbData as any;

      // Final simple fallback
      const simpleQuery = isIdUuid
        ? supabase.from("production_orders" as any).select("*").eq("id", orderId).maybeSingle()
        : supabase.from("production_orders" as any).select("*").eq("po_no", orderId).maybeSingle();
      const simpleRes = await simpleQuery;
      return (simpleRes.data || null) as any;
    }
  });

  useEffect(() => {
    if (!selectedProject && order) {
      const pCode = order.project_code || order.project;
      if (pCode) {
        const first = String(pCode).split(",")[0].trim();
        setSelectedProject(first);
      }
    }
  }, [order, selectedProject]);

  const poRates = useMemo(() => {
    return getRatesAsOf(rateHistory, order?.po_date);
  }, [rateHistory, order?.po_date]);

  // Fetch Project Rate Analysis records (Tender Estimate) for all projects
  const { data: projectRateAnalysisList = [] } = useQuery({
    queryKey: ["all_project_rate_analysis_for_po"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("project_rate_analysis")
        .select("*");
      if (error) {
        console.warn("Could not fetch project_rate_analysis:", error);
        return [];
      }
      return data || [];
    }
  });

  // Fetch Project Rate Revisions (Project Tracker / Revised Rates) for all projects
  const { data: projectRateRevisionsList = [] } = useQuery({
    queryKey: ["all_project_rate_revisions_for_po"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("project_rate_revisions")
        .select("*");
      if (error) {
        console.warn("Could not fetch project_rate_revisions:", error);
        return [];
      }
      return data || [];
    }
  });

  // Fetch Raw Material Rates for Live Concrete Cost fallback
  const { data: projectRawRatesList = [] } = useQuery({
    queryKey: ["all_project_raw_material_rates_for_po"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("project_raw_material_rates").select("*");
      if (error) return [];
      return data || [];
    }
  });

  // Fetch Design Mix Proportions for Live Concrete Cost fallback
  const { data: projectDesignMixList = [] } = useQuery({
    queryKey: ["all_project_design_mix_proportions_for_po"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("project_design_mix_proportions").select("*");
      if (error) return [];
      return data || [];
    }
  });

  // Fetch Sales Quotes for project PO rate lookups
  const { data: salesQuotesList = [] } = useQuery({
    queryKey: ["all_sales_quotes_for_po_order"],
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
            try { meta = JSON.parse(q.notes); } catch {}
          }
          return {
            ...q,
            meta
          };
        });
      } catch {
        return [];
      }
    }
  });

  // Helper to dynamically resolve Project-wise & Element-type-wise Tender Estimate & Revised Rates
  const getTenderEstimateRatesForElement = (el: any) => {
    const elProjectCode = el.project_code || "";
    const normElProjCode = elProjectCode.replace(/_detached$/, "").trim().toUpperCase();

    const proj = projects.find((p: any) => {
      const pCode = (p.project_code || "").replace(/_detached$/, "").trim().toUpperCase();
      return pCode === normElProjCode || p.id === el.project_id;
    });
    const projId = proj?.id || el.project_id;
    const projCode = elProjectCode || proj?.project_code || "";
    const cleanProjCode = projCode.replace(/_detached$/, "").trim();

    // 1. Gather all Rate Revision rows for this project (Project Tracker Breakdown tab revisions)
    let revisionRows = (projectRateRevisionsList as any[]).filter((r: any) => {
      const rProjCode = (r.project_code || "").replace(/_detached$/, "").trim().toUpperCase();
      return (projId && r.project_id === projId) || 
             (normElProjCode && rProjCode === normElProjCode);
    });

    // 2. Gather all Rate Analysis rows for this project (Tender Estimate)
    let projectRows = (projectRateAnalysisList as any[]).filter((r: any) => {
      const rProjCode = (r.project_code || "").replace(/_detached$/, "").trim().toUpperCase();
      return (projId && r.project_id === projId) || 
             (normElProjCode && rProjCode === normElProjCode);
    });

    const elTypeStr = (el.type || "").trim().toUpperCase();
    const elSubTypeStr = (el.sub_type || "").trim().toUpperCase();
    const elMarkStr = (el.mark || "").trim().toUpperCase();

    const isRowMatch = (rowName: string) => {
      const rName = (rowName || "").trim().toUpperCase();
      if (!rName) return false;
      if (rName === elTypeStr || rName === elSubTypeStr || rName === elMarkStr) return true;
      if (elTypeStr && (rName.includes(elTypeStr) || elTypeStr.includes(rName))) return true;
      if (elSubTypeStr && (rName.includes(elSubTypeStr) || elSubTypeStr.includes(rName))) return true;
      
      if ((elTypeStr.includes("WALL") || elSubTypeStr.includes("WALL") || elMarkStr.startsWith("PW-") || elMarkStr.startsWith("CW-")) && rName.includes("WALL")) return true;
      if ((elTypeStr.includes("SLAB") || elSubTypeStr.includes("SLAB") || elMarkStr.startsWith("S-") || elMarkStr.startsWith("SS-")) && rName.includes("SLAB")) return true;
      if ((elTypeStr.includes("BEAM") || elSubTypeStr.includes("BEAM") || elMarkStr.startsWith("B-")) && rName.includes("BEAM")) return true;
      if ((elTypeStr.includes("COLUMN") || elSubTypeStr.includes("COLUMN") || elMarkStr.startsWith("C-")) && rName.includes("COLUMN")) return true;
      if ((elTypeStr.includes("HCS") || elSubTypeStr.includes("HCS") || elMarkStr.startsWith("HCS-")) && rName.includes("HCS")) return true;
      if ((elTypeStr.includes("STAIR") || elSubTypeStr.includes("STAIR") || elMarkStr.startsWith("ST-")) && rName.includes("STAIR")) return true;
      if ((elTypeStr.includes("FOOTING") || elSubTypeStr.includes("FOOTING") || elMarkStr.startsWith("F-")) && rName.includes("FOOTING")) return true;
      if ((elTypeStr.includes("TANK") || elSubTypeStr.includes("TANK") || elMarkStr.includes("TK") || elMarkStr.includes("TANK")) && (rName.includes("TANK") || rName.includes("WATER") || rName.includes("CONCRETE") || rName.includes("STEEL"))) return true;
      return false;
    };

    let concreteRate: number | undefined;
    let steelRate: number | undefined;

    // Check Project Tracker Revisions first (highest priority for revised rates)
    // Sort revisions chronologically descending (latest first)
    const sortedRevisions = [...revisionRows].sort((a: any, b: any) => {
      const dateA = new Date(a.effective_date || a.effectiveDate || a.created_at || 0).getTime();
      const dateB = new Date(b.effective_date || b.effectiveDate || b.created_at || 0).getTime();
      return dateB - dateA;
    });

    const matchedRevision = sortedRevisions.find((r: any) => isRowMatch(r.element_name || r.name || r.revisionName));
    if (matchedRevision) {
      if (matchedRevision.concrete_revised && Number(matchedRevision.concrete_revised) > 0) concreteRate = Number(matchedRevision.concrete_revised);
      else if (matchedRevision.concreteRate && Number(matchedRevision.concreteRate) > 0) concreteRate = Number(matchedRevision.concreteRate);

      if (matchedRevision.steel_revised && Number(matchedRevision.steel_revised) > 0) steelRate = Number(matchedRevision.steel_revised);
      else if (matchedRevision.steelRatePerTn && Number(matchedRevision.steelRatePerTn) > 0) steelRate = Number(matchedRevision.steelRatePerTn) / 1000;
      else if (matchedRevision.steelRate && Number(matchedRevision.steelRate) > 0) steelRate = Number(matchedRevision.steelRate) > 1000 ? Number(matchedRevision.steelRate) / 1000 : Number(matchedRevision.steelRate);
    }

    // Check Tender Estimate Rate Analysis rows
    const matchedRow = projectRows.find((r: any) => isRowMatch(r.element_name || r.item_description || r.item || r.name));
    if (matchedRow) {
      if (!concreteRate && matchedRow.concrete_revised && Number(matchedRow.concrete_revised) > 0) concreteRate = Number(matchedRow.concrete_revised);
      if (!concreteRate && matchedRow.concrete && Number(matchedRow.concrete) > 0) concreteRate = Number(matchedRow.concrete);

      if (!steelRate && matchedRow.steel_revised && Number(matchedRow.steel_revised) > 0) steelRate = Number(matchedRow.steel_revised);
      if (!steelRate && matchedRow.steel && Number(matchedRow.steel) > 0) steelRate = Number(matchedRow.steel);
    }

    // Also check item-level rate rows from rate analysis (e.g. Concrete, Steel)
    if (!concreteRate) {
      const cRow = projectRows.find((r: any) => {
        const n = (r.element_name || r.item_description || r.item || r.name || "").trim().toUpperCase();
        return n === "CONCRETE" || n.includes("CONCRETE");
      });
      if (cRow) {
        const val = Number(cRow.unit_rate || cRow.unitRate || cRow.rate || cRow.concrete || cRow.concrete_revised || 0);
        if (val > 0) concreteRate = val;
      }
    }

    if (!steelRate) {
      const sRow = projectRows.find((r: any) => {
        const n = (r.element_name || r.item_description || r.item || r.name || "").trim().toUpperCase();
        return n === "STEEL" || n.includes("STEEL") || n.includes("REINFORCEMENT");
      });
      if (sRow) {
        const val = Number(sRow.unit_rate || sRow.unitRate || sRow.rate || sRow.steel || sRow.steel_revised || 0);
        if (val > 0) steelRate = val > 1000 ? val / 1000 : val;
      }
    }

    if (steelRate && steelRate > 1000) {
      steelRate = steelRate / 1000;
    }

    // 3. Check Linked Sales Quote for project PO rates
    const linkedQuote = (salesQuotesList as any[]).find((q: any) => {
      const pCode = (cleanProjCode || "").toLowerCase().trim();
      const pName = (proj?.project_name || "").toLowerCase().trim();
      const qRef = (q.converted_ref_no || "").toLowerCase().trim();
      const qProj = (q.project_code || "").toLowerCase().trim();
      const qCust = (q.customer_name || q.meta?.customer_name || "").toLowerCase().trim();
      const qProd = (q.product_name || q.meta?.product_name || q.meta?.project_title || "").toLowerCase().trim();
      const qNo = (q.quote_no || "").toLowerCase().trim();

      if (qRef && pCode && (qRef === pCode || pCode.includes(qRef))) return true;
      if (qProj && pCode && (qProj === pCode || pCode.includes(qProj))) return true;
      if (qNo && pName && pName.includes(qNo)) return true;
      if (qCust && pName && pName.includes(qCust)) {
        if (qProd && pName.includes(qProd.split(/\s+/)[0])) return true;
        return true;
      }
      return false;
    });

    if (linkedQuote) {
      const qtb = linkedQuote.table_rate_breakdown || linkedQuote.meta?.table_rate_breakdown;
      const qConc = Number(qtb?.concreteRate || linkedQuote.concrete_rate_per_m3 || linkedQuote.meta?.concrete_rate_per_m3);
      if (!concreteRate && qConc > 0) concreteRate = qConc;

      const qSteelTn = Number(linkedQuote.meta?.raw_rates?.steelRatePerTn || (qtb?.steelRate ? qtb.steelRate * 1000 : 0));
      const qSteelKg = qSteelTn > 0 ? qSteelTn / 1000 : Number(qtb?.steelRate || linkedQuote.meta?.table_rate_breakdown?.steelRate);
      if (!steelRate && qSteelKg > 0) steelRate = qSteelKg;
    }

    // 4. Check Project Raw Material Rates & Design Mix Proportions
    if (!concreteRate || !steelRate) {
      const projRawRates = (projectRawRatesList as any[]).filter((r: any) => {
        const rCode = (r.project_code || "").replace(/_detached$/, "").trim().toUpperCase();
        return rCode === normElProjCode;
      });
      const rawSteel = projRawRates.find((r: any) => (r.item || "").toLowerCase() === "steel");
      if (!steelRate && rawSteel?.rate && Number(rawSteel.rate) > 0) {
        steelRate = Number(rawSteel.rate) > 1000 ? Number(rawSteel.rate) / 1000 : Number(rawSteel.rate);
      }
    }

    // Fallbacks to default baseline rates
    const mixGrade = (typeof el.mould_data === 'string' ? JSON.parse(el.mould_data || '{}') : (el.mould_data || {}))?.info?.mixDesign || el.grade || "M40";
    const baseGrade = mixGrade.toUpperCase() in (poRates?.mixRates || {}) ? mixGrade.toUpperCase() : "M40";

    const defaultConc = poRates?.mixRates?.[baseGrade] || 4538;
    const defaultSteel = (poRates?.steelBasicPerTonne || 55000) / 1000;

    return {
      concreteRate: concreteRate || defaultConc,
      steelRate: steelRate || defaultSteel,
    };
  };

  // Fetch subcontractors to lookup company name
  const { data: subcontractors = [] } = useQuery({
    queryKey: ["subcontractors_all_po"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("subcontractor_master" as any)
        .select("*");

      const dbList = (data || []).map((s: any) => ({
        id: s.id,
        name: s.company_name || s.companyName || s.contractorName || s.contactPerson || "Unknown Subcontractor",
      }));

      // Merge with initialSubcontractors to ensure mock ones are there
      const result = [...dbList];
      initialSubcontractors.forEach((s: any) => {
        if (!result.find(r => r.id === s.id)) {
          result.push({
            id: s.id,
            name: s.companyName || s.contractorName,
          });
        }
      });
      return result;
    }
  });

  // Fetch DPRs (approved)
  const { data: dprs = [] } = useQuery({
    queryKey: ["daily_progress_reports_for_po"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("daily_progress_reports" as any)
        .select("*")
        .eq("status", "Approved");
      if (error) {
        console.warn("Error fetching daily progress reports, using empty array:", error);
        return [];
      }
      return data || [];
    }
  });

  // Helper functions for planned/actual volume and steel calculations
  const getPlannedVolume = (el: any) => {
    if (!el) return 0;
    if (el.volume !== undefined && el.volume !== null && el.volume !== "" && Number(el.volume) > 0) {
      return Number(el.volume);
    }
    const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data || '{}') : (el.mould_data || {});
    if (mouldData?.volume && Number(mouldData.volume) > 0) return Number(mouldData.volume);
    if (mouldData?.info?.volume && Number(mouldData.info.volume) > 0) return Number(mouldData.info.volume);
    if (mouldData?.dims?.vol && Number(mouldData.dims.vol) > 0) return Number(mouldData.dims.vol);
    if (mouldData?.paramValues?.volume && Number(mouldData.paramValues.volume) > 0) return Number(mouldData.paramValues.volume);
    if (mouldData?.matValues?.concrete_volume && Number(mouldData.matValues.concrete_volume) > 0) return Number(mouldData.matValues.concrete_volume);
    if (mouldData?.physical?.volume && Number(mouldData.physical.volume) > 0) return Number(mouldData.physical.volume);
    if (el.concrete_volume && Number(el.concrete_volume) > 0) return Number(el.concrete_volume);

    let l = Number(mouldData?.info?.length || mouldData?.dims?.l || mouldData?.paramValues?.overall_length || el.length || 0);
    let w = Number(mouldData?.info?.width || mouldData?.dims?.w || mouldData?.paramValues?.overall_width || el.width || 0);
    let h = Number(mouldData?.info?.height || mouldData?.dims?.h || mouldData?.paramValues?.overall_height || el.height || 0);
    if (l > 50) l = l / 1000;
    if (w > 50) w = w / 1000;
    if (h > 50) h = h / 1000;
    if (l && w && h) return Math.round(l * w * h * 100) / 100;
    return 0;
  };

  const getActualVolume = (el: any) => {
    const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data || '{}') : (el.mould_data || {});
    if (mouldData?.actuals && mouldData.actuals["Concrete"]) {
      return Number(mouldData.actuals["Concrete"] || 0);
    }
    return 0;
  };

  const getPlannedSteel = (el: any) => {
    if (!el) return 0;
    // Design steel in MT from fields with a fixed unit (see @/lib/steel-units); no guessing from the number's size
    return getElementDesignSteelKg(el) / 1000;
  };

  const getActualSteel = (el: any) => {
    const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data) : (el.mould_data || {});
    let actualSteelKg = 0;
    const plannedMT = getPlannedSteel(el);

    ["Reinforcement", "Strands", "Weldmesh"].forEach(cat => {
      if (mouldData?.actuals && mouldData.actuals[cat]) {
        const actVal = Number(mouldData.actuals[cat]);
        if (!isNaN(actVal) && actVal > 0) {
          if (cat === "Reinforcement" && isCorruptedActualReinMT(actVal, plannedMT)) {
            actualSteelKg += plannedMT * 1000;
          } else if (cat === "Weldmesh") {
            actualSteelKg += actVal;
          } else {
            actualSteelKg += (actVal * 1000); // Convert Tonnes to kg
          }
        }
      }
    });

    return actualSteelKg / 1000; // Return in MT
  };

  const getSurfaceArea = (el: any) => {
    if (!el) return "0.00";
    if (el.formwork_area && Number(el.formwork_area) > 0) {
      return Number(el.formwork_area).toFixed(2);
    }
    const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data || '{}') : (el.mould_data || {});
    if (mouldData?.formwork_area && Number(mouldData.formwork_area) > 0) {
      return Number(mouldData.formwork_area).toFixed(2);
    }
    if (mouldData?.info?.surfaceArea && Number(mouldData.info.surfaceArea) > 0) {
      return Number(mouldData.info.surfaceArea).toFixed(2);
    }
    if (mouldData?.surfaceArea && Number(mouldData.surfaceArea) > 0) {
      return Number(mouldData.surfaceArea).toFixed(2);
    }
    if (mouldData?.paramValues?.surface_area && Number(mouldData.paramValues.surface_area) > 0) {
      return Number(mouldData.paramValues.surface_area).toFixed(2);
    }
    if (mouldData?.paramValues?.mould_area && Number(mouldData.paramValues.mould_area) > 0) {
      return Number(mouldData.paramValues.mould_area).toFixed(2);
    }
    if (mouldData?.dims?.surfaceArea && Number(mouldData.dims.surfaceArea) > 0) {
      return Number(mouldData.dims.surfaceArea).toFixed(2);
    }
    if (mouldData?.info?.area && Number(mouldData.info.area) > 0) {
      return Number(mouldData.info.area).toFixed(2);
    }
    if (mouldData?.paramValues?.area && Number(mouldData.paramValues.area) > 0) {
      return Number(mouldData.paramValues.area).toFixed(2);
    }

    const pv = mouldData?.paramValues || {};
    let l = Number(pv.length || mouldData?.info?.length || el.length) || 0;
    let w = Number(pv.width || mouldData?.info?.width || el.width) || 0;
    let t = Number(pv.thickness || mouldData?.info?.thickness || el.thickness) || 0;
    if (l > 50) l = l / 1000;
    if (w > 50) w = w / 1000;
    if (t > 50) t = t / 1000;

    if (l > 0 && w > 0 && t > 0) {
      return (2 * ((l * w) + (l * t) + (w * t))).toFixed(2);
    }
    return "0.00";
  };

  const isCompleted = useMemo(() => {
    return order?.status === "Casted" || order?.status === "Completed";
  }, [order?.status]);

  // Fetch all projects (strictly from Supabase)
  const { data: projects = [] } = useQuery({
    queryKey: ["project_master"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any).from("project_master").select("*").order("created_at", { ascending: false });
        if (!error && data) return data;
      } catch (err) {
        console.warn("Supabase project_master error:", err);
      }
      return [];
    }
  });

  // Fetch elements based on selected project
  const { data: projectElements = [] } = useQuery({
    queryKey: ["project_elements_for_po", selectedProject],
    queryFn: async () => {
      if (!selectedProject) return [];
      const code = selectedProject.trim();
      const matchedProj = projects.find((p: any) =>
        p.project_code === code ||
        p.id === code ||
        (p.project_name && p.project_name.toLowerCase() === code.toLowerCase())
      );
      const projCode = matchedProj?.project_code || code;
      const clean = projCode.replace(/^PR-?/i, "").replace(/^WT-?/i, "").replace(/^DR-?/i, "");
      const codeVariants = Array.from(new Set([
        projCode,
        code,
        clean,
        `WT-${clean}`,
        `PR-${clean}`,
        `DR-${clean}`,
        matchedProj?.id,
        matchedProj?.project_name,
      ])).filter(Boolean);

      let list: any[] = [];
      try {
        const { data, error } = await supabase
          .from("project_elements" as any)
          .select("*")
          .in("project_code", codeVariants)
          .order("created_at", { ascending: false });
        if (!error && data && data.length > 0) {
          list = data;
        }
      } catch (err) {
        console.warn("Supabase query error:", err);
      }

      // If list has __LAYOUT_3D__ elements, check if mould_data has elements or boxes
      const layoutRows = list.filter((e: any) => e.mark === "__LAYOUT_3D__");
      for (const lr of layoutRows) {
        const md = typeof lr.mould_data === "string" ? JSON.parse(lr.mould_data || "{}") : (lr.mould_data || {});
        // If md.elements array was stored by configurator (contains real elements):
        if (Array.isArray(md.elements) && md.elements.length > 0) {
          md.elements.forEach((subEl: any) => {
            if (!list.some(x => x.id === subEl.id || (x.mark && x.mark === subEl.mark))) {
              list.push({
                ...subEl,
                id: subEl.id || `${lr.id}-${subEl.mark}`,
                project_code: subEl.project_code || projCode,
                status: subEl.status || "Planned",
              });
            }
          });
        } else if (Array.isArray(md.boxes) && md.boxes.length > 0) {
          // If 3D boxes exist (strictly concrete only, exclude water)
          const concreteBoxes = md.boxes.filter((b: any) => b.layer !== "water" && b.group !== "Water");
          concreteBoxes.forEach((b: any, idx: number) => {
            const boxMark = b.element_mark || b.mark || `PNL-${String(idx + 1).padStart(2, "0")}`;
            if (!list.some(x => x.mark === boxMark)) {
              list.push({
                id: `${lr.id}-box-${idx}`,
                mark: boxMark,
                name: b.element_name || b.name || boxMark,
                type: b.element_type || b.group || "Precast Element",
                sub_type: b.group || "Precast Element",
                floor: "Ground Level",
                project_code: projCode,
                concrete_grade: md.inputs?.grade || "M40",
                grade: md.inputs?.grade || "M40",
                length: b.w || b.length,
                width: b.d || b.width,
                height: b.h || b.height,
                volume: b.volume || ((Number(b.w || 0) * Number(b.d || 0) * Number(b.h || 0)) / 1e9).toFixed(3),
                status: "Planned",
              });
            }
          });
        }
      }

      // CRITICAL: Filter out __LAYOUT_3D__ placeholder! It is a 3D layout model record, not a casting element!
      const realElements = list.filter((e: any) => e.mark !== "__LAYOUT_3D__");
      return realElements;
    },
    enabled: !!selectedProject,
  });

  // Fetch elements currently linked to this PO
  const { data: rawPoElements = [] } = useQuery({
    queryKey: ["po_elements", orderId, order?.id, order?.po_no, order?.project, order?.project_code, order?.status],
    enabled: !!order,
    queryFn: async () => {
      // 1. First priority: Check if elements were already loaded directly on order via nested relation
      const rawOrderElements = (order as any)?.production_order_elements;
      if (Array.isArray(rawOrderElements) && rawOrderElements.length > 0) {
        const nestedElements = rawOrderElements
          .map((pe: any) => pe?.project_elements)
          .filter((el: any) => el && el.mark !== "__LAYOUT_3D__");

        if (nestedElements.length > 0) {
          const seen = new Set<string>();
          const deduped: any[] = [];
          for (const el of (nestedElements as any[])) {
            const key = el.id || `${el.project_code}_${el.mark}`;
            if (!seen.has(key)) {
              seen.add(key);
              deduped.push(el);
            }
          }
          if (deduped.length > 0) return deduped;
        }
      }

      // 2. Query production_order_elements - ONLY pass valid UUIDs to production_order_id
      const searchUuids = [order?.id, orderId].filter(id => isUuid(id)) as string[];
      let elementIds: string[] = [];

      if (searchUuids.length > 0) {
        try {
          const { data, error } = await supabase
            .from("production_order_elements" as any)
            .select("element_id")
            .in("production_order_id", searchUuids);

          if (!error && data && data.length > 0) {
            elementIds = data.map((d: any) => d.element_id).filter(Boolean);
          }
        } catch (err) {
          console.warn("Supabase mapping query notice:", err);
        }
      }

      // If element IDs found from junction table, fetch their full rows
      if (elementIds.length > 0) {
        elementIds = Array.from(new Set(elementIds));
        try {
          const { data: elementsData, error: elementsError } = await supabase
            .from("project_elements" as any)
            .select("*")
            .in("id", elementIds);

          if (!elementsError && elementsData && elementsData.length > 0) {
            const seen = new Set<string>();
            const deduped: any[] = [];
            for (const el of (elementsData as any[])) {
              const key = el.id || `${el.project_code}_${el.mark}`;
              if (!seen.has(key) && el.mark !== "__LAYOUT_3D__") {
                seen.add(key);
                deduped.push(el);
              }
            }
            if (deduped.length > 0) return deduped;
          }
        } catch (elementsError) {
          console.warn("Supabase elements query notice:", elementsError);
        }
      }

      // 3. Self-healing / discovery: Check elements by project code or costing_rates
      if (order) {
        try {
          const rawProjectCodes = [
            order.project,
            order.project_code,
            ...(Array.isArray(order.projects) ? order.projects : [])
          ].flatMap((p: any) => typeof p === 'string' ? p.split(',') : (p ? [p] : [])).map((s: string) => s.trim()).filter(Boolean);

          let allProjEls: any[] = [];

          if (rawProjectCodes.length > 0) {
            const codeVariants = new Set<string>();
            rawProjectCodes.forEach(c => {
              const clean = c.replace(/^PR-?/i, "").replace(/^WT-?/i, "").replace(/^DR-?/i, "");
              codeVariants.add(c);
              codeVariants.add(clean);
              codeVariants.add(`PR-${clean}`);
              codeVariants.add(`WT-${clean}`);
              codeVariants.add(`DR-${clean}`);
            });
            const projectCodes = Array.from(codeVariants);

            const { data: projElements, error: pErr } = await (supabase as any)
              .from("project_elements")
              .select("*")
              .in("project_code", projectCodes);

            if (!pErr && projElements) {
              allProjEls = projElements;
            }
          }

          // If no elements yet by project_code, check for costing_rates matching this PO globally
          if (allProjEls.length === 0) {
            const { data: anyElements } = await (supabase as any)
              .from("project_elements")
              .select("*")
              .neq("mark", "__LAYOUT_3D__")
              .limit(500);
            allProjEls = anyElements || [];
          }

          if (allProjEls.length > 0) {
            // Check costing_rates stamped with po_id or po_no
            const matchedByRate = allProjEls.filter((el: any) => {
              if (el.mark === "__LAYOUT_3D__") return false;
              const mData = typeof el.mould_data === "string" ? JSON.parse(el.mould_data || "{}") : (el.mould_data || {});
              const cr = mData.costing_rates;
              return cr && (cr.po_id === orderId || cr.po_id === order.id || (order.po_no && cr.po_no === order.po_no));
            });

            let candidates = matchedByRate;
            const count = Number(order.elements || order.total_elements || order.element_count || 0);

            if (candidates.length === 0 && count > 0) {
              const targetStatus = order.status === "Casted" || order.status === "Completed" ? "Casted" : "In Production";
              const matchingStatusEls = allProjEls.filter((el: any) => el.mark !== "__LAYOUT_3D__" && (el.status === targetStatus || el.status === "Casted" || el.status === "In Production"));
              if (matchingStatusEls.length > 0) {
                candidates = matchingStatusEls.slice(0, count);
              } else {
                candidates = allProjEls.filter((el: any) => el.mark !== "__LAYOUT_3D__").slice(0, count);
              }
            }

            if (candidates.length > 0) {
              const seen = new Set<string>();
              const deduped: any[] = [];
              for (const el of candidates) {
                const key = el.id || `${el.project_code}_${el.mark}`;
                if (!seen.has(key) && el.mark !== "__LAYOUT_3D__") {
                  seen.add(key);
                  deduped.push(el);
                }
              }
              if (deduped.length > 0) return deduped;
            }
          }

          // 4. Fallback: If still no elements, synthesize elements if order has element count
          const count = Number(order.elements || order.total_elements || order.element_count || 0);
          if (count > 0) {
            const totalVol = Number(order.concrete) || (count * 0.40);
            const totalSteel = Number(order.steel) || (count * 0.050);
            const unitVol = Number((totalVol / count).toFixed(2));
            const unitSteelMT = Number((totalSteel / count).toFixed(3));
            const isOrderCasted = order.status === "Casted" || order.status === "Completed";
            const synthElements: any[] = [];
            for (let i = 1; i <= count; i++) {
              const pad = String(i).padStart(2, "0");
              const mark = `${order.po_no || "PO"}-${pad}`;
              synthElements.push({
                id: `${order.id || orderId}-syn-${i}`,
                mark,
                name: `${order.bay || "Precast Element"} Unit ${i}`,
                project_code: order.project || order.project_code || "PR-2401",
                type: order.bay || "Precast Element",
                sub_type: order.bay || "Precast Element",
                floor: "Ground Level",
                status: isOrderCasted ? "Casted" : (order.status || "Planned"),
                casted_date: isOrderCasted ? (order.po_date || new Date().toISOString().split("T")[0]) : null,
                mould_data: {
                  physical: {
                    volume: unitVol,
                  },
                  actuals: isOrderCasted ? {
                    Concrete: unitVol,
                    Reinforcement: unitSteelMT,
                  } : {},
                  info: {
                    mixDesign: "M40",
                    drawingNo: `${mark}_M`,
                  }
                },
                steel_data: {
                  totalWeightKg: Math.round(unitSteelMT * 1000),
                  info: {
                    drawingNo: `${mark}_S`,
                  }
                }
              });
            }
            return synthElements;
          }
        } catch (healErr) {
          console.warn("Self-healing PO elements notice:", healErr);
        }
      }

      // Deduplicate IDs
      elementIds = Array.from(new Set(elementIds));
      if (elementIds.length === 0) return [];

      let list: any[] = [];
      try {
        const { data: elementsData, error: elementsError } = await supabase
          .from("project_elements" as any)
          .select("*")
          .in("id", elementIds);

        if (!elementsError && elementsData && elementsData.length > 0) {
          list = elementsData;
        }
      } catch (elementsError) {
        console.warn("Supabase elements query notice:", elementsError);
      }

      // Deduplicate elements by ID and by project_code + mark
      const seen = new Set<string>();
      const deduped: any[] = [];
      for (const el of list) {
        const key = el.id || `${el.project_code}_${el.mark}`;
        if (!seen.has(key) && el.mark !== "__LAYOUT_3D__") {
          seen.add(key);
          deduped.push(el);
        }
      }
      return deduped;
    }
  });

  const poElements = rawPoElements as any[];

  // Projects present in this PO with their configured rates
  const orderProjects = useMemo(() => {
    const codeSet = new Set<string>();
    (poElements || []).forEach((el: any) => {
      if (el.project_code) codeSet.add(el.project_code);
    });
    if (codeSet.size === 0 && order?.project_code) {
      codeSet.add(order.project_code);
    }
    return Array.from(codeSet).map(code => {
      const proj = projects.find((p: any) => p.project_code === code || p.id === code);
      const name = proj?.project_name || code;
      const rate = getProjectRate(code, name);
      const elementCount = (poElements || []).filter((el: any) => el.project_code === code).length;
      return {
        code,
        name,
        rate,
        elementCount
      };
    });
  }, [poElements, order?.project_code, projects, isRateSettingsOpen]);

  // Synchronize rate groups when opening the dialog
  useEffect(() => {
    if (isRateSettingsOpen && orderProjects.length > 0) {
      const hasAssigned = rateConfigs.some(c => c.selectedElements.length > 0);
      if (!hasAssigned) {
        setRateConfigs(orderProjects.map((p, idx) => {
          const defaultMouldType = p.rate.mouldRates?.find(m => m.isDefault) || p.rate.mouldRates?.[0];
          return {
            id: `group-${idx + 1}`,
            projectCode: p.code,
            mouldRateTypeId: defaultMouldType?.id || "mould-flat",
            mouldRateTypeName: defaultMouldType?.name || "Flat Surface Wall (Standard)",
            mouldLab: String(defaultMouldType?.rate ?? p.rate.mouldRate),
            steelLab: String(p.rate.steelRate),
            concLab: String(p.rate.concreteRate),
            selectedElements: (poElements || [])
              .filter((el: any) => el.project_code === p.code || (!el.project_code && idx === 0))
              .map((el: any) => el.id)
          };
        }));
      }
    }
  }, [isRateSettingsOpen, orderProjects, poElements]);

  // Map element ID/mark to contractor names for each activity type
  const elementContractorsMap = useMemo(() => {
    const map: Record<string, { mouldDoneBy: string; steelDoneBy: string; concreteDoneBy: string; mouldDoneById?: string; steelDoneById?: string; concreteDoneById?: string }> = {};
    poElements.forEach((el: any) => {
      const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data || '{}') : (el.mould_data || {});
      const storedSubs = mouldData?.subcontractors || {};
      map[el.id] = {
        mouldDoneBy: storedSubs.mouldDoneBy || "—",
        steelDoneBy: storedSubs.steelDoneBy || "—",
        concreteDoneBy: storedSubs.concreteDoneBy || "—",
        mouldDoneById: storedSubs.mouldDoneById,
        steelDoneById: storedSubs.steelDoneById,
        concreteDoneById: storedSubs.concreteDoneById,
      };
    });

    dprs.forEach((d: any) => {
      const cleanDprProj = (d.project_code || "").replace(/^(PR-|WT-|DR-)/i, "");
      const el = poElements.find((e: any) => {
        const cleanElProj = (e.project_code || "").replace(/^(PR-|WT-|DR-)/i, "");
        const projMatches = !d.project_code || !e.project_code || cleanElProj === cleanDprProj || e.project_code === d.project_code;
        return (e.mark === d.element_id || e.id === d.element_id) && projMatches;
      });
      if (!el || !map[el.id]) return;
      const sub = subcontractors.find((s: any) => s.id === d.subcontractor_id);
      const subName = sub?.name || "Unknown";
      
      if (d.activity_type === "Mould_Prep") { map[el.id].mouldDoneBy = subName; map[el.id].mouldDoneById = d.subcontractor_id; }
      if (d.activity_type === "Steel_Tied") { map[el.id].steelDoneBy = subName; map[el.id].steelDoneById = d.subcontractor_id; }
      if (d.activity_type === "Casted") { map[el.id].concreteDoneBy = subName; map[el.id].concreteDoneById = d.subcontractor_id; }
    });
    return map;
  }, [dprs, subcontractors, poElements]);

  const nonStandardCosts = useMemo(() => {
    const ns: Record<string, { type: string, amount: number, subcontractorId?: string }[]> = {};
    if (!poElements) return ns;

    const allDprs = dprs || [];

    allDprs.forEach((d: any) => {
      if (d.activity_type && (d.activity_type.startsWith("Non_Standard") || d.activity_type.toLowerCase().includes("non_standard") || d.activity_type.toLowerCase().includes("non-standard"))) {
        const el = poElements.find((e: any) => 
          (e.mark && d.element_id && String(e.mark).trim().toLowerCase() === String(d.element_id).trim().toLowerCase()) ||
          (e.id && d.element_id && String(e.id).trim().toLowerCase() === String(d.element_id).trim().toLowerCase()) ||
          (e.name && d.element_id && String(e.name).trim().toLowerCase() === String(d.element_id).trim().toLowerCase())
        );
        if (el) {
          if (!ns[el.id]) ns[el.id] = [];

          const nsType = d.activity_type.startsWith("Non_Standard_")
            ? d.activity_type.substring("Non_Standard_".length)
            : d.activity_type.substring("Non_Standard".length) || "Other";
          ns[el.id].push({
            type: nsType,
            amount: Number(d.quantity),
            subcontractorId: d.subcontractor_id || undefined
          });
        }
      }
    });
    return ns;
  }, [dprs, poElements, localRefresh]);

  // Extract unique element types, zones, and floors for the dropdown
  const { uniqueElementTypes, uniqueZones, uniqueFloors } = useMemo(() => {
    const types = new Set<string>();
    const zones = new Set<string>();
    const floorsMap = new Map<string, { label: string; sortOrder: number }>();

    projectElements.forEach((el: any) => {
      const subType = el.sub_type || parseElementTypeFromMark(el.mark).sub_type || el.type;
      if (subType) types.add(subType);

      if (el.zone) zones.add(el.zone);

      const { floor: parsedFloor, sortOrder } = parseFloorFromMark(el.mark, el.floor);
      if (parsedFloor) {
        floorsMap.set(parsedFloor, { label: parsedFloor, sortOrder });
      }
    });

    const sortedFloors = Array.from(floorsMap.values())
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((f) => f.label);

    return {
      uniqueElementTypes: Array.from(types).sort(),
      uniqueZones: Array.from(zones).sort(),
      uniqueFloors: sortedFloors,
    };
  }, [projectElements]);

  // Filter elements to display after build is clicked
  const displayedElements = useMemo(() => {
    if (!hasBuilt) return [];
    let els = projectElements.filter((el: any) => el.status === "Planned" || !el.status || el.status === "Pending");

    if (selectedElementType && selectedElementType !== "All") {
      els = els.filter((el: any) => {
        const subType = el.sub_type || parseElementTypeFromMark(el.mark).sub_type || el.type;
        return subType === selectedElementType || el.type === selectedElementType;
      });
    }

    if (selectedZone && selectedZone !== "All") {
      els = els.filter((el: any) => el.zone === selectedZone);
    }

    if (selectedFloor && selectedFloor !== "All") {
      els = els.filter((el: any) => {
        const { floor: parsedFloor } = parseFloorFromMark(el.mark, el.floor);
        return (
          parsedFloor === selectedFloor ||
          el.floor === selectedFloor ||
          el.floor?.toUpperCase() === selectedFloor.toUpperCase()
        );
      });
    }

    if (searchMark) {
      els = els.filter((el: any) => (el.mark || "").toLowerCase().includes(searchMark.toLowerCase()));
    }

    return els.sort((a: any, b: any) => {
      const floorA = parseFloorFromMark(a.mark, a.floor).sortOrder;
      const floorB = parseFloorFromMark(b.mark, b.floor).sortOrder;
      if (floorA !== floorB) return floorA - floorB;
      return (a.mark || "").localeCompare(b.mark || "");
    });
  }, [hasBuilt, projectElements, selectedElementType, selectedZone, selectedFloor, searchMark]);

  const sortedPoElements = useMemo(() => {
    return [...poElements].sort((a: any, b: any) => {
      const projA = projects.find((p: any) => p.project_code === a.project_code)?.project_name || a.project_code || "";
      const projB = projects.find((p: any) => p.project_code === b.project_code)?.project_name || b.project_code || "";

      const projCompare = projA.localeCompare(projB);
      if (projCompare !== 0) return projCompare;

      const markA = a.mark || "";
      const markB = b.mark || "";
      return markA.localeCompare(markB);
    });
  }, [poElements, projects]);

  const handleBuild = () => {
    if (!selectedProject) {
      toast.error("Please select a project first");
      return;
    }
    setHasBuilt(true);
    setSelectedElements([]);
  };

  const handleSaveElements = async () => {
    if (selectedElements.length === 0) return;

    if (isCompleted) {
      toast.error("This Production Order has been completed/casted. You cannot add new elements to it.");
      return;
    }

    setIsSaving(true);
    try {
      // 1. Ensure all selected elements exist in Supabase project_elements (avoid FK constraint failures)
      const mappedElementIds: string[] = [];
      for (const elId of selectedElements) {
        const el = (projectElements as any[]).find((e: any) => e.id === elId);
        if (el) {
          const { newId } = await safeUpdateProjectElement(supabase, el, { status: "In Production" });
          mappedElementIds.push(newId || elId);
        } else {
          mappedElementIds.push(elId);
        }
      }

      // 2. Insert only newly added elements into mapping table in Supabase Cloud
      const existingElementIds = new Set((poElements || []).map((e: any) => e.id));
      const newElementIds = mappedElementIds.filter(id => !existingElementIds.has(id));
      const targetPoUuid = (order?.id && isUuid(order.id)) ? order.id : (isUuid(orderId) ? orderId : null);
      const records = targetPoUuid
        ? newElementIds.map(elId => ({
            production_order_id: targetPoUuid,
            element_id: elId
          }))
        : [];

      if (records.length > 0) {
        try {
          const { error: mappingError } = await supabase
            .from("production_order_elements" as any)
            .insert(records);
          if (mappingError) {
            console.warn("Supabase mapping insert notice:", mappingError.message);
          }
        } catch (mapErr) {
          console.warn("Supabase mapping error:", mapErr);
        }
      }

      // 3. Update element statuses and stamp immutable PO costing rates directly in Supabase Cloud
      for (const elId of selectedElements) {
        const el = (projectElements as any[]).find((e: any) => e.id === elId);
        const mouldData = typeof el?.mould_data === 'string' ? JSON.parse(el?.mould_data || '{}') : (el?.mould_data || {});
        const tenderRates = el ? getTenderEstimateRatesForElement(el) : null;
        let ratesSource = "tender";
        let cRate = tenderRates?.concreteRate || 4538;
        let sRate = tenderRates?.steelRate || 61;

        const newCostingRates = {
          ...(mouldData.costing_rates || {}),
          concreteRate: mouldData.costing_rates?.concreteRate ?? cRate,
          steelRate: mouldData.costing_rates?.steelRate ?? sRate,
          mouldLab: mouldData.costing_rates?.mouldLab ?? 350,
          steelLab: mouldData.costing_rates?.steelLab ?? 5,
          concLab: mouldData.costing_rates?.concLab ?? 150,
          rates_source: mouldData.costing_rates?.rates_source ?? ratesSource,
          po_id: orderId,
          po_no: order?.po_no,
          po_date: order?.po_date
        };

        try {
          await supabase
            .from("project_elements" as any)
            .update({
              status: "In Production",
              mould_data: { ...mouldData, costing_rates: newCostingRates }
            })
            .eq("id", elId);
        } catch {}
      }

      // 4. Recalculate totals and update production_orders in Supabase Cloud
      // Purge any synthetic dummy elements (-syn-) when real elements are added!
      const nonSyntheticPoElements = (poElements || []).filter((e: any) => !String(e.id || "").includes("-syn-"));
      const combinedPoElements = [...nonSyntheticPoElements];
      selectedElements.forEach(elId => {
        if (!combinedPoElements.some(e => e.id === elId)) {
          const el = (projectElements as any[]).find((e: any) => e.id === elId);
          if (el) combinedPoElements.push(el);
        }
      });

      const totalElementsCount = combinedPoElements.length;
      let totalConcM3 = 0;
      let totalSteelMT = 0;
      const projectCodes = new Set<string>();

      combinedPoElements.forEach(el => {
        totalConcM3 += getPlannedVolume(el);
        totalSteelMT += getPlannedSteel(el);
        if (el.project_code) projectCodes.add(el.project_code);
      });
      if (order?.project_code) projectCodes.add(order.project_code);
      const projectsStr = Array.from(projectCodes).join(", ");

      try {
        await supabase
          .from("production_orders" as any)
          .update({
            elements: totalElementsCount,
            concrete: Number(totalConcM3.toFixed(2)),
            steel: Number(totalSteelMT.toFixed(3)),
            project: projectsStr,
            status: "In Production",
          })
          .eq("id", orderId);
      } catch (poErr) {
        console.warn("Supabase PO update notice:", poErr);
      }

      toast.success(`${selectedElements.length} elements added to production order with concrete & steel data`);
      setSelectedElements([]);
      setShowFields(false);
      setHasBuilt(false);
      queryClient.invalidateQueries({ queryKey: ["project_elements_for_po"] });
      queryClient.invalidateQueries({ queryKey: ["po_elements"] });
      queryClient.invalidateQueries({ queryKey: ["production_order", orderId] });
      queryClient.invalidateQueries({ queryKey: ["production_orders"] });
    } catch (error: any) {
      toast.error(error.message || "Failed to save elements");
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveElementFromPO = async (elementToRemove: any) => {
    if (!elementToRemove) return;
    if (isCompleted) {
      toast.error("This Production Order has been completed/casted. You cannot remove elements from it.");
      return;
    }

    const elId = elementToRemove.id;
    const isSynthetic = String(elId || "").includes("-syn-");

    try {
      if (!isSynthetic) {
        // 1. Remove link from production_order_elements
        const targetPoUuids = [order?.id, orderId].filter(id => isUuid(id)) as string[];
        if (targetPoUuids.length > 0 && isUuid(elId)) {
          try {
            await (supabase as any)
              .from("production_order_elements")
              .delete()
              .in("production_order_id", targetPoUuids)
              .eq("element_id", elId);
          } catch (e) {
            console.warn("Error removing element link:", e);
          }
        }

        // 2. Reset element status back to "Planned"
        try {
          const mData = typeof elementToRemove.mould_data === 'string' 
            ? JSON.parse(elementToRemove.mould_data || '{}') 
            : (elementToRemove.mould_data || {});
          
          const updatedCostingRates = { ...(mData.costing_rates || {}) };
          delete updatedCostingRates.po_id;
          delete updatedCostingRates.po_no;

          await (supabase as any)
            .from("project_elements")
            .update({
              status: "Planned",
              mould_data: { ...mData, costing_rates: updatedCostingRates }
            })
            .eq("id", elId);
        } catch (e) {
          console.warn("Error resetting element status:", e);
        }
      }

      // 3. Update combined elements list & recalculate PO totals
      const remainingElements = poElements.filter((e: any) => e.id !== elId);
      const remainingRealElements = remainingElements.filter((e: any) => !String(e.id || "").includes("-syn-"));
      
      const newCount = remainingRealElements.length > 0 
        ? remainingRealElements.length 
        : (isSynthetic ? Math.max(0, poElements.length - 1) : remainingElements.length);

      let totalConcM3 = 0;
      let totalSteelMT = 0;
      const projectCodes = new Set<string>();

      (remainingRealElements.length > 0 ? remainingRealElements : remainingElements).forEach(el => {
        totalConcM3 += getPlannedVolume(el);
        totalSteelMT += getPlannedSteel(el);
        if (el.project_code) projectCodes.add(el.project_code);
      });
      if (order?.project_code) projectCodes.add(order.project_code);
      const projectsStr = Array.from(projectCodes).join(", ");

      // Update Supabase PO record
      try {
        await (supabase as any)
          .from("production_orders")
          .update({
            elements: newCount,
            concrete: Number(totalConcM3.toFixed(2)),
            steel: Number(totalSteelMT.toFixed(3)),
            project: projectsStr,
            status: newCount === 0 ? "Draft" : (order?.status || "In Production"),
          })
          .eq("id", orderId);
      } catch (poErr) {
        console.warn("Supabase PO update notice:", poErr);
      }

      toast.success(`Element ${elementToRemove.mark || "item"} removed from production order`);
      queryClient.invalidateQueries({ queryKey: ["po_elements"] });
      queryClient.invalidateQueries({ queryKey: ["project_elements_for_po"] });
      queryClient.invalidateQueries({ queryKey: ["production_order", orderId] });
      queryClient.invalidateQueries({ queryKey: ["production_orders"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to remove element from PO");
    }
  };
  const computeLiveConcreteRate = (pCode: string, grade: string) => {
    let rawRates = projectRawRatesList.filter((r: any) => r.project_code === pCode);
    let mixProps = projectDesignMixList.filter((r: any) => r.project_code === pCode);

    const normGrade = (grade || "M40").trim().toUpperCase() === "M50_HCS" ? "M50-HCS" : (grade || "M40").trim().toUpperCase();

    let sum = 0;
    mixProps.forEach((propRow: any) => {
      const dbCol = normGrade.toLowerCase().replace("-", "_");
      const propQty = (propRow.grades && propRow.grades[normGrade] !== undefined) 
        ? Number(propRow.grades[normGrade]) 
        : Number(propRow[dbCol] || 0);

      if (propQty > 0) {
        const propName = (propRow.item || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        const rateItem = rawRates.find((r: any) => {
          const rawName = (r.item || "").toLowerCase().replace(/[^a-z0-9]/g, "");
          return rawName === propName || rawName.includes(propName) || propName.includes(rawName);
        });
        const rateVal = rateItem ? Number(rateItem.rate) : 0;
        sum += propQty * rateVal;
      }
    });
    return sum;
  };

  const handleLogActivity = async () => {
    if (!order) return;
    if (completionSelectedElements.length === 0) {
      toast.error("Please select at least one element");
      return;
    }
    if (!selectedSubcontractor) {
      toast.error("Please select a subcontractor");
      return;
    }

    try {
      const elementsToLog = poElements.filter((el: any) => completionSelectedElements.includes(el.id));

      for (const el of elementsToLog) {
        const status = el.status || "Planned";

        if (activityType === "Mould_Prep") {
          if (status === "Mould Prepared" || status === "Steel Tied" || status === "Casted") {
            toast.error(`Element ${el.mark} already has Mould Prep completed.`);
            return;
          }
        } else if (activityType === "Steel_Tied") {
          if (status === "In Production" || status === "Planned") {
            toast.error(`Element ${el.mark} must complete Mould Prep first.`);
            return;
          }
          if (status === "Steel Tied" || status === "Casted") {
            toast.error(`Element ${el.mark} already has Steel Tied completed.`);
            return;
          }
        } else if (activityType === "Casted") {
          if (status === "In Production" || status === "Planned" || status === "Mould Prepared") {
            toast.error(`Element ${el.mark} must complete Mould Prep and Steel Tied first.`);
            return;
          }
          if (status === "Casted") {
            toast.error(`Element ${el.mark} already has Casted completed.`);
            return;
          }
        }
      }

      if (activityType === "Casted") {
        const firstEl = elementsToLog[0];
        const proj = projects.find((p: any) => p.project_code === firstEl?.project_code || p.id === firstEl?.project_code || p.project_code === order?.project || p.project_code === order?.project_code);
        const targetLocation = proj?.location || "Factory";
        const enrichedForInventory = elementsToLog.map((el: any) => ({
          ...el,
          concrete_volume: actualVolumes[el.id] !== undefined ? Number(actualVolumes[el.id]) : getPlannedVolume(el),
        }));
        const invResult = await validateAndDeductCastingStock(
          enrichedForInventory,
          order?.po_no || orderId,
          projectDesignMixList,
          targetLocation
        );
        if (!invResult.ok) {
          toast.error(invResult.message, { duration: 9000 });
          return; // HARD BLOCK: cannot batch cast when stock is insufficient at target location!
        } else if (invResult.deductedMaterialsCount > 0) {
          toast.info(invResult.message);
        }
      }

      const dprRecords: any[] = [];
      
      for (const el of elementsToLog) {
        let unit = "Nos";
        let qty = 1;
        
        const enteredVol = actualVolumes[el.id] !== undefined ? Number(actualVolumes[el.id]) : getPlannedVolume(el);
        const enteredSteelKg = actualSteels[el.id] !== undefined ? Number(actualSteels[el.id]) : (getPlannedSteel(el) * 1000);

        if (activityType === "Casted") {
          unit = "m3";
          qty = enteredVol;
        } else if (activityType === "Steel_Tied") {
          unit = "kg";
          qty = enteredSteelKg;
        }

        dprRecords.push({
          project_code: el.project_code || "PR-2401",
          element_id: el.mark,
          activity_type: activityType,
          subcontractor_id: selectedSubcontractor,
          quantity: qty,
          unit: unit,
          status: "Approved",
          work_date: new Date().toISOString().split('T')[0]
        });

        // Update database with actual parameters and status
        let newStatus = el.status;
        if (activityType === "Mould_Prep") newStatus = "Mould Prepared";
        if (activityType === "Steel_Tied") newStatus = "Steel Tied";
        if (activityType === "Casted") newStatus = "Casted";

        const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data) : (el.mould_data || {});
        if (activityType === "Casted") {
          mouldData.actuals = {
            ...(mouldData.actuals || {}),
            Concrete: Number(Number(enteredVol).toFixed(3))
          };
        } else if (activityType === "Steel_Tied") {
          mouldData.actuals = {
            ...(mouldData.actuals || {}),
            Reinforcement: Number((enteredSteelKg / 1000).toFixed(4))
          };
        }
        // Mould_Prep must not write actuals

        const updatePayload: any = { 
          status: newStatus,
          mould_data: mouldData
        };

        if (newStatus === "Casted") {
          updatePayload.casted_date = new Date().toISOString().split('T')[0];
            if (el) {
              const mouldData = calculateElementActiveMargin(
                el,
                projectRateRevisionsList,
                projectRateAnalysisList,
                projectRawRatesList,
                projectDesignMixList,
                projects,
                dbRates,
                updatePayload.mould_data
              );
              updatePayload.mould_data = mouldData;
            }
        }

        const { error: elError } = await safeUpdateProjectElement(supabase, el, updatePayload);
        if (elError) {
          console.warn("[Production Order] Element batch update notice:", elError);
        }
      }

      const { error: dprError } = await (supabase as any).from("daily_progress_reports").insert(dprRecords);
      if (dprError) {
        console.error("DPR Insert notice:", dprError);
      }

      toast.success(`Logged ${activityType} for ${completionSelectedElements.length} elements`);
      setCompletionSelectedElements([]);
      setSelectedSubcontractor("");

      // Auto-complete order logic if all elements are now Casted
      const previouslyCompletedIds = poElements
        .filter((el: any) => el.status === "Casted")
        .map((el: any) => el.id);

      const allCompletedNow = new Set([...previouslyCompletedIds, ...completionSelectedElements]);

      if (allCompletedNow.size === poElements.length && poElements.length > 0) {
        const { error: poError } = await (supabase as any).from("production_orders").update({ status: "Casted" }).eq("id", orderId);
        if (!poError) {
          toast.success(`Production Order status updated to Casted!`);
        }
      }

      queryClient.invalidateQueries({ queryKey: ["daily_progress_reports_for_po"] });
      queryClient.invalidateQueries({ queryKey: ["po_elements"] });
      queryClient.invalidateQueries({ queryKey: ["production_order", orderId] });
      queryClient.invalidateQueries({ queryKey: ["production_orders"] });
      queryClient.invalidateQueries({ queryKey: ["project_elements_for_tracker"] });
      queryClient.invalidateQueries({ queryKey: ["daily_progress_reports_for_tracker"] });
      queryClient.invalidateQueries({ queryKey: ["inventory_raw_materials"] });
      queryClient.invalidateQueries({ queryKey: ["inventory_transactions"] });
    } catch (err: any) {
      toast.error("Failed to log activity: " + err.message);
    }
  };

  const handleCompleteOrder = async () => {
    setIsSaving(true);
    try {
      const { error } = await supabase
        .from("production_orders" as any)
        .update({ status: "Completed" })
        .eq("id", orderId);

      if (error) throw error;

      toast.success("Production Order marked as completed successfully");
      queryClient.invalidateQueries({ queryKey: ["production_order", orderId] });
      queryClient.invalidateQueries({ queryKey: ["production_orders"] });
    } catch (error: any) {
      toast.error(error.message || "Failed to complete order");
    } finally {
      setIsSaving(false);
    }
  };

  const handlePrintPO = () => {
    try {
      if (!order) return;
      if (poElements.length === 0) {
        toast.warning("No elements have been saved to this Production Order yet.");
        return;
      }

      // Generate the PDF, passing the projects array so it can group multiple projects correctly
      generateProductionOrderPDF(order, sortedPoElements, projects);
    } catch (err: any) {
      console.error("PDF generation error:", err);
      toast.error("Error generating PDF: " + (err?.message || "Unknown error"));
    }
  };

  const { totalPlanVol, totalActVol, totalPlanSteel, totalActSteel } = useMemo(() => {
    let planVol = 0;
    let actVol = 0;
    let planSteel = 0;
    let actSteel = 0;

    poElements.forEach((el: any) => {
      planVol += getPlannedVolume(el);
      actVol += getActualVolume(el);
      planSteel += getPlannedSteel(el);
      actSteel += getActualSteel(el);
    });

    return {
      totalPlanVol: planVol,
      totalActVol: actVol,
      totalPlanSteel: planSteel,
      totalActSteel: actSteel
    };
  }, [poElements]);
  const computeCustomCosting = (el: any, nsCost: number = 0) => {
    const planVol = getPlannedVolume(el);
    const planSteelKg = getPlannedSteel(el) * 1000;

    let actVol = getActualVolume(el);
    let actSteelKg = getActualSteel(el) * 1000;

    // Auto-align tiny rounding discrepancies (less than 0.001 units / 1 kg)
    if (actVol > 0 && Math.abs(actVol - planVol) < 0.001) {
      actVol = planVol;
    }
    if (actSteelKg > 0 && Math.abs(actSteelKg - planSteelKg) < 1.0) {
      actSteelKg = planSteelKg;
    }

    const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data) : (el.mould_data || {});
    const mixGrade = mouldData?.info?.mixDesign || el.grade || "M40";
    const baseGrade = mixGrade.toUpperCase() in poRates.mixRates ? mixGrade.toUpperCase() : "M40";

    const tenderRates = getTenderEstimateRatesForElement(el);
    // Estimated production cost saved from the Configurator rate analysis when the element was loaded
    const cfgEst = mouldData?.configurator_estimate;
    const hasCfgEst = Boolean(cfgEst && Number(cfgEst.total) > 0 && Array.isArray(cfgEst.lines));

    // Use snapshotted rates if present, then the Configurator rates, then Project-wise & Element-type-wise Tender/Tracker rates
    const concreteRate = mouldData?.costing_rates?.concreteRate ?? (hasCfgEst ? Number(cfgEst.concreteRate) || undefined : undefined) ?? tenderRates?.concreteRate ?? 5000;
    const steelRate = mouldData?.costing_rates?.steelRate ?? (hasCfgEst ? Number(cfgEst.steelRate) || undefined : undefined) ?? tenderRates?.steelRate ?? 61;
    const mouldLabRate = mouldData?.costing_rates?.mouldLab ?? 350;
    const steelLabRate = mouldData?.costing_rates?.steelLab ?? 5;
    const concLabRate = mouldData?.costing_rates?.concLab ?? 150;

    // Tender Calculations
    const tenderConcMat = planVol * concreteRate;
    const tenderSteelMat = planSteelKg * steelRate;

    const tenderMouldLab = mouldLabRate;
    const tenderSteelLab = planSteelKg * steelLabRate;
    const tenderConcLab = planVol * concLabRate;
    const tenderTotalLab = tenderMouldLab + tenderSteelLab + tenderConcLab;

    const tenderTotal = tenderConcMat + tenderSteelMat + tenderTotalLab;

    // Actual Calculations
    const actConcMat = actVol * concreteRate;
    const actSteelMat = actSteelKg * steelRate;

    const actMouldLab = (actVol > 0 || actSteelKg > 0) ? mouldLabRate : 0;
    const actSteelLab = actSteelKg * steelLabRate;
    const actConcLab = actVol * concLabRate;
    const actTotalLab = actMouldLab + actSteelLab + actConcLab + nsCost;

    const actualTotal = actConcMat + actSteelMat + actTotalLab;

    const profit = tenderTotal - actualTotal;

    // Live estimated-vs-actual. With a Configurator estimate, heads not measured per element (consumables, plant,
    // overheads, mould, painting) are carried into the actual at their estimated value, so the profit shows the
    // saving or overrun on what is measured: concrete, steel and labour.
    const estLines: Array<{ component: string; category: string; qty: number; unit: string; rate: number; amount: number }> =
      hasCfgEst ? cfgEst.lines : [];
    const estTotal = hasCfgEst ? Number(cfgEst.total) : tenderTotal;
    const estSource = hasCfgEst ? "Configurator" : "Rates";
    const estUnmeasured = hasCfgEst
      ? estLines.filter((l) => !MEASURED_ESTIMATE_CATEGORIES.has(l.category)).reduce((s, l) => s + (Number(l.amount) || 0), 0)
      : 0;
    const estMeasured = estTotal - estUnmeasured;
    const hasActual = Boolean(
      mouldData?.consumption_saved || mouldData?.actuals?.consumption_saved || el.status === "Casted" || actVol > 0 || actSteelKg > 0,
    );
    const liveActual = actualTotal + estUnmeasured;
    const liveProfit = hasActual ? estTotal - liveActual : 0;

    return {
      estTotal,
      estSource,
      estLines,
      estUnmeasured,
      estMeasured,
      hasActual,
      liveActual,
      liveProfit,

      concreteRate,
      steelRate,
      mixGrade,

      planVol,
      planSteelKg,
      tenderConcMat,
      tenderSteelMat,
      tenderMouldLab,
      tenderSteelLab,
      tenderConcLab,
      tenderTotalLab,
      tenderTotal,

      actVol,
      actSteelKg,
      actConcMat,
      actSteelMat,
      actMouldLab,
      actSteelLab,
      actConcLab,
      actTotalLab,
      nsCost,
      actualTotal,

      profit
    };
  };

  const { totalTender, totalActual, totalActualMaterial, totalProfit, marginStr, elementCostings, liveSummary } = useMemo(() => {
    let tCost = 0;
    let aCost = 0;
    let aMat = 0;
    const costings: Record<string, ReturnType<typeof computeCustomCosting>> = {};

    poElements.forEach((el: any) => {
      const nsList = nonStandardCosts[el.id] || [];
      const nsTotal = nsList.reduce((sum, item) => sum + item.amount, 0);
      const costs = computeCustomCosting(el, nsTotal);
      tCost += costs.tenderTotal;
      aCost += costs.actualTotal;
      aMat += (costs.actSteelMat + costs.actConcMat);
      costings[el.id] = costs;
    });

    const profit = tCost - aCost;
    const margin = tCost > 0 ? (profit / tCost) * 100 : 0;

    // Live profit: only elements with actual consumption logged count
    let estAll = 0, estDone = 0, liveActualDone = 0, doneCount = 0, cfgCount = 0;
    Object.values(costings).forEach((c) => {
      estAll += c.estTotal;
      if (c.estSource === "Configurator") cfgCount += 1;
      if (c.hasActual) {
        doneCount += 1;
        estDone += c.estTotal;
        liveActualDone += c.liveActual;
      }
    });

    return {
      liveSummary: {
        estAll, estDone, liveActualDone, doneCount, cfgCount,
        profit: estDone - liveActualDone,
        marginPct: estDone > 0 ? ((estDone - liveActualDone) / estDone) * 100 : 0,
      },
      totalTender: tCost,
      totalActual: aCost,
      totalActualMaterial: aMat,
      totalProfit: profit,
      marginStr: margin.toFixed(1) + "%",
      elementCostings: costings
    };
  }, [poElements, dbRates, nonStandardCosts, projectRateAnalysisList, projectRateRevisionsList, projects]);

  const labourTotals = useMemo(() => {
    let mouldTotal = 0;
    let steelTotal = 0;
    let concTotal = 0;
    let nsTotal = 0;
    let grandTotal = 0;

    poElements.forEach((el: any) => {
      const c = elementCostings[el.id];
      if (c) {
        mouldTotal += c.actMouldLab || 0;
        steelTotal += c.actSteelLab || 0;
        concTotal += c.actConcLab || 0;
        nsTotal += c.nsCost || 0;
        grandTotal += c.actTotalLab || 0;
      }
    });

    return { mouldTotal, steelTotal, concTotal, nsTotal, grandTotal };
  }, [poElements, elementCostings]);

  const poProjectNames = useMemo(() => {
    const codes = Array.from(new Set(poElements.map((el: any) => el.project_code).filter(Boolean)));
    return codes.map(code => {
      const proj = projects.find((p: any) => p.project_code === code);
      return proj ? (proj.project_name || code) : code;
    }).join(", ");
  }, [poElements, projects]);

  const subcontractorWorkList = useMemo(() => {
    const allDprs = dprs || [];

    const poDprs = allDprs.filter((d: any) => 
      poElements.some((el: any) => el.mark === d.element_id && el.project_code === d.project_code)
    );

    const subconAgg: Record<string, {
      subcontractorId: string;
      subcontractorName: string;
      mouldCount: number;
      mouldCost: number;
      steelCount: number;
      steelKg: number;
      steelCost: number;
      concreteCount: number;
      concreteVol: number;
      concreteCost: number;
      nsCost: number;
      totalCost: number;
      details: Array<{
        elementMark: string;
        activityType: string;
        quantity: number;
        rate: number;
        cost: number;
      }>;
    }> = {};

    poDprs.forEach((d: any) => {
      const subconId = d.subcontractor_id;
      if (!subconId) return;

      const subcon = subcontractors.find((s: any) => s.id === subconId);
      const subconName = subcon ? subcon.name : "Unknown Subcontractor";

      if (!subconAgg[subconId]) {
        subconAgg[subconId] = {
          subcontractorId: subconId,
          subcontractorName: subconName,
          mouldCount: 0,
          mouldCost: 0,
          steelCount: 0,
          steelKg: 0,
          steelCost: 0,
          concreteCount: 0,
          concreteVol: 0,
          concreteCost: 0,
          nsCost: 0,
          totalCost: 0,
          details: []
        };
      }

      const agg = subconAgg[subconId];
      const el = poElements.find((e: any) => e.mark === d.element_id && e.project_code === d.project_code);
      if (!el) return;

      const elMark = el.mark || "—";
      const vol = getActualVolume(el) || getPlannedVolume(el) || 0;
      const steelKg = (getActualSteel(el) * 1000) || (getPlannedSteel(el) * 1000) || 0;
      
      const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data) : (el.mould_data || {});
      const mouldLabRate = mouldData?.costing_rates?.mouldLab ?? 350;
      const steelLabRate = mouldData?.costing_rates?.steelLab ?? 5;
      const concLabRate = mouldData?.costing_rates?.concLab ?? 150;

      if (d.activity_type === "Mould_Prep") {
        const cost = mouldLabRate;
        agg.mouldCount += 1;
        agg.mouldCost += cost;
        agg.totalCost += cost;
        agg.details.push({
          elementMark: elMark,
          activityType: "Mould Preparation",
          quantity: 1,
          rate: mouldLabRate,
          cost
        });
      } else if (d.activity_type === "Steel_Tied") {
        const cost = steelKg * steelLabRate;
        agg.steelCount += 1;
        agg.steelKg += steelKg;
        agg.steelCost += cost;
        agg.totalCost += cost;
        agg.details.push({
          elementMark: elMark,
          activityType: "Steel Tying",
          quantity: steelKg,
          rate: steelLabRate,
          cost
        });
      } else if (d.activity_type === "Casted") {
        const cost = vol * concLabRate;
        agg.concreteCount += 1;
        agg.concreteVol += vol;
        agg.concreteCost += cost;
        agg.totalCost += cost;
        agg.details.push({
          elementMark: elMark,
          activityType: "Concrete Casting",
          quantity: vol,
          rate: concLabRate,
          cost
        });
      }
    });

    // Incorporate Non-Standard Costs
    Object.entries(nonStandardCosts).forEach(([elId, nsList]) => {
      const el = poElements.find((e: any) => e.id === elId);
      if (!el) return;
      const elMark = el.mark || "—";

      nsList.forEach((ns: any) => {
        if (!ns.subcontractorId) return;

        const subconId = ns.subcontractorId;
        if (!subconAgg[subconId]) {
          const subcon = subcontractors.find((s: any) => s.id === subconId);
          subconAgg[subconId] = {
            subcontractorId: subconId,
            subcontractorName: subcon ? subcon.name : "Unknown Subcontractor",
            mouldCount: 0, mouldCost: 0,
            steelCount: 0, steelKg: 0, steelCost: 0,
            concreteCount: 0, concreteVol: 0, concreteCost: 0,
            nsCost: 0, totalCost: 0,
            details: []
          };
        }

        const agg = subconAgg[subconId];
        agg.nsCost += ns.amount;
        agg.totalCost += ns.amount;
        agg.details.push({
          elementMark: elMark,
          activityType: `Non-Standard (${ns.type})`,
          quantity: 1,
          rate: ns.amount,
          cost: ns.amount
        });
      });
    });

    return Object.values(subconAgg);
  }, [dprs, subcontractors, poElements, nonStandardCosts, localRefresh]);

  useTopbarTitle(
    order ? `Production Order: ${order.po_no}` : "Production Order",
    order?.po_date ? `Order date ${new Date(order.po_date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}` : undefined,
    () => {
      if (typeof window !== "undefined" && window.history.length > 1) window.history.back();
      else navigate({ to: "/production-orders" });
    },
  );

  return (
    <div>
      <div className="px-4 py-3 space-y-3">
        {isCompleted && (
          <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-sm px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle className="w-4 h-4 shrink-0 text-emerald-600" />
            <span className="font-semibold">Production Order {order?.status}</span>
            <span>· All planned precast elements in this order have been completed.</span>
          </div>
        )}

        {/* Toolbar: views on the left, actions on the right (order number and date are in the top nav bar) */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 bg-muted p-1 rounded-sm border border-border">
              {([
                ["production", "Production View"],
                ["costing", "Financial View"],
                ["labour", "Labour Cost"],
              ] as const).map(([mode, label]) => (
                <Button
                  key={mode}
                  variant={viewMode === mode ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setViewMode(mode)}
                  className={cn("h-7 text-xs px-3 font-medium rounded-xs", viewMode === mode && "bg-background shadow-xs")}
                >
                  {label}
                </Button>
              ))}
            </div>
            {poElements.length > 0 && (
              <span className="text-xs text-muted-foreground font-mono">{poElements.length} elements{poProjectNames ? ` · ${poProjectNames}` : ""}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {!isCompleted && (
              <Button
                size="sm"
                onClick={() => setShowFields(prev => !prev)}
                className={cn("h-8", showFields ? "bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200" : "bg-primary text-primary-foreground hover:bg-primary/90")}
              >
                <Plus className="w-4 h-4 mr-1.5" />
                {showFields ? "Hide Builder" : "Add Elements"}
              </Button>
            )}
            {poElements.length > 0 && (
              <>
                <Button size="sm" variant="outline" onClick={() => setIsRateSettingsOpen(true)} className="h-8" title="Custom Rates Settings">
                  <Settings className="w-4 h-4 mr-1.5" />
                  Rates
                </Button>
                <Button size="sm" variant="outline" onClick={handlePrintPO} className="h-8">
                  <Printer className="w-4 h-4 mr-1.5" />
                  Print PO
                </Button>
              </>
            )}
          </div>
        </div>

        {poElements.length === 0 && !showFields && (
          <div className="bg-card border border-dashed border-border rounded-lg p-12 text-center max-w-xl mx-auto my-8 space-y-4 shadow-xs">
            <div className="h-12 w-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto">
              <Layers className="h-6 w-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-semibold text-foreground text-base">No Elements in this Production Order</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {Number(order?.elements || order?.total_elements || order?.element_count || 0) > 0
                  ? `This order was recorded with ${order.elements || order.total_elements || order.element_count} planned elements for project ${order.project || order.project_code || '—'}, but no individual element links are active yet.`
                  : `This order (${order?.po_no || orderId}) is ready for element scheduling.`}
                {" "}Click below to open the builder and link precast elements.
              </p>
            </div>
            <div className="pt-2">
              <Button
                onClick={() => setShowFields(true)}
                disabled={isCompleted}
                className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold gap-2 shadow-xs"
              >
                <Plus className="w-4 h-4" /> Add Elements to this PO
              </Button>
            </div>
          </div>
        )}

        {poElements.length > 0 && (
          <div className="space-y-3">
            {viewMode === "production" ? (
              <KpiStrip items={[
                { label: "Elements", value: String(poElements.length) },
                { label: "Casted", value: String(poElements.filter((el: any) => el.status === "Casted").length), tone: "good" },
                { label: "Pending", value: String(poElements.filter((el: any) => el.status !== "Casted").length) },
                { label: "Concrete (act / plan)", value: `${totalActVol.toFixed(2)} / ${totalPlanVol.toFixed(2)} m³` },
                { label: "Steel (act / plan)", value: `${totalActSteel.toFixed(3)} / ${totalPlanSteel.toFixed(3)} MT` },
              ]} />
            ) : viewMode === "costing" ? (
              <KpiStrip items={[
                { label: "Estimated cost", value: `₹${Math.round(liveSummary.estAll).toLocaleString('en-IN')}`, sub: `${liveSummary.cfgCount}/${poElements.length} from Configurator` },
                { label: "Estimate vs actual (logged)", value: `${`₹${Math.round(liveSummary.estDone).toLocaleString('en-IN')}`} vs ${`₹${Math.round(liveSummary.liveActualDone).toLocaleString('en-IN')}`}`, sub: `${liveSummary.doneCount}/${poElements.length} elements logged` },
                { label: "Live profit", value: `${liveSummary.profit < 0 ? "−" : ""}${`₹${Math.round(Math.abs(liveSummary.profit)).toLocaleString('en-IN')}`}`, sub: liveSummary.doneCount > 0 ? `${liveSummary.marginPct.toFixed(1)}% of estimate` : "No consumption logged yet", tone: liveSummary.doneCount === 0 ? undefined : liveSummary.profit >= 0 ? "good" : "bad" },
                { label: "Actual cost", value: `₹${Math.round(totalActual).toLocaleString('en-IN')}`, tone: "primary" },
                { label: "Material", value: `₹${Math.round(totalActualMaterial).toLocaleString('en-IN')}` },
                { label: "Labour", value: `₹${Math.round(labourTotals.grandTotal - labourTotals.nsTotal).toLocaleString('en-IN')}` },
                { label: "Non-standard", value: `₹${Math.round(labourTotals.nsTotal).toLocaleString('en-IN')}` },
              ]} />
            ) : viewMode === "labour" ? (
              <KpiStrip items={[
                { label: "Total labour", value: `₹${Math.round(labourTotals.grandTotal).toLocaleString('en-IN')}`, tone: "primary" },
                { label: "Mould", value: `₹${Math.round(labourTotals.mouldTotal).toLocaleString('en-IN')}` },
                { label: "Steel tying", value: `₹${Math.round(labourTotals.steelTotal).toLocaleString('en-IN')}` },
                { label: "Concrete casting", value: `₹${Math.round(labourTotals.concTotal).toLocaleString('en-IN')}` },
                { label: "Non-standard", value: `₹${Math.round(labourTotals.nsTotal).toLocaleString('en-IN')}` },
              ]} />
            ) : viewMode === "raw-material" ? (
              <div className="bg-background border border-border rounded-sm">
                <RawMaterialPage orderId={orderId} />
              </div>
            ) : viewMode === "completion" ? (
              <div className="bg-card border border-border p-6 rounded-sm shadow-sm space-y-4">
                <div className="flex items-center gap-3 border-b border-border pb-4">
                  <div className="h-10 w-10 bg-primary/10 rounded-full flex items-center justify-center shrink-0">
                    <Save className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-lg text-foreground">Order Completion & Activity Logging - {order?.po_no}</h3>
                    <p className="text-sm text-muted-foreground">Log activities and track element status</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-2">
                  <div className="space-y-2">
                    <label className="text-sm font-medium">Activity Type</label>
                    <Select value={activityType} onValueChange={setActivityType}>
                      <SelectTrigger><SelectValue placeholder="Select Activity" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Mould_Prep">Mould Prep Done</SelectItem>
                        <SelectItem value="Steel_Tied">Steel Tied</SelectItem>
                        <SelectItem value="Casted">Concrete Casted</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium">Subcontractor</label>
                    <Select value={selectedSubcontractor} onValueChange={setSelectedSubcontractor}>
                      <SelectTrigger><SelectValue placeholder="Select Subcontractor" /></SelectTrigger>
                      <SelectContent>
                        {subcontractors.map((s: any) => (
                          <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="border border-border rounded-md mt-4 overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-muted sticky top-0 z-10">
                      <tr>
                        <th className="px-3 py-2 w-10">
                          <Checkbox
                            checked={poElements?.length > 0 && completionSelectedElements.length === poElements.length}
                            onCheckedChange={(checked) => {
                              if (checked) {
                                setCompletionSelectedElements(poElements.map((el: any) => el.id));
                              } else {
                                setCompletionSelectedElements([]);
                              }
                            }}
                          />
                        </th>
                        <th className="px-3 py-2">Mark</th>
                        <th className="px-3 py-2">Type</th>
                        <th className="px-3 py-2 text-right">Concrete Vol (Plan)</th>
                        <th className="px-3 py-2 text-right">Concrete Vol (Act)</th>
                        <th className="px-3 py-2 text-right">Steel Wt (Plan)</th>
                        <th className="px-3 py-2 text-right">Steel Wt (Act)</th>
                        <th className="px-3 py-2">Concrete Done By</th>
                        <th className="px-3 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {poElements?.map((el: any) => {
                        const contractors = elementContractorsMap[el.id] || { mouldDoneBy: "—", steelDoneBy: "—", concreteDoneBy: "—" };
                        
                        const valVol = actualVolumes[el.id] !== undefined ? actualVolumes[el.id] : getPlannedVolume(el).toString();
                        const valSteel = actualSteels[el.id] !== undefined ? actualSteels[el.id] : Math.round(getPlannedSteel(el) * 1000).toString();

                        return (
                          <tr key={el.id} className="border-t border-border hover:bg-muted/30">
                            <td className="px-3 py-2">
                              <Checkbox
                                checked={completionSelectedElements.includes(el.id)}
                                onCheckedChange={(checked) => {
                                  if (checked) setCompletionSelectedElements(prev => [...prev, el.id]);
                                  else setCompletionSelectedElements(prev => prev.filter(id => id !== el.id));
                                }}
                              />
                            </td>
                            <td className="px-3 py-2 mono font-medium">{el.mark}</td>
                            <td className="px-3 py-2">{el.type}</td>
                            <td className="px-3 py-2 text-right font-mono text-muted-foreground">{getPlannedVolume(el).toFixed(2)} m³</td>
                            <td className="px-3 py-2 text-right">
                              <Input 
                                type="number" 
                                step="0.01" 
                                className="w-20 h-7 text-xs font-mono text-right bg-white dark:bg-slate-950 ml-auto" 
                                value={valVol === "0" || Number(valVol) === 0 ? "" : valVol}
                                onChange={(e) => setActualVolumes(prev => ({ ...prev, [el.id]: e.target.value }))}
                              />
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-muted-foreground">{Math.round(getPlannedSteel(el) * 1000)} kg</td>
                            <td className="px-3 py-2 text-right">
                              <Input 
                                type="number" 
                                className="w-20 h-7 text-xs font-mono text-right bg-white dark:bg-slate-950 ml-auto" 
                                value={valSteel === "0" || Number(valSteel) === 0 ? "" : valSteel}
                                onChange={(e) => setActualSteels(prev => ({ ...prev, [el.id]: e.target.value }))}
                              />
                            </td>
                            <td className="px-3 py-2 text-xs text-muted-foreground">{contractors.concreteDoneBy}</td>
                            <td className="px-3 py-2"><StatusBadge status={el.status || "Planned"} /></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="flex justify-end gap-3 pt-4 border-t border-border">
                  <Button onClick={handleLogActivity} disabled={!selectedSubcontractor || completionSelectedElements.length === 0} className="bg-blue-600 hover:bg-blue-700">
                    Log Activity
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        )}

        {showFields && (
          <>
            <div className="bg-card border border-border p-6 rounded-sm">
              <div className="flex flex-wrap items-end gap-6">
                <div className="flex-1 min-w-[150px]">
                  <label className="text-xs text-muted-foreground mb-2 block">Project</label>
                  <Select
                    value={selectedProject}
                    onValueChange={(val) => {
                      setSelectedProject(val);
                      setHasBuilt(false);
                      setSelectedElementType("");
                      setSelectedZone("");
                      setSelectedFloor("");
                    }}
                    disabled={isCompleted}
                  >
                    <SelectTrigger><SelectValue placeholder="Select project" /></SelectTrigger>
                    <SelectContent>
                      {projects.map((p: any) => (
                        <SelectItem key={p.id} value={p.project_code}>{p.project_name} ({p.project_code})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex-1 min-w-[150px]">
                  <label className="text-xs text-muted-foreground mb-2 block">Element Type</label>
                  <Select
                    value={selectedElementType}
                    onValueChange={(val) => {
                      setSelectedElementType(val);
                      setHasBuilt(false);
                    }}
                    disabled={isCompleted}
                  >
                    <SelectTrigger><SelectValue placeholder="All Types" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="All">All Types</SelectItem>
                      {uniqueElementTypes.map(type => (
                        <SelectItem key={type} value={type}>{type}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex-1 min-w-[150px]">
                  <label className="text-xs text-muted-foreground mb-2 block">Zone</label>
                  <Select
                    value={selectedZone}
                    onValueChange={(val) => {
                      setSelectedZone(val);
                      setHasBuilt(false);
                    }}
                    disabled={isCompleted}
                  >
                    <SelectTrigger><SelectValue placeholder="All Zones" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="All">All Zones</SelectItem>
                      {uniqueZones.map(z => (
                        <SelectItem key={z} value={z}>{z}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex-1 min-w-[150px]">
                  <label className="text-xs text-muted-foreground mb-2 block">Floor</label>
                  <Select
                    value={selectedFloor}
                    onValueChange={(val) => {
                      setSelectedFloor(val);
                      setHasBuilt(false);
                    }}
                    disabled={isCompleted}
                  >
                    <SelectTrigger><SelectValue placeholder="All Floors" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="All">All Floors</SelectItem>
                      {uniqueFloors.map(f => (
                        <SelectItem key={f} value={f}>{f}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex-1 min-w-[150px]">
                  <label className="text-xs text-muted-foreground mb-2 block">Search Mark</label>
                  <Input
                    placeholder="Search Element ID..."
                    value={searchMark}
                    onChange={(e) => {
                      setSearchMark(e.target.value);
                      setHasBuilt(false);
                    }}
                    disabled={isCompleted}
                    className="h-9"
                  />
                </div>

                <div className="flex-none">
                  <Button onClick={handleBuild} disabled={isCompleted} className="bg-[#4ade80] hover:bg-[#4ade80]/90 text-white min-w-[100px] font-medium h-9">
                    Build
                  </Button>
                </div>
              </div>
            </div>

            {hasBuilt && displayedElements.length > 0 && (
              <div className="border border-border rounded-sm bg-card overflow-hidden">
                <div className="px-4 py-3 border-b border-border bg-muted/20 flex items-center justify-between">
                  <h3 className="font-medium text-sm text-slate-700 dark:text-slate-300">Matching Elements ({displayedElements.length})</h3>
                  {selectedElements.length > 0 && (
                    <Button
                      size="sm"
                      onClick={handleSaveElements}
                      disabled={isSaving}
                      className="bg-primary hover:bg-primary/90 h-8"
                    >
                      <Save className="w-4 h-4 mr-2" />
                      Save {selectedElements.length} Elements
                    </Button>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/30 border-b border-border">
                      <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                        <th className="w-10 px-4 py-2.5">
                          <Checkbox
                            checked={displayedElements.length > 0 && selectedElements.length === displayedElements.length}
                            onCheckedChange={(checked) => {
                              if (checked) {
                                setSelectedElements(displayedElements.map((el: any) => el.id));
                              } else {
                                setSelectedElements([]);
                              }
                            }}
                          />
                        </th>
                        <th className="text-left px-4 py-2.5">Element ID</th>
                        <th className="text-left px-4 py-2.5">Project</th>
                        <th className="text-left px-4 py-2.5">Type</th>
                        <th className="text-left px-4 py-2.5">Mix Design</th>
                        <th className="text-right px-4 py-2.5">Vol (Plan) m³</th>
                        <th className="text-right px-4 py-2.5">Vol (Act) m³</th>
                        <th className="text-right px-4 py-2.5">Steel (Plan) MT</th>
                        <th className="text-right px-4 py-2.5">Steel (Act) MT</th>
                        <th className="text-left px-4 py-2.5">Mould Done By</th>
                        <th className="text-left px-4 py-2.5">Steel Done By</th>
                        <th className="text-left px-4 py-2.5">Concrete Done By</th>
                        <th className="text-left px-4 py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayedElements.map((el: any) => {
                        const contractors = elementContractorsMap[el.id] || { mouldDoneBy: "—", steelDoneBy: "—", concreteDoneBy: "—" };
                        const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data) : (el.mould_data || {});
                        const mixDesign = mouldData?.info?.mixDesign || el.grade || "M40";
                        return (
                          <tr key={el.id} className="border-b border-border/60 hover:bg-accent/5">
                            <td className="px-4 py-2.5">
                              <Checkbox
                                checked={selectedElements.includes(el.id)}
                                onCheckedChange={(checked) => {
                                  if (checked) {
                                    setSelectedElements(prev => [...prev, el.id]);
                                  } else {
                                    setSelectedElements(prev => prev.filter(id => id !== el.id));
                                  }
                                }}
                              />
                            </td>
                            <td className="px-4 py-2.5 mono text-primary">
                              <div className="font-semibold">{el.mark}</div>
                              {el.name && el.name !== el.mark && (
                                <div className="text-[11px] text-muted-foreground font-normal truncate max-w-[280px]">{el.name}</div>
                              )}
                            </td>
                            <td className="px-4 py-2.5 mono text-xs text-muted-foreground">{el.project_code}</td>
                            <td className="px-4 py-2.5 mono text-xs">{el.sub_type || parseElementTypeFromMark(el.mark).sub_type || el.type}</td>
                            <td className="px-4 py-2.5 mono text-xs">{mixDesign}</td>
                            <td className="px-4 py-2.5 text-right tabular font-mono font-medium">{getPlannedVolume(el).toFixed(2)}</td>
                            <td className="px-4 py-2.5 text-right tabular font-mono">{getActualVolume(el) > 0 ? getActualVolume(el).toFixed(2) : "—"}</td>
                            <td className="px-4 py-2.5 text-right tabular font-mono font-medium">{getPlannedSteel(el).toFixed(3)}</td>
                            <td className="px-4 py-2.5 text-right tabular font-mono">{getActualSteel(el) > 0 ? getActualSteel(el).toFixed(3) : "—"}</td>
                            <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400 font-medium">{contractors.mouldDoneBy}</td>
                            <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400 font-medium">{contractors.steelDoneBy}</td>
                            <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400 font-medium">{contractors.concreteDoneBy}</td>
                            <td className="px-4 py-2.5"><StatusBadge status={el.status} /></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {hasBuilt && displayedElements.length === 0 && (
              <div className="text-center p-12 bg-card border border-border rounded-sm text-muted-foreground">
                No elements found for the selected project and type.
              </div>
            )}
          </>
        )}

        {poElements.length > 0 && viewMode !== "completion" && viewMode !== "raw-material" && (
          <div className="border border-border rounded-sm bg-card overflow-hidden">
            <div
              className="px-3 py-2 border-b border-border bg-muted/40 flex items-center justify-between cursor-pointer hover:bg-muted/50 transition-colors select-none"
              onClick={() => setShowPOElementsList(prev => !prev)}
            >
              <h3 className="font-medium text-sm text-foreground flex items-center gap-2">
                {showPOElementsList ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
                {viewMode === "production" ? "Elements Currently in this Production Order" :
                  viewMode === "costing" ? "Elements Costing Breakdown" :
                    "Elements Labour Cost Breakdown"} ({poElements.length})
                {poProjectNames && (
                  <> - <strong className="font-bold text-foreground ml-1">{poProjectNames}</strong></>
                )}
              </h3>
            </div>
            {showPOElementsList && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/30 border-b border-border">
                    {viewMode === "production" ? (
                      <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                        <th className="w-8 px-2 py-2.5 text-center"></th>
                        <th className="text-left px-4 py-2.5">Element ID</th>
                        <th className="text-left px-4 py-2.5">Project</th>
                        <th className="text-left px-4 py-2.5">Type</th>
                        <th className="text-left px-4 py-2.5">Mix Design</th>
                        <th className="text-right px-4 py-2.5">Vol (Plan) m³</th>
                        <th className="text-right px-4 py-2.5">Vol (Act) m³</th>
                        <th className="text-right px-4 py-2.5">Steel (Plan) MT</th>
                        <th className="text-right px-4 py-2.5">Steel (Act) MT</th>
                        <th className="text-right px-4 py-2.5">Mould Area (m²)</th>
                        <th className="text-left px-4 py-2.5">Mould Done By</th>
                        <th className="text-left px-4 py-2.5">Steel Done By</th>
                        <th className="text-left px-4 py-2.5">Concrete Done By</th>
                        <th className="text-left px-4 py-2.5">Status</th>
                        <th className="text-center px-4 py-2.5 w-14">Action</th>
                      </tr>
                    ) : viewMode === "costing" ? (
                      <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                        <th className="w-10 px-4 py-2.5"></th>
                        <th className="text-left px-4 py-2.5">Element ID</th>
                        <th className="text-right px-4 py-2.5">Steel Cost (Act)</th>
                        <th className="text-right px-4 py-2.5">Conc Cost (Act)</th>
                        <th className="text-right px-4 py-2.5 font-medium">Total Material</th>
                        <th className="text-right px-4 py-2.5 font-medium">Labour Cost</th>
                        <th className="text-right px-4 py-2.5 font-medium">Non-Standard Cost</th>
                        <th className="text-right px-4 py-2.5 font-bold text-foreground">Actual Total Cost</th>
                        <th className="text-right px-4 py-2.5 font-medium" title="Estimated production cost from the Configurator rate analysis">Estimated Cost</th>
                        <th className="text-right px-4 py-2.5 font-bold text-foreground" title="Estimated cost − actual cost (unmeasured heads at estimate)">Profit</th>
                      </tr>
                    ) : (
                      <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                        <th className="w-10 px-4 py-2.5"></th>
                        <th className="text-left px-4 py-2.5">Element ID</th>
                        <th className="text-left px-4 py-2.5">Project</th>
                        <th className="text-left px-4 py-2.5">Type</th>
                        <th className="text-right px-4 py-2.5 font-medium">Mould Cost</th>
                        <th className="text-right px-4 py-2.5 font-medium">Steel Cost</th>
                        <th className="text-right px-4 py-2.5 font-medium">Concrete Cost</th>
                        <th className="text-right px-4 py-2.5 font-medium">Non-Standard Cost</th>
                        <th className="text-right px-4 py-2.5 font-semibold">Total Labour Cost</th>
                      </tr>
                    )}
                  </thead>
                  <tbody>
                    {sortedPoElements.map((el: any) => {
                      const contractors = elementContractorsMap[el.id] || { mouldDoneBy: "—", steelDoneBy: "—", concreteDoneBy: "—" };
                      const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data) : (el.mould_data || {});
                      const mixDesign = mouldData?.info?.mixDesign || el.grade || "M40";
                      const costs = elementCostings[el.id] || {
                        concreteRate: 4500, mixGrade: "M40",
                        planVol: 0, planSteelKg: 0, tenderConcMat: 0, tenderSteelMat: 0,
                        tenderMouldLab: 350, tenderSteelLab: 0, tenderConcLab: 0, tenderTotalLab: 350, tenderTotal: 350,
                        actVol: 0, actSteelKg: 0, actConcMat: 0, actSteelMat: 0,
                        actMouldLab: 0, actSteelLab: 0, actConcLab: 0, actTotalLab: 0, nsCost: 0, actualTotal: 0,
                        profit: 350,
                        estTotal: 0, estSource: "Rates", estLines: [] as any[], estUnmeasured: 0, estMeasured: 0,
                        hasActual: false, liveActual: 0, liveProfit: 0,
                      };
                      const isExpanded = expandedElements[el.id] || false;

                      return (
                        <Fragment key={el.id}>
                          <tr
                            className="border-b border-border/60 hover:bg-accent/5 cursor-pointer"
                            onClick={() => setExpandedElements(prev => ({ ...prev, [el.id]: !prev[el.id] }))}
                          >
                            {viewMode === "production" ? (
                              <>
                                <td className="px-2 py-2.5 text-center" onClick={(e) => {
                                  e.stopPropagation();
                                  setExpandedElements(prev => ({ ...prev, [el.id]: !prev[el.id] }));
                                }}>
                                  <button
                                    type="button"
                                    className="hover:text-primary transition-colors text-muted-foreground p-1 rounded hover:bg-muted"
                                    title="Toggle Element Details"
                                  >
                                    {isExpanded ? <ChevronDown className="w-4 h-4 text-primary" /> : <ChevronRight className="w-4 h-4" />}
                                  </button>
                                </td>
                                <td className="px-4 py-2.5 mono text-primary font-medium whitespace-nowrap">
                                  <div className="font-semibold">{el.mark}</div>
                                  {el.name && el.name !== el.mark && (
                                    <div className="text-[11px] text-muted-foreground font-normal truncate max-w-[280px]">{el.name}</div>
                                  )}
                                </td>
                                <td className="px-4 py-2.5 mono text-xs text-muted-foreground">{el.project_code}</td>
                                <td className="px-4 py-2.5 mono text-xs">{el.sub_type || parseElementTypeFromMark(el.mark).sub_type || el.type}</td>
                                <td className="px-4 py-2.5 mono text-xs">{mixDesign}</td>
                                <td className="px-4 py-2.5 text-right tabular font-mono font-medium">{getPlannedVolume(el).toFixed(2)}</td>
                                <td className="px-4 py-2.5 text-right tabular font-mono font-medium">
                                  {getActualVolume(el) > 0 
                                    ? getActualVolume(el).toFixed(2) 
                                    : (el.status === "Casted" ? getPlannedVolume(el).toFixed(2) : "—")}
                                </td>
                                <td className="px-4 py-2.5 text-right tabular font-mono font-medium">{getPlannedSteel(el).toFixed(3)}</td>
                                <td className="px-4 py-2.5 text-right tabular font-mono font-medium">
                                  {getActualSteel(el) > 0 
                                    ? getActualSteel(el).toFixed(3) 
                                    : (el.status === "Casted" ? getPlannedSteel(el).toFixed(3) : "—")}
                                </td>
                                <td className="px-4 py-2.5 text-right tabular font-mono">{getSurfaceArea(el)}</td>
                                <td className="px-4 py-2.5 text-xs text-muted-foreground font-medium">{contractors.mouldDoneBy}</td>
                                <td className="px-4 py-2.5 text-xs text-muted-foreground font-medium">{contractors.steelDoneBy}</td>
                                <td className="px-4 py-2.5 text-xs text-muted-foreground font-medium">{contractors.concreteDoneBy}</td>
                                <td className="px-4 py-2.5">
                                  <div className="flex items-center gap-1.5 justify-between" title="Activities & consumption logged">
                                    <StatusBadge status={el.status} />
                                    {el.status === "Casted" && (
                                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                                    )}
                                  </div>
                                </td>
                                <td className="px-4 py-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                                  {!isCompleted && (
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveElementFromPO(el)}
                                      className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                                      title="Remove element from this production order"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  )}
                                </td>
                              </>
                            ) : viewMode === "costing" ? (
                              <>
                                <td className="px-4 py-2.5 text-center">
                                  <button
                                    onClick={() => setExpandedElements(prev => ({ ...prev, [el.id]: !prev[el.id] }))}
                                    className="hover:text-primary transition-colors text-muted-foreground"
                                    title="Toggle Cost Breakdown"
                                  >
                                    {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                  </button>
                                </td>
                                <td className="px-4 py-2.5 mono text-xs font-semibold text-foreground whitespace-nowrap">
                                  {el.mark}
                                </td>
                                <td className="px-4 py-2.5 text-right tabular">
                                  ₹{Math.round(costs.actSteelMat).toLocaleString('en-IN')}
                                </td>
                                <td className="px-4 py-2.5 text-right tabular">
                                  ₹{Math.round(costs.actConcMat).toLocaleString('en-IN')}
                                </td>
                                <td className="px-4 py-2.5 text-right tabular font-medium text-foreground">
                                  ₹{Math.round(costs.actSteelMat + costs.actConcMat).toLocaleString('en-IN')}
                                </td>
                                <td className="px-4 py-2.5 text-right tabular">
                                  ₹{Math.round(costs.actTotalLab).toLocaleString('en-IN')}
                                </td>
                                <td className="px-4 py-2.5 text-right tabular text-muted-foreground">
                                  {costs.nsCost > 0 ? `₹${Math.round(costs.nsCost).toLocaleString('en-IN')}` : "—"}
                                </td>
                                <td className="px-4 py-2.5 text-right tabular font-bold text-foreground">
                                  ₹{Math.round(costs.actualTotal).toLocaleString('en-IN')}
                                </td>
                                <td className="px-4 py-2.5 text-right tabular">
                                  <div>₹{Math.round(costs.estTotal).toLocaleString('en-IN')}</div>
                                  <div className="text-[10px] text-muted-foreground">{costs.estSource === "Configurator" ? "Configurator" : "Rate-based"}</div>
                                </td>
                                <td className={cn("px-4 py-2.5 text-right tabular font-bold", !costs.hasActual ? "text-muted-foreground" : costs.liveProfit >= 0 ? "text-emerald-600" : "text-red-600")}>
                                  {costs.hasActual
                                    ? `${costs.liveProfit < 0 ? "−" : ""}₹${Math.round(Math.abs(costs.liveProfit)).toLocaleString('en-IN')}`
                                    : "—"}
                                  {costs.hasActual && costs.estTotal > 0 && (
                                    <div className="text-[10px] font-normal">{((costs.liveProfit / costs.estTotal) * 100).toFixed(1)}%</div>
                                  )}
                                </td>
                              </>
                            ) : (
                              <>
                                <td className="px-4 py-2.5 text-center">
                                  <button
                                    onClick={() => setExpandedElements(prev => ({ ...prev, [el.id]: !prev[el.id] }))}
                                    className="hover:text-primary transition-colors text-muted-foreground"
                                    title="Toggle Element Labour Cost Breakdown"
                                  >
                                    {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                  </button>
                                </td>
                                <td className="px-4 py-2.5 mono text-xs font-semibold text-foreground">
                                  {el.mark}
                                </td>
                                <td className="px-4 py-2.5 mono text-xs text-muted-foreground">{el.project_code}</td>
                                <td className="px-4 py-2.5 mono text-xs">{el.type}</td>
                                <td className="px-4 py-2.5 text-right tabular text-muted-foreground font-medium">
                                  ₹{Math.round(costs.actMouldLab).toLocaleString('en-IN')}
                                </td>
                                <td className="px-4 py-2.5 text-right tabular text-muted-foreground font-medium">
                                  ₹{Math.round(costs.actSteelLab).toLocaleString('en-IN')}
                                </td>
                                <td className="px-4 py-2.5 text-right tabular text-muted-foreground font-medium">
                                  ₹{Math.round(costs.actConcLab).toLocaleString('en-IN')}
                                </td>
                                <td
                                  className="px-4 py-2.5 text-right tabular text-muted-foreground font-medium cursor-pointer hover:bg-primary/10 hover:text-primary transition-colors group"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setNsDialogElementId(el.id);
                                    setNsDialogDescription("");
                                    setNsDialogAmount("");
                                    if (!nsDialogSubcontractor && subcontractors.length > 0) {
                                      setNsDialogSubcontractor({ id: subcontractors[0].id, name: subcontractors[0].name });
                                    }
                                    setIsNsDialogOpen(true);
                                  }}
                                  title="Add Non-Standard Cost"
                                >
                                  <div className="flex items-center justify-end gap-1">
                                    <span>{costs.nsCost > 0 ? `₹${Math.round(costs.nsCost).toLocaleString('en-IN')}` : "—"}</span>
                                    <Plus className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity text-primary" />
                                  </div>
                                </td>
                                <td className="px-4 py-2.5 text-right tabular font-semibold text-foreground">
                                  ₹{Math.round(costs.actTotalLab).toLocaleString('en-IN')}
                                </td>
                              </>
                            )}
                          </tr>
                          {viewMode === "production" && isExpanded && (() => {
                            const contractors = elementContractorsMap[el.id] || { mouldDoneBy: "—", steelDoneBy: "—", concreteDoneBy: "—" };
                            const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data) : (el.mould_data || {});
                            const steelData = typeof el.steel_data === 'string' ? JSON.parse(el.steel_data) : (el.steel_data || {});
                            const matValues = { ...(mouldData?.matValues || {}), ...(steelData?.matValues || {}) };

                            const concreteTheo = getPlannedVolume(el);
                            const plannedSteel = getPlannedSteel(el);
                            const cleanMatValues = sanitizeElementSteelMatValues(matValues, steelData, el);

                            let reinTheo = 0;
                            STEEL_MATERIAL_REQUIREMENTS.filter((r: any) => r.type === "Reinforcement").forEach((col: any) => {
                              reinTheo += getSteelMatValueInMT(col.id, cleanMatValues[col.id]);
                            });

                            if (plannedSteel > 0 && (reinTheo === 0 || reinTheo < plannedSteel)) {
                              reinTheo = plannedSteel;
                            }

                            let strandTheo = 0;
                            STEEL_MATERIAL_REQUIREMENTS.filter((r: any) => r.type === "Strands").forEach((col: any) => {
                              strandTheo += getSteelMatValueInMT(col.id, cleanMatValues[col.id]);
                            });

                            const actuals = mouldData?.actuals || {};
                            const isCasted = el.status === "Casted";
                            const actConcrete = actuals["Concrete"] !== undefined ? actuals["Concrete"] : (isCasted && concreteTheo > 0 ? concreteTheo.toFixed(2) : (concreteTheo > 0 ? concreteTheo.toFixed(2) : "0"));
                            const rawActRein = actuals["Reinforcement"];
                            const hasValidActRein = rawActRein !== undefined && rawActRein !== null && rawActRein !== "" && !isCorruptedActualReinMT(rawActRein, plannedSteel);
                            const actRein = hasValidActRein ? rawActRein : (isCasted && reinTheo > 0 ? reinTheo.toFixed(3) : (reinTheo > 0 ? reinTheo.toFixed(3) : "0"));
                            const actStrand = actuals["Strands"] !== undefined ? actuals["Strands"] : (isCasted && strandTheo > 0 ? strandTheo.toFixed(3) : (strandTheo > 0 ? strandTheo.toFixed(3) : "0"));

                            // Reinforcement by bar diameter (kg): design from the steel schedule, saved actuals, edits
                            const designDiaKg: Record<string, number> = {};
                            REBAR_DIAS.forEach(({ key }) => {
                              const mt = getSteelMatValueInMT(key, cleanMatValues[key]);
                              if (mt > 0) designDiaKg[key] = Number((mt * 1000).toFixed(2));
                            });
                            const savedDiaKg: Record<string, number> = {};
                            Object.entries(actuals.steelByDia || {}).forEach(([k, v]) => {
                              const n = Number(v);
                              if (!isNaN(n)) savedDiaKg[k] = Number((n * 1000).toFixed(2));
                            });
                            const editDia = inlineRmDia[el.id] || {};
                            const diaKeys = REBAR_DIAS.map((d) => d.key).filter(
                              (k) => designDiaKg[k] !== undefined || savedDiaKg[k] !== undefined || editDia[k] !== undefined,
                            );
                            const diaValue = (k: string): string =>
                              editDia[k] !== undefined ? editDia[k]
                                : savedDiaKg[k] !== undefined ? String(savedDiaKg[k])
                                : designDiaKg[k] !== undefined ? String(designDiaKg[k]) : "";
                            const useDia = diaKeys.length > 0;
                            const diaTotalKg = diaKeys.reduce((s, k) => s + (Number(diaValue(k)) || 0), 0);
                            const designDiaTotalKg = Object.values(designDiaKg).reduce((s, v) => s + v, 0);
                            const addableDias = REBAR_DIAS.filter((d) => !diaKeys.includes(d.key));

                            return (
                              <tr className="bg-muted/15">
                                <td colSpan={15} className="px-6 py-4 border-b border-border">
                                  <div className="space-y-4 max-w-5xl">
                                    {/* Verification / Progress Banner */}
                                    {isCasted ? (
                                      <div className="bg-emerald-500/10 border border-emerald-500/20 text-emerald-800 dark:text-emerald-300 rounded p-3 text-xs flex flex-wrap items-center justify-between gap-3 shadow-2xs">
                                        <div className="flex items-center gap-2 font-semibold">
                                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                          <span>Element Casted & Verified</span>
                                          <span className="text-[11px] font-normal text-muted-foreground font-mono">({el.mark})</span>
                                        </div>
                                        <div className="flex items-center gap-4 text-emerald-700 dark:text-emerald-300 font-mono text-[11px]">
                                          <span>Casting Date: {el.casted_date || order?.po_date || 'Logged'}</span>
                                          <span>Mix Design: {mixDesign}</span>
                                          <span>Mould Area: {getSurfaceArea(el)} m²</span>
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="bg-muted/40 border border-border text-foreground rounded p-3 text-xs flex flex-wrap items-center justify-between gap-3 shadow-2xs">
                                        <div className="flex items-center gap-2 font-semibold">
                                          <Layers className="w-4 h-4 text-primary shrink-0" />
                                          <span>Element In Production ({el.mark})</span>
                                        </div>
                                        <div className="flex items-center gap-4 text-muted-foreground font-mono text-[11px]">
                                          <span>Status: {el.status || "Planned"}</span>
                                          <span>Mix Design: {mixDesign}</span>
                                          <span>Mould Area: {getSurfaceArea(el)} m²</span>
                                        </div>
                                      </div>
                                    )}

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                      <div className="bg-card p-4 rounded border border-border space-y-4 shadow-sm">
                                        <h4 className="font-semibold text-foreground text-sm border-b border-border pb-2 flex items-center justify-between">
                                          <span>{isCasted ? "Subcontractor Execution Details" : "Log Production Activity"}</span>
                                          <StatusBadge status={el.status || "Planned"} />
                                        </h4>

                                        <div className="space-y-4">
                                          {/* Mould Prep Activity Row */}
                                          <div className="flex items-center justify-between gap-4 py-1.5 border-b border-border/40 last:border-b-0" onClick={(e) => e.stopPropagation()}>
                                            <div className="w-[140px] shrink-0">
                                              <span className="text-xs font-semibold text-foreground block">Mould Prep</span>
                                            </div>
                                            <Select
                                              value={inlineSubcontractorsMould[el.id] || contractors.mouldDoneById || undefined}
                                              onValueChange={(val) => setInlineSubcontractorsMould(prev => ({ ...prev, [el.id]: val }))}
                                              disabled={isSaving}
                                            >
                                              <SelectTrigger className="h-8 text-xs flex-1"><SelectValue placeholder={contractors.mouldDoneBy !== "—" ? contractors.mouldDoneBy : "Select Contractor"} /></SelectTrigger>
                                              <SelectContent>
                                                {subcontractors.map((s: any) => (
                                                  <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                                                ))}
                                              </SelectContent>
                                            </Select>
                                          </div>

                                        {/* Steel Tied Activity Row */}
                                        <div className="flex items-center justify-between gap-4 py-1.5 border-b border-border/40 last:border-b-0" onClick={(e) => e.stopPropagation()}>
                                          <div className="w-[140px] shrink-0">
                                            <span className="text-xs font-semibold text-foreground block">Steel Tied</span>
                                          </div>
                                          <Select
                                            value={inlineSubcontractorsSteel[el.id] || contractors.steelDoneById || undefined}
                                            onValueChange={(val) => setInlineSubcontractorsSteel(prev => ({ ...prev, [el.id]: val }))}
                                            disabled={isSaving}
                                          >
                                            <SelectTrigger className="h-8 text-xs flex-1"><SelectValue placeholder={contractors.steelDoneBy !== "—" ? contractors.steelDoneBy : "Select Contractor"} /></SelectTrigger>
                                            <SelectContent>
                                              {subcontractors.map((s: any) => (
                                                <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                                              ))}
                                            </SelectContent>
                                          </Select>
                                        </div>

                                        {/* Concrete Casted Activity Row */}
                                        <div className="flex items-center justify-between gap-4 py-1.5 border-b border-border/40 last:border-b-0" onClick={(e) => e.stopPropagation()}>
                                          <div className="w-[140px] shrink-0">
                                            <span className="text-xs font-semibold text-foreground block">Concrete Casted</span>
                                          </div>
                                          <Select
                                            value={inlineSubcontractorsConcrete[el.id] || contractors.concreteDoneById || undefined}
                                            onValueChange={(val) => setInlineSubcontractorsConcrete(prev => ({ ...prev, [el.id]: val }))}
                                            disabled={isSaving}
                                          >
                                            <SelectTrigger className="h-8 text-xs flex-1"><SelectValue placeholder={contractors.concreteDoneBy !== "—" ? contractors.concreteDoneBy : "Select Contractor"} /></SelectTrigger>
                                            <SelectContent>
                                              {subcontractors.map((s: any) => (
                                                <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                                              ))}
                                            </SelectContent>
                                          </Select>
                                        </div>

                                        {/* Single Done Button */}
                                        <div className="flex justify-end pt-2" onClick={(e) => e.stopPropagation()}>
                                          <Button
                                            size="sm"
                                            disabled={isSaving || (!inlineSubcontractorsMould[el.id] && !inlineSubcontractorsSteel[el.id] && !inlineSubcontractorsConcrete[el.id])}
                                            onClick={() => handleInlineBatchActivities(el)}
                                            className={isCasted ? "bg-slate-700 hover:bg-slate-800 text-white" : "bg-primary hover:bg-primary/90"}
                                          >
                                            {isCasted ? "Update Activities" : "Log Done"}
                                          </Button>
                                        </div>
                                      </div>
                                    </div>

                                    <div className="bg-card p-4 rounded border border-border space-y-3 shadow-sm">
                                      <h4 className="font-semibold text-foreground text-sm border-b border-border pb-2 flex items-center justify-between">
                                        <span>Raw Material Consumption</span>
                                        {isCasted && (
                                          <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">✓ Logged</span>
                                        )}
                                      </h4>
                                      <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
                                        {/* One grid: material · unit · design · actual */}
                                        <div className="rounded border border-border overflow-hidden">
                                          <div className="grid grid-cols-[minmax(0,1fr)_56px_88px_104px] items-center gap-x-3 px-3 py-1.5 bg-muted/40 border-b border-border text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
                                            <span>Material</span>
                                            <span>Unit</span>
                                            <span className="text-right">Design</span>
                                            <span className="text-right">Actual</span>
                                          </div>
                                          <div className="divide-y divide-border/60 text-xs">
                                            <div className="grid grid-cols-[minmax(0,1fr)_56px_88px_104px] items-center gap-x-3 px-3 py-1.5">
                                              <span className="font-semibold">Concrete</span>
                                              <span className="text-muted-foreground">m³</span>
                                              <span className="text-right tabular text-muted-foreground">{concreteTheo.toFixed(3)}</span>
                                              <Input
                                                type="number"
                                                step="0.001"
                                                className="h-7 w-full text-xs text-right font-medium tabular bg-primary/10 border-primary/20 text-primary"
                                                value={inlineRmConcrete[el.id] !== undefined ? inlineRmConcrete[el.id] : actConcrete}
                                                onChange={(e) => setInlineRmConcrete(prev => ({ ...prev, [el.id]: e.target.value }))}
                                              />
                                            </div>

                                            {/* Reinforcement by bar size (kg) */}
                                            {diaKeys.map((k) => {
                                              const dia = REBAR_DIAS.find((d) => d.key === k)?.dia;
                                              const design = designDiaKg[k] || 0;
                                              return (
                                                <div key={k} className="grid grid-cols-[minmax(0,1fr)_56px_88px_104px] items-center gap-x-3 px-3 py-1.5">
                                                  <span className="font-semibold">Steel · {dia} mm</span>
                                                  <span className="text-muted-foreground">kg</span>
                                                  <span className="text-right tabular text-muted-foreground">{design > 0 ? design.toFixed(1) : "—"}</span>
                                                  <Input
                                                    type="number"
                                                    step="0.1"
                                                    min="0"
                                                    className="h-7 w-full text-xs text-right font-medium tabular bg-primary/10 border-primary/20 text-primary"
                                                    value={diaValue(k)}
                                                    onChange={(e) => setInlineRmDia((prev) => ({ ...prev, [el.id]: { ...(prev[el.id] || {}), [k]: e.target.value } }))}
                                                  />
                                                </div>
                                              );
                                            })}

                                            {/* Reinforcement total: the sum of bar sizes, or entered directly */}
                                            <div className={cn("grid grid-cols-[minmax(0,1fr)_56px_88px_104px] items-center gap-x-3 px-3 py-1.5", useDia && "bg-muted/20")}>
                                              <span className="font-semibold flex items-center gap-2 min-w-0">
                                                <span className="truncate">{useDia ? "Reinforcement total" : "Reinforcement"}</span>
                                                <button
                                                  type="button"
                                                  className="text-[10px] font-normal text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    setSteelDetailsEl({ el, matValues });
                                                  }}
                                                >
                                                  Detail
                                                </button>
                                              </span>
                                              <span className="text-muted-foreground">{useDia ? "kg" : "MT"}</span>
                                              <span className="text-right tabular text-muted-foreground">
                                                {useDia ? (designDiaTotalKg > 0 ? designDiaTotalKg.toFixed(1) : (reinTheo * 1000).toFixed(1)) : reinTheo.toFixed(3)}
                                              </span>
                                              {useDia ? (
                                                <span className="text-right tabular font-semibold text-primary pr-2">{diaTotalKg.toFixed(1)}</span>
                                              ) : (
                                                <Input
                                                  type="number"
                                                  step="0.001"
                                                  className="h-7 w-full text-xs text-right font-medium tabular bg-primary/10 border-primary/20 text-primary"
                                                  value={inlineRmReinforcement[el.id] !== undefined ? inlineRmReinforcement[el.id] : actRein}
                                                  onChange={(e) => setInlineRmReinforcement(prev => ({ ...prev, [el.id]: e.target.value }))}
                                                />
                                              )}
                                            </div>

                                            <div className="grid grid-cols-[minmax(0,1fr)_56px_88px_104px] items-center gap-x-3 px-3 py-1.5">
                                              <span className="font-semibold">Strands</span>
                                              <span className="text-muted-foreground">MT</span>
                                              <span className="text-right tabular text-muted-foreground">{strandTheo.toFixed(3)}</span>
                                              <Input
                                                type="number"
                                                step="0.001"
                                                className="h-7 w-full text-xs text-right font-medium tabular bg-primary/10 border-primary/20 text-primary"
                                                value={inlineRmStrands[el.id] !== undefined ? inlineRmStrands[el.id] : actStrand}
                                                onChange={(e) => setInlineRmStrands(prev => ({ ...prev, [el.id]: e.target.value }))}
                                              />
                                            </div>
                                          </div>
                                        </div>

                                        {addableDias.length > 0 && (
                                          <Select
                                            value=""
                                            onValueChange={(k) => setInlineRmDia((prev) => ({ ...prev, [el.id]: { ...(prev[el.id] || {}), [k]: "" } }))}
                                          >
                                            <SelectTrigger className="h-7 w-44 text-[11px]">
                                              <SelectValue placeholder={useDia ? "+ Add another bar size" : "+ Enter steel by bar size"} />
                                            </SelectTrigger>
                                            <SelectContent>
                                              {addableDias.map((d) => (
                                                <SelectItem key={d.key} value={d.key} className="text-xs">{d.dia} mm</SelectItem>
                                              ))}
                                            </SelectContent>
                                          </Select>
                                        )}
                                      </div>

                                      <div className="flex justify-end pt-2" onClick={(e) => e.stopPropagation()}>
                                        <Button
                                          size="sm"
                                          disabled={isSaving}
                                          className="bg-emerald-600 hover:bg-emerald-700"
                                          onClick={async () => {
                                            const finalConcrete = inlineRmConcrete[el.id] !== undefined 
                                               ? Number(inlineRmConcrete[el.id]) 
                                               : (concreteTheo > 0 ? concreteTheo : 0);
                                             const badDia = diaKeys.find((k) => diaValue(k) !== "" && (isNaN(Number(diaValue(k))) || Number(diaValue(k)) < 0));
                                             if (badDia) {
                                               toast.error(`Enter a valid kg value for ${badDia.replace("steel_", "")} mm steel.`);
                                               return;
                                             }
                                             const finalRein = useDia
                                               ? diaTotalKg / 1000
                                               : inlineRmReinforcement[el.id] !== undefined
                                               ? Number(inlineRmReinforcement[el.id])
                                               : (reinTheo > 0 ? reinTheo : 0);
                                             const steelByDia: Record<string, number> | undefined = useDia
                                               ? Object.fromEntries(diaKeys.map((k) => [k, Number(((Number(diaValue(k)) || 0) / 1000).toFixed(4))]))
                                               : mouldData?.actuals?.steelByDia;
                                             const finalStrands = inlineRmStrands[el.id] !== undefined 
                                               ? Number(inlineRmStrands[el.id]) 
                                               : (strandTheo > 0 ? strandTheo : 0);

                                            setIsSaving(true);
                                            try {
                                              const subMould = inlineSubcontractorsMould[el.id];
                                              const subSteel = inlineSubcontractorsSteel[el.id];
                                              const subConcrete = inlineSubcontractorsConcrete[el.id];
                                              const curContractors = elementContractorsMap[el.id] || {};
                                              const subMouldObj = subcontractors.find((s: any) => s.id === subMould);
                                              const subSteelObj = subcontractors.find((s: any) => s.id === subSteel);
                                              const subConcObj = subcontractors.find((s: any) => s.id === subConcrete);

                                              const updatedMouldData = {
                                                ...mouldData,
                                                actuals: {
                                                  ...(mouldData?.actuals || {}),
                                                  Concrete: Number(Number(finalConcrete).toFixed(3)),
                                                  Reinforcement: Number(Number(finalRein).toFixed(4)),
                                                  Strands: Number(Number(finalStrands).toFixed(4)),
                                                  ...(steelByDia ? { steelByDia } : {}),
                                                  consumption_saved: true
                                                },
                                                consumption_saved: true,
                                                subcontractors: {
                                                  mouldDoneBy: subMouldObj?.name || mouldData?.subcontractors?.mouldDoneBy || curContractors.mouldDoneBy || "—",
                                                  steelDoneBy: subSteelObj?.name || mouldData?.subcontractors?.steelDoneBy || curContractors.steelDoneBy || "—",
                                                  concreteDoneBy: subConcObj?.name || mouldData?.subcontractors?.concreteDoneBy || curContractors.concreteDoneBy || "—",
                                                  mouldDoneById: subMould || mouldData?.subcontractors?.mouldDoneById || curContractors.mouldDoneById,
                                                  steelDoneById: subSteel || mouldData?.subcontractors?.steelDoneById || curContractors.steelDoneById,
                                                  concreteDoneById: subConcrete || mouldData?.subcontractors?.concreteDoneById || curContractors.concreteDoneById,
                                                }
                                              };

                                              // Check subcontractors from elementContractorsMap or currently selected inline
                                              const contractors = curContractors;
                                              const hasMould = Boolean(contractors.mouldDoneById || subMould);
                                              const hasSteel = Boolean(contractors.steelDoneById || subSteel);
                                              const hasConc = Boolean(contractors.concreteDoneById || subConcrete);

                                              // If inline subcontractors were selected, insert their DPR records too
                                              const dprRecords: any[] = [];
                                              if (subMould && !contractors.mouldDoneById) {
                                                dprRecords.push({
                                                  project_code: el.project_code || "PR-2401",
                                                  element_id: el.mark,
                                                  activity_type: "Mould_Prep",
                                                  subcontractor_id: subMould,
                                                  quantity: 1,
                                                  unit: "Nos",
                                                  status: "Approved",
                                                  work_date: new Date().toISOString().split('T')[0]
                                                });
                                              }
                                              if (subSteel && !contractors.steelDoneById) {
                                                dprRecords.push({
                                                  project_code: el.project_code || "PR-2401",
                                                  element_id: el.mark,
                                                  activity_type: "Steel_Tied",
                                                  subcontractor_id: subSteel,
                                                  quantity: (finalRein + finalStrands) * 1000,
                                                  unit: "kg",
                                                  status: "Approved",
                                                  work_date: new Date().toISOString().split('T')[0]
                                                });
                                              }
                                              if (subConcrete && !contractors.concreteDoneById) {
                                                dprRecords.push({
                                                  project_code: el.project_code || "PR-2401",
                                                  element_id: el.mark,
                                                  activity_type: "Casted",
                                                  subcontractor_id: subConcrete,
                                                  quantity: finalConcrete,
                                                  unit: "m3",
                                                  status: "Approved",
                                                  work_date: new Date().toISOString().split('T')[0]
                                                });
                                              }
                                              if (dprRecords.length > 0) {
                                                await (supabase as any).from("daily_progress_reports").insert(dprRecords);
                                              }

                                              const updatePayload: any = { mould_data: updatedMouldData };

                                              // When raw material consumption + mould, steel, and concrete subcontractors are entered -> check candidate for casting!
                                              const allSubcontractorsLogged = Boolean(hasMould && hasSteel && hasConc);
                                              const shouldBeCasted = allSubcontractorsLogged && finalConcrete > 0;

                                              // Resolve project's inventory stock location (e.g. Factory)
                                              const proj = projects.find((p: any) => p.project_code === el.project_code || p.id === el.project_code);
                                              const targetLocation = proj?.location || "Factory";

                                              if (shouldBeCasted && el.status !== "Casted") {
                                                // STRICT INVENTORY AVAILABILITY CHECK BEFORE CASTING
                                                const invResult = await validateAndDeductCastingStock(
                                                  [{ ...el, concrete_volume: finalConcrete, mould_data: updatedMouldData }],
                                                  order?.po_no || orderId,
                                                  projectDesignMixList,
                                                  targetLocation
                                                );

                                                if (!invResult.ok) {
                                                  toast.error(invResult.message, { duration: 9000 });
                                                  // DO NOT ALLOW STATUS CHANGE TO CASTED! Keep in current production status
                                                  updatePayload.status = "In Production";
                                                  delete updatePayload.casted_date;
                                                  await safeUpdateProjectElement(supabase, el, updatePayload);
                                                  queryClient.invalidateQueries({ queryKey: ["po_elements"] });
                                                  queryClient.invalidateQueries({ queryKey: ["production_order", orderId] });
                                                  return;
                                                } else if (invResult.deductedMaterialsCount > 0) {
                                                  toast.info(invResult.message);
                                                }
                                              }

                                              if (shouldBeCasted || el.status === "Casted") {
                                                updatePayload.status = "Casted";
                                                updatePayload.casted_date = el.casted_date || new Date().toISOString().split('T')[0];
                                                const marginMouldData = calculateElementActiveMargin(
                                                  el,
                                                  projectRateRevisionsList,
                                                  projectRateAnalysisList,
                                                  projectRawRatesList,
                                                  projectDesignMixList,
                                                  projects,
                                                  dbRates,
                                                  updatedMouldData
                                                );
                                                updatePayload.mould_data = marginMouldData;
                                              } else {
                                                updatePayload.status = el.status || "Planned";
                                              }

                                              const { error } = await safeUpdateProjectElement(supabase, el, updatePayload);
                                              if (error) {
                                                console.warn("[Save Consumption] Supabase update notice:", error);
                                              }
                                              toast.success(shouldBeCasted ? "Saved! All subcontractors and consumption verified. Element status changed to Casted." : "Raw material consumption saved! Select all 3 subcontractors and click 'Log Done' to complete casting.");

                                              // Auto-complete PO if all elements Casted
                                              const otherCompleted = poElements.filter(other => other.id !== el.id && other.status === "Casted").length;
                                              if (shouldBeCasted && otherCompleted + 1 === poElements.length) {
                                                await (supabase as any).from("production_orders").update({ status: "Casted" }).eq("id", orderId);
                                                toast.success("All elements Casted. Production Order status updated to Casted!");
                                              }

                                              // If element is already Casted, reconcile stock consumption difference in Inventory
                                              if (el.status === "Casted" || shouldBeCasted) {
                                                try {
                                                  const recon = await reconcileCastingStockDeltaForElement(
                                                    { ...el, mould_data: updatePayload.mould_data },
                                                    order?.po_no || orderId,
                                                    projectDesignMixList
                                                  );
                                                  if (recon.ok && recon.message.includes("Inventory updated")) {
                                                    toast.info(recon.message);
                                                  }
                                                  queryClient.invalidateQueries({ queryKey: ["inventory_location_stock"] });
                                                  queryClient.invalidateQueries({ queryKey: ["inventory_raw_materials"] });
                                                  queryClient.invalidateQueries({ queryKey: ["inventory_transactions"] });
                                                  queryClient.invalidateQueries({ queryKey: ["project_elements_planning"] });
                                                } catch (invErr) {
                                                  console.warn("[Inventory] Reconciliation notice:", invErr);
                                                }
                                              }
                                              queryClient.invalidateQueries({ queryKey: ["daily_progress_reports_for_po"] });
                                              queryClient.invalidateQueries({ queryKey: ["po_raw_material_elements"] });
                                              queryClient.invalidateQueries({ queryKey: ["po_elements"] });
                                              queryClient.invalidateQueries({ queryKey: ["production_order", orderId] });
                                              queryClient.invalidateQueries({ queryKey: ["production_orders"] });
                                            } catch (e: any) {
                                              toast.error("Failed to save consumption: " + e.message);
                                            } finally {
                                              setIsSaving(false);
                                            }
                                          }}
                                        >
                                          {isCasted ? "Update Consumption" : "Save Consumption"}
                                        </Button>
                                      </div>
                                    </div>

                                  </div>


                                </div>
                              </td>
                            </tr>
                          );
                          })()}
                          {viewMode === "costing" && isExpanded && (() => {
                            return (
                              <tr className="bg-muted/10">
                                <td colSpan={10} className="px-6 py-4 border-b border-border text-xs">
                                  {/* Estimate vs actual */}
                                  <div className="mb-5 max-w-6xl space-y-2">
                                    <h4 className="font-semibold text-foreground uppercase tracking-wider text-[10px]">
                                      Estimated vs Actual Production Cost
                                      <span className="ml-2 normal-case tracking-normal font-normal text-muted-foreground">
                                        {costs.estSource === "Configurator"
                                          ? "Estimate from the Configurator rate analysis saved when this element was loaded"
                                          : "No Configurator estimate on this element (loaded earlier); estimate is from project rates"}
                                      </span>
                                    </h4>
                                    {(() => {
                                      const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
                                      const sumCat = (cats: string[]) => costs.estLines.filter((l: any) => cats.includes(l.category)).reduce((s: number, l: any) => s + (Number(l.amount) || 0), 0);
                                      const qtyCat = (cat: string) => costs.estLines.find((l: any) => l.category === cat)?.qty ?? 0;
                                      const rows: Array<{ head: string; estQty: string; est: number; actQty: string; act: number | null }> =
                                        costs.estSource === "Configurator"
                                          ? [
                                              { head: "Concrete", estQty: `${Number(qtyCat("Concrete")).toFixed(2)} m³`, est: sumCat(["Concrete"]), actQty: costs.hasActual ? `${costs.actVol.toFixed(2)} m³` : "—", act: costs.hasActual ? costs.actConcMat : null },
                                              { head: "Steel", estQty: `${Number(qtyCat("Steel")).toFixed(1)} kg`, est: sumCat(["Steel"]), actQty: costs.hasActual ? `${costs.actSteelKg.toFixed(1)} kg` : "—", act: costs.hasActual ? costs.actSteelMat : null },
                                              { head: "Labour (steel / mould / concrete)", estQty: "Steel labour", est: sumCat(["Steel Labour"]), actQty: costs.hasActual ? "As logged" : "—", act: costs.hasActual ? costs.actTotalLab - costs.nsCost : null },
                                              { head: "Non-standard costs", estQty: "—", est: 0, actQty: costs.nsCost > 0 ? "Logged" : "—", act: costs.hasActual ? costs.nsCost : null },
                                              ...costs.estLines
                                                .filter((l: any) => !MEASURED_ESTIMATE_CATEGORIES.has(l.category))
                                                .map((l: any) => ({ head: `${l.component} (not measured, at estimate)`, estQty: `${Number(l.qty).toFixed(2)} ${l.unit}`, est: Number(l.amount) || 0, actQty: "—", act: costs.hasActual ? Number(l.amount) || 0 : null })),
                                            ]
                                          : [
                                              { head: "Concrete", estQty: `${costs.planVol.toFixed(2)} m³`, est: costs.tenderConcMat, actQty: costs.hasActual ? `${costs.actVol.toFixed(2)} m³` : "—", act: costs.hasActual ? costs.actConcMat : null },
                                              { head: "Steel", estQty: `${costs.planSteelKg.toFixed(1)} kg`, est: costs.tenderSteelMat, actQty: costs.hasActual ? `${costs.actSteelKg.toFixed(1)} kg` : "—", act: costs.hasActual ? costs.actSteelMat : null },
                                              { head: "Labour", estQty: "—", est: costs.tenderTotalLab, actQty: costs.hasActual ? "As logged" : "—", act: costs.hasActual ? costs.actTotalLab - costs.nsCost : null },
                                              { head: "Non-standard costs", estQty: "—", est: 0, actQty: "—", act: costs.hasActual ? costs.nsCost : null },
                                            ];
                                      return (
                                        <div className="bg-card rounded border border-border shadow-xs overflow-x-auto">
                                          <table className="w-full text-xs">
                                            <thead className="bg-muted/30 text-[10px] uppercase tracking-wider text-muted-foreground">
                                              <tr>
                                                <th className="text-left px-3 py-1.5">Cost head</th>
                                                <th className="text-right px-3 py-1.5">Est. qty</th>
                                                <th className="text-right px-3 py-1.5">Estimated</th>
                                                <th className="text-right px-3 py-1.5">Actual qty</th>
                                                <th className="text-right px-3 py-1.5">Actual</th>
                                                <th className="text-right px-3 py-1.5">Profit</th>
                                              </tr>
                                            </thead>
                                            <tbody>
                                              {rows.map((r, i) => {
                                                const diff = r.act === null ? null : r.est - r.act;
                                                return (
                                                  <tr key={i} className="border-t border-border/60">
                                                    <td className="px-3 py-1.5">{r.head}</td>
                                                    <td className="px-3 py-1.5 text-right tabular text-muted-foreground">{r.estQty}</td>
                                                    <td className="px-3 py-1.5 text-right tabular">{inr(r.est)}</td>
                                                    <td className="px-3 py-1.5 text-right tabular text-muted-foreground">{r.actQty}</td>
                                                    <td className="px-3 py-1.5 text-right tabular">{r.act === null ? "—" : inr(r.act)}</td>
                                                    <td className={cn("px-3 py-1.5 text-right tabular", diff === null || Math.abs(diff) < 0.5 ? "text-muted-foreground" : diff > 0 ? "text-emerald-600" : "text-red-600")}>
                                                      {diff === null ? "—" : `${diff < 0 ? "−" : ""}${inr(Math.abs(diff))}`}
                                                    </td>
                                                  </tr>
                                                );
                                              })}
                                            </tbody>
                                            <tfoot className="border-t-2 border-border font-semibold">
                                              <tr>
                                                <td className="px-3 py-1.5" colSpan={2}>Total</td>
                                                <td className="px-3 py-1.5 text-right tabular">{inr(costs.estTotal)}</td>
                                                <td></td>
                                                <td className="px-3 py-1.5 text-right tabular">{costs.hasActual ? inr(costs.liveActual) : "—"}</td>
                                                <td className={cn("px-3 py-1.5 text-right tabular", !costs.hasActual ? "text-muted-foreground" : costs.liveProfit >= 0 ? "text-emerald-600" : "text-red-600")}>
                                                  {costs.hasActual ? `${costs.liveProfit < 0 ? "−" : ""}${inr(Math.abs(costs.liveProfit))}` : "Log consumption to see profit"}
                                                </td>
                                              </tr>
                                            </tfoot>
                                          </table>
                                        </div>
                                      );
                                    })()}
                                  </div>
                                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-6xl">
                                    {/* Material Cost Breakdown */}
                                    <div className="space-y-3">
                                      <h4 className="font-semibold text-foreground uppercase tracking-wider text-[10px]">Actual Material Cost Breakdown (Rate: Steel ₹{Math.round(costs.steelRate || 61)}/kg, Concrete {costs.mixGrade} ₹{costs.concreteRate}/m³)</h4>
                                      <div className="bg-card p-3 rounded border border-border shadow-xs text-muted-foreground space-y-1.5">
                                        <div>Concrete: <span className="font-medium text-foreground">{costs.actVol.toFixed(2)} m³ @ ₹{costs.concreteRate}/m³</span> = <span className="font-semibold text-foreground">₹{Math.round(costs.actConcMat).toLocaleString('en-IN')}</span></div>
                                        <div>Steel: <span className="font-medium text-foreground">{costs.actSteelKg.toFixed(1)} kg @ ₹{Math.round(costs.steelRate || 61)}/kg</span> = <span className="font-semibold text-foreground">₹{Math.round(costs.actSteelMat).toLocaleString('en-IN')}</span></div>
                                        <div className="pt-1.5 border-t border-dashed border-border flex justify-between font-semibold text-foreground">
                                          <span>Total Material Cost:</span>
                                          <span>₹{Math.round(costs.actConcMat + costs.actSteelMat).toLocaleString('en-IN')}</span>
                                        </div>
                                      </div>
                                    </div>

                                    {/* Labour Cost Breakdown */}
                                    <div className="space-y-3">
                                      <h4 className="font-semibold text-foreground uppercase tracking-wider text-[10px]">Actual Labour Cost Breakdown (Rate: Mould ₹350/pc, Steel ₹5/kg, Concrete ₹150/m³)</h4>
                                      <div className="bg-card p-3 rounded border border-border shadow-xs text-muted-foreground space-y-1.5">
                                        <div>Mould Setup (Fixed): <span className="font-medium text-foreground">Fixed rate</span> = <span className="font-semibold text-foreground">₹{costs.actMouldLab}</span></div>
                                        <div>Steel Tying: <span className="font-medium text-foreground">{costs.actSteelKg.toFixed(1)} kg @ ₹5/kg</span> = <span className="font-semibold text-foreground">₹{Math.round(costs.actSteelLab).toLocaleString('en-IN')}</span></div>
                                        <div>Concrete Casting: <span className="font-medium text-foreground">{costs.actVol.toFixed(2)} m³ @ ₹150/m³</span> = <span className="font-semibold text-foreground">₹{Math.round(costs.actConcLab).toLocaleString('en-IN')}</span></div>
                                        <div className="pt-1.5 border-t border-dashed border-border flex justify-between font-semibold text-foreground">
                                          <span>Total Labour Cost:</span>
                                          <span>₹{Math.round(costs.actTotalLab).toLocaleString('en-IN')}</span>
                                        </div>
                                      </div>
                                    </div>

                                    {/* Non-Standard Costs */}
                                    <div className="space-y-3">
                                      <h4 className="font-semibold text-foreground uppercase tracking-wider text-[10px]">Non-Standard Costs</h4>
                                      <div className="bg-card p-3 rounded border border-border shadow-xs text-muted-foreground space-y-3">
                                        {(nonStandardCosts[el.id] || []).map((ns, idx) => {
                                          const subcon = subcontractors.find((s: any) => s.id === ns.subcontractorId);
                                          return (
                                            <div key={idx} className="flex justify-between items-center text-xs">
                                              <span>{ns.type} {subcon ? <span className="text-[10px] text-muted-foreground ml-1">({subcon.name})</span> : ""}</span>
                                              <span className="font-semibold text-foreground">₹{Math.round(ns.amount).toLocaleString('en-IN')}</span>
                                            </div>
                                          );
                                        })}
                                        {(!nonStandardCosts[el.id] || nonStandardCosts[el.id].length === 0) && (
                                          <div className="text-xs text-muted-foreground italic">No non-standard costs logged.</div>
                                        )}
                                        <div className="pt-1.5 border-t border-dashed border-border flex justify-between font-semibold text-foreground">
                                          <span>Total Non-Standard Cost:</span>
                                          <span>₹{Math.round(costs.nsCost).toLocaleString('en-IN')}</span>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            );
                          })()}
                          {viewMode === "labour" && isExpanded && (() => {
                            const contractors = elementContractorsMap[el.id] || { mouldDoneBy: "—", steelDoneBy: "—", concreteDoneBy: "—" };
                            const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data) : (el.mould_data || {});
                            const mouldLabRate = mouldData?.costing_rates?.mouldLab ?? 350;
                            const steelLabRate = mouldData?.costing_rates?.steelLab ?? 5;
                            const concLabRate = mouldData?.costing_rates?.concLab ?? 150;
                            const elNsCosts = nonStandardCosts[el.id] || [];

                            return (
                              <tr className="bg-muted/10">
                                <td colSpan={9} className="px-6 py-4 border-b border-border text-xs">
                                  <div className="space-y-4 max-w-5xl">
                                    <div className="flex items-center justify-between border-b border-border/60 pb-2">
                                      <h4 className="font-semibold text-foreground uppercase tracking-wider text-[11px] flex items-center gap-2">
                                        <Building2 className="w-3.5 h-3.5 text-primary" />
                                        Detailed Labour Breakdown - <span className="text-primary">{el.mark}</span> ({el.type || "Element"})
                                      </h4>
                                      <span className="text-xs font-semibold text-foreground bg-primary/10 px-2.5 py-0.5 rounded border border-primary/20">
                                        Total Labour Cost: ₹{Math.round(costs.actTotalLab).toLocaleString('en-IN')}
                                      </span>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                      {/* Standard Labour Activities Card */}
                                      <div className="bg-card p-4 rounded border border-border space-y-3 shadow-xs">
                                        <h5 className="font-semibold text-foreground text-xs uppercase tracking-wider border-b border-border/40 pb-2">
                                          Labour Activities & Subcontractors
                                        </h5>
                                        
                                        <div className="space-y-2.5 text-xs">
                                          {/* Mould Prep */}
                                          <div className="flex items-center justify-between p-2.5 rounded bg-muted/20 border border-border/40">
                                            <div>
                                              <div className="font-medium text-foreground">Mould Preparation</div>
                                              <div className="text-[11px] text-muted-foreground mt-0.5">
                                                Mould Done By: <strong className="text-foreground font-semibold">{contractors.mouldDoneBy}</strong>
                                              </div>
                                            </div>
                                            <div className="text-right">
                                              <div className="font-semibold text-foreground">₹{Math.round(costs.actMouldLab).toLocaleString('en-IN')}</div>
                                              <div className="text-[10px] text-muted-foreground">Fixed Rate: ₹{mouldLabRate}/pc{mouldData?.costing_rates?.mouldRateTypeName ? ` · ${mouldData.costing_rates.mouldRateTypeName}` : ''}</div>
                                            </div>
                                          </div>

                                          {/* Steel Tying */}
                                          <div className="flex items-center justify-between p-2.5 rounded bg-muted/20 border border-border/40">
                                            <div>
                                              <div className="font-medium text-foreground">Steel Tying</div>
                                              <div className="text-[11px] text-muted-foreground mt-0.5">
                                                Steel Done By: <strong className="text-foreground font-semibold">{contractors.steelDoneBy}</strong>
                                              </div>
                                            </div>
                                            <div className="text-right">
                                              <div className="font-semibold text-foreground">₹{Math.round(costs.actSteelLab).toLocaleString('en-IN')}</div>
                                              <div className="text-[10px] text-muted-foreground">{costs.actSteelKg.toFixed(1)} kg @ ₹{steelLabRate}/kg</div>
                                            </div>
                                          </div>

                                          {/* Concrete Casting */}
                                          <div className="flex items-center justify-between p-2.5 rounded bg-muted/20 border border-border/40">
                                            <div>
                                              <div className="font-medium text-foreground">Concrete Casting</div>
                                              <div className="text-[11px] text-muted-foreground mt-0.5">
                                                Concrete Done By: <strong className="text-foreground font-semibold">{contractors.concreteDoneBy}</strong>
                                              </div>
                                            </div>
                                            <div className="text-right">
                                              <div className="font-semibold text-foreground">₹{Math.round(costs.actConcLab).toLocaleString('en-IN')}</div>
                                              <div className="text-[10px] text-muted-foreground">{costs.actVol.toFixed(2)} m³ @ ₹{concLabRate}/m³</div>
                                            </div>
                                          </div>
                                        </div>
                                      </div>

                                      {/* Non-Standard Costs Card */}
                                      <div className="bg-card p-4 rounded border border-border space-y-3 shadow-xs flex flex-col justify-between">
                                        <div>
                                          <div className="flex items-center justify-between border-b border-border/40 pb-2">
                                            <h5 className="font-semibold text-foreground text-xs uppercase tracking-wider">
                                              Non-Standard & Extra Costs
                                            </h5>
                                            <Button
                                              size="sm"
                                              variant="outline"
                                              className="h-6 text-[11px] px-2 gap-1"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setNsDialogElementId(el.id);
                                                setNsDialogDescription("");
                                                setNsDialogAmount("");
                                                if (!nsDialogSubcontractor && subcontractors.length > 0) {
                                                  setNsDialogSubcontractor({ id: subcontractors[0].id, name: subcontractors[0].name });
                                                }
                                                setIsNsDialogOpen(true);
                                              }}
                                            >
                                              <Plus className="w-3 h-3" /> Add Cost
                                            </Button>
                                          </div>

                                          <div className="mt-3 space-y-2">
                                            {elNsCosts.length > 0 ? (
                                              elNsCosts.map((ns, idx) => {
                                                const subcon = subcontractors.find((s: any) => s.id === ns.subcontractorId);
                                                return (
                                                  <div key={idx} className="flex justify-between items-center text-xs p-2.5 rounded bg-muted/20 border border-border/40">
                                                    <div>
                                                      <span className="font-medium text-foreground">{ns.type}</span>
                                                      {subcon && (
                                                        <span className="text-[10px] text-muted-foreground block mt-0.5">
                                                          Subcontractor: {subcon.name}
                                                        </span>
                                                      )}
                                                    </div>
                                                    <span className="font-semibold text-foreground">₹{Math.round(ns.amount).toLocaleString('en-IN')}</span>
                                                  </div>
                                                );
                                              })
                                            ) : (
                                              <div className="text-xs text-muted-foreground italic py-4 text-center border border-dashed border-border/60 rounded">
                                                No non-standard costs logged for this element.
                                              </div>
                                            )}
                                          </div>
                                        </div>

                                        <div className="pt-2 border-t border-dashed border-border/60 flex justify-between items-center text-xs">
                                          <span className="font-semibold text-foreground">Total Non-Standard Cost:</span>
                                          <span className="font-bold text-foreground">₹{Math.round(costs.nsCost).toLocaleString('en-IN')}</span>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            );
                          })()}
                        </Fragment>
                      );
                    })}
                  </tbody>
                  {viewMode === "production" && sortedPoElements.length > 0 && (() => {
                    let planVolSum = 0, actVolSum = 0, planSteelSum = 0, actSteelSum = 0;
                    sortedPoElements.forEach((el: any) => {
                      planVolSum += getPlannedVolume(el);
                      actVolSum += getActualVolume(el) > 0 ? getActualVolume(el) : (el.status === "Casted" ? getPlannedVolume(el) : 0);
                      planSteelSum += getPlannedSteel(el);
                      actSteelSum += getActualSteel(el) > 0 ? getActualSteel(el) : (el.status === "Casted" ? getPlannedSteel(el) : 0);
                    });
                    return (
                      <tfoot className="bg-muted/30 border-t-2 border-border font-semibold text-foreground">
                        <tr className="text-[11px] uppercase tracking-wider mono">
                          <td colSpan={5} className="px-4 py-3 text-right font-bold">Total ({sortedPoElements.length} Elements):</td>
                          <td className="px-4 py-3 text-right tabular font-bold font-mono">{planVolSum.toFixed(2)}</td>
                          <td className="px-4 py-3 text-right tabular font-bold font-mono text-emerald-600 dark:text-emerald-400">{actVolSum.toFixed(2)}</td>
                          <td className="px-4 py-3 text-right tabular font-bold font-mono">{planSteelSum.toFixed(3)}</td>
                          <td className="px-4 py-3 text-right tabular font-bold font-mono text-emerald-600 dark:text-emerald-400">{actSteelSum.toFixed(3)}</td>
                          <td colSpan={6} className="px-4 py-3"></td>
                        </tr>
                      </tfoot>
                    );
                  })()}
                  {viewMode === "costing" && sortedPoElements.length > 0 && (() => {
                    let steelMat = 0, concMat = 0, labour = 0, nsCost = 0, actual = 0;
                    sortedPoElements.forEach((el: any) => {
                      const c = elementCostings[el.id] || {} as any;
                      steelMat += c.actSteelMat || 0;
                      concMat += c.actConcMat || 0;
                      labour += c.actTotalLab || 0;
                      nsCost += c.nsCost || 0;
                      actual += c.actualTotal || 0;
                    });
                    return (
                      <tfoot className="bg-muted/30 border-t-2 border-border font-semibold text-foreground">
                        <tr className="text-[11px] uppercase tracking-wider mono">
                          <td colSpan={2} className="px-4 py-3 text-right font-bold">Grand Total:</td>
                          <td className="px-4 py-3 text-right tabular font-bold">
                            ₹{Math.round(steelMat).toLocaleString('en-IN')}
                          </td>
                          <td className="px-4 py-3 text-right tabular font-bold">
                            ₹{Math.round(concMat).toLocaleString('en-IN')}
                          </td>
                          <td className="px-4 py-3 text-right tabular font-bold text-foreground">
                            ₹{Math.round(steelMat + concMat).toLocaleString('en-IN')}
                          </td>
                          <td className="px-4 py-3 text-right tabular font-bold">
                            ₹{Math.round(labour).toLocaleString('en-IN')}
                          </td>
                          <td className="px-4 py-3 text-right tabular font-bold">
                            {nsCost > 0 ? `₹${Math.round(nsCost).toLocaleString('en-IN')}` : "—"}
                          </td>
                          <td className="px-4 py-3 text-right tabular font-bold text-primary">
                            ₹{Math.round(actual).toLocaleString('en-IN')}
                          </td>
                          <td className="px-4 py-3 text-right tabular font-bold">
                            ₹{Math.round(liveSummary.estAll).toLocaleString('en-IN')}
                          </td>
                          <td className={cn("px-4 py-3 text-right tabular font-bold", liveSummary.doneCount === 0 ? "text-muted-foreground" : liveSummary.profit >= 0 ? "text-emerald-600" : "text-red-600")}>
                            {liveSummary.doneCount === 0 ? "—" : `${liveSummary.profit < 0 ? "−" : ""}₹${Math.round(Math.abs(liveSummary.profit)).toLocaleString('en-IN')}`}
                          </td>
                        </tr>
                      </tfoot>
                    );
                  })()}
                  {viewMode === "labour" && sortedPoElements.length > 0 && (() => {
                    return (
                      <tfoot className="bg-muted/30 border-t-2 border-border font-semibold text-foreground">
                        <tr className="text-[11px] uppercase tracking-wider mono">
                          <td colSpan={4} className="px-4 py-3 text-right">Grand Total:</td>
                          <td className="px-4 py-3 text-right tabular font-bold">₹{Math.round(labourTotals.mouldTotal).toLocaleString('en-IN')}</td>
                          <td className="px-4 py-3 text-right tabular font-bold">₹{Math.round(labourTotals.steelTotal).toLocaleString('en-IN')}</td>
                          <td className="px-4 py-3 text-right tabular font-bold">₹{Math.round(labourTotals.concTotal).toLocaleString('en-IN')}</td>
                          <td className="px-4 py-3 text-right tabular font-bold">{labourTotals.nsTotal > 0 ? `₹${Math.round(labourTotals.nsTotal).toLocaleString('en-IN')}` : "—"}</td>
                          <td className="px-4 py-3 text-right tabular font-bold text-primary">₹{Math.round(labourTotals.grandTotal).toLocaleString('en-IN')}</td>
                        </tr>
                      </tfoot>
                    );
                  })()}
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Dialog for adding Non-Standard Cost in Labour tab */}
      <Dialog open={isNsDialogOpen} onOpenChange={setIsNsDialogOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Add Non-Standard Cost</DialogTitle>
            <DialogDescription>
              Add a manual non-standard cost for an element.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <label className="text-xs font-semibold">Select Subcontractor</label>
              <Select
                value={nsDialogSubcontractor?.id || ""}
                onValueChange={(subId) => {
                  const s = subcontractors.find((x: any) => x.id === subId);
                  if (s) setNsDialogSubcontractor({ id: s.id, name: s.name });
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select Subcontractor" />
                </SelectTrigger>
                <SelectContent className="max-h-[200px]">
                  {subcontractors.map((s: any) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <label className="text-xs font-semibold">Select Element</label>
              <Select value={nsDialogElementId} onValueChange={nsDialogElementId => setNsDialogElementId(nsDialogElementId)}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select Element ID" />
                </SelectTrigger>
                <SelectContent className="max-h-[200px]">
                  {poElements.map((el: any) => (
                    <SelectItem key={el.id} value={el.id}>
                      {el.mark} ({el.type})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <label className="text-xs font-semibold">Cost Description</label>
              <Input
                type="text"
                placeholder="e.g. Extra lifting loop, Custom chamfer"
                value={nsDialogDescription}
                onChange={(e) => setNsDialogDescription(e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <label className="text-xs font-semibold">Amount (₹)</label>
              <Input
                type="number"
                placeholder="Enter cost amount"
                value={nsDialogAmount}
                onChange={(e) => setNsDialogAmount(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsNsDialogOpen(false)}>Cancel</Button>
            <Button
              onClick={async () => {
                if (!nsDialogElementId || !nsDialogDescription || !nsDialogAmount || !nsDialogSubcontractor) {
                  toast.error("Please fill in all fields.");
                  return;
                }

                const el = poElements.find((e: any) => e.id === nsDialogElementId);
                if (!el) return;

                setIsSaving(true);
                const isMock = initialSubcontractors.some(s => s.id === nsDialogSubcontractor.id);

                const newDpr = {
                  project_code: el.project_code || order?.project_code || "UNKNOWN",
                  element_id: el.mark,
                  activity_type: `Non_Standard_${nsDialogDescription.trim()}`,
                  subcontractor_id: nsDialogSubcontractor.id,
                  quantity: Number(nsDialogAmount),
                  unit: "INR",
                  status: "Approved",
                  work_date: new Date().toISOString().split('T')[0]
                };

                const { error } = await supabase.from("daily_progress_reports" as any).insert(newDpr);
                setIsSaving(false);
                if (error) {
                  console.error(error);
                  toast.error(`Failed to save: ${error.message || "Unknown error"}`);
                } else {
                  toast.success("Non-standard cost added successfully");
                  queryClient.invalidateQueries({ queryKey: ["daily_progress_reports_for_po"] });
                  queryClient.invalidateQueries({ queryKey: ["daily_progress_reports_for_tracker"] });
                  queryClient.invalidateQueries({ queryKey: ["project_elements_for_tracker"] });
                  setIsNsDialogOpen(false);
                }
              }}
              disabled={isSaving}
            >
              {isSaving ? "Saving..." : "Add Cost"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog for Custom Labour Rates (Group-wise) */}
      <Dialog open={isRateSettingsOpen} onOpenChange={setIsRateSettingsOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Settings className="w-5 h-5 text-primary" />
              <span>Production Order Rates Configuration</span>
            </DialogTitle>
            <DialogDescription>
              Assign project-wise standard production rates to elements in this order.
            </DialogDescription>
          </DialogHeader>
          
          <div className="flex-1 overflow-y-auto pr-2 space-y-5 py-3">
            {/* Centrally Controlled Notice */}
            <div className="bg-amber-500/10 border border-amber-500/20 rounded-md p-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
              <Lock className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
              <div>
                <span className="font-semibold">Centrally Managed Rates (Non-Editable Here)</span>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Unit rates for Steel, Mould, and Concrete are configured project-wise on the Production Orders main page via the <strong>Project Rate</strong> button.
                  Inside individual orders, rates are read-only — choose which project's predefined rates to apply to elements.
                </p>
              </div>
            </div>

            {/* Project Rates Present in This Order */}
            {orderProjects.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-primary" />
                    Projects & Configured Rates in This Order ({orderProjects.length})
                  </span>
                  {orderProjects.length > 1 && (
                    <Button 
                      variant="outline" 
                      size="sm" 
                      onClick={() => {
                        setRateConfigs(orderProjects.map((p, idx) => {
                          const defaultMouldType = p.rate.mouldRates?.find(m => m.isDefault) || p.rate.mouldRates?.[0];
                          return {
                            id: `group-${idx + 1}`,
                            projectCode: p.code,
                            mouldRateTypeId: defaultMouldType?.id || "mould-flat",
                            mouldRateTypeName: defaultMouldType?.name || "Flat Surface Wall (Standard)",
                            mouldLab: String(defaultMouldType?.rate ?? p.rate.mouldRate),
                            steelLab: String(p.rate.steelRate),
                            concLab: String(p.rate.concreteRate),
                            selectedElements: (poElements || [])
                              .filter((el: any) => el.project_code === p.code || (!el.project_code && idx === 0))
                              .map((el: any) => el.id)
                          };
                        }));
                        toast.info("Auto-assigned elements to their corresponding project rates.");
                      }}
                      className="h-7 text-[11px] gap-1 text-primary border-primary/30 hover:bg-primary/5"
                    >
                      <Sparkles className="w-3 h-3" /> Auto-Assign by Project
                    </Button>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {orderProjects.map((p) => (
                    <div key={p.code} className="bg-muted/30 border border-border/70 rounded-md p-2.5 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-semibold text-primary">{p.code}</span>
                        <span className="text-[10px] text-muted-foreground bg-background px-1.5 py-0.5 rounded border">
                          {p.elementCount} elements
                        </span>
                      </div>
                      <div className="text-[11px] text-muted-foreground font-medium truncate" title={p.name}>
                        {p.name}
                      </div>
                      <div className="grid grid-cols-3 gap-1 pt-1.5 text-[11px] border-t border-border/50">
                        <div>
                          <span className="text-[10px] text-muted-foreground block">Steel</span>
                          <span className="font-mono font-semibold">₹{p.rate.steelRate}/kg</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-muted-foreground block">Mould ({p.rate.mouldRates?.length || 1} types)</span>
                          <span className="font-mono font-semibold">₹{p.rate.mouldRate}/pc</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-muted-foreground block">Conc.</span>
                          <span className="font-mono font-semibold">₹{p.rate.concreteRate}/m³</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Rate Groups */}
            {rateConfigs.map((config, index) => {
              const currentProject = orderProjects.find(p => p.code === config.projectCode) || 
                (config.projectCode ? { code: config.projectCode, name: config.projectCode, rate: getProjectRate(config.projectCode) } : orderProjects[0]);

              return (
                <div key={config.id} className="bg-card border border-border rounded-md p-4 shadow-sm relative space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="font-semibold text-sm flex items-center gap-2">
                      <span>Rate Group {index + 1}</span>
                      {currentProject && (
                        <span className="text-xs font-mono font-normal text-muted-foreground px-2 py-0.5 rounded bg-muted">
                          {currentProject.code}
                        </span>
                      )}
                    </h4>
                    {rateConfigs.length > 1 && (
                      <Button 
                        variant="ghost" 
                        size="sm" 
                        onClick={() => setRateConfigs(prev => prev.filter(c => c.id !== config.id))} 
                        className="text-destructive hover:text-destructive hover:bg-destructive/10 h-7 w-7 p-0"
                      >
                        <Trash2 className="w-4 h-4 text-red-600 dark:text-red-400" />
                      </Button>
                    )}
                  </div>

                  {/* Choose Project Rate Dropdown */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-foreground flex items-center justify-between">
                        <span>Choose Project</span>
                        <span className="text-[11px] font-normal text-muted-foreground">Select project</span>
                      </label>
                      <Select 
                        value={config.projectCode || (orderProjects[0]?.code || "")} 
                        onValueChange={(selectedCode) => {
                          const found = orderProjects.find(p => p.code === selectedCode) || projects.find((p: any) => p.project_code === selectedCode);
                          const projName = found?.project_name || selectedCode;
                          const r = getProjectRate(selectedCode, projName);
                          const defMould = r.mouldRates?.find(m => m.isDefault) || r.mouldRates?.[0];
                          setRateConfigs(prev => prev.map(c => {
                            if (c.id === config.id) {
                              return {
                                ...c,
                                projectCode: selectedCode,
                                mouldRateTypeId: defMould?.id || "",
                                mouldRateTypeName: defMould?.name || "",
                                mouldLab: String(defMould?.rate ?? r.mouldRate),
                                steelLab: String(r.steelRate),
                                concLab: String(r.concreteRate)
                              };
                            }
                            return c;
                          }));
                        }}
                      >
                        <SelectTrigger className="h-9 text-xs bg-background">
                          <SelectValue placeholder="Select Project..." />
                        </SelectTrigger>
                        <SelectContent>
                          {orderProjects.map((p) => (
                            <SelectItem key={p.code} value={p.code} className="text-xs">
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-semibold text-primary">{p.code}</span>
                                <span>— {p.name}</span>
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Choose Predefined Mould Work Rate Dropdown */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-foreground flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-primary" />
                          Predefined Mould Work Rate
                        </span>
                        <span className="text-[11px] font-normal text-muted-foreground">
                          {currentProject?.rate?.mouldRates?.length || 1} types available
                        </span>
                      </label>
                      <Select
                        value={config.mouldRateTypeId || currentProject?.rate?.mouldRates?.find(m => m.isDefault)?.id || currentProject?.rate?.mouldRates?.[0]?.id || "mould-flat"}
                        onValueChange={(selectedTypeId) => {
                          const selectedMould = currentProject?.rate?.mouldRates?.find(m => m.id === selectedTypeId)
                            || currentProject?.rate?.mouldRates?.find(m => m.name === selectedTypeId);
                          if (selectedMould) {
                            setRateConfigs(prev => prev.map(c => {
                              if (c.id === config.id) {
                                return {
                                  ...c,
                                  mouldRateTypeId: selectedMould.id,
                                  mouldRateTypeName: selectedMould.name,
                                  mouldLab: String(selectedMould.rate)
                                };
                              }
                              return c;
                            }));
                          }
                        }}
                      >
                        <SelectTrigger className="h-9 text-xs bg-background">
                          <SelectValue placeholder="Select Mould Work Type..." />
                        </SelectTrigger>
                        <SelectContent>
                          {currentProject?.rate?.mouldRates?.map((mr) => (
                            <SelectItem key={mr.id} value={mr.id} className="text-xs">
                              <div className="flex items-center justify-between w-full gap-4">
                                <span className="font-medium text-foreground">{mr.name}</span>
                                <span className="font-mono font-semibold text-primary">₹{mr.rate} / pc</span>
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  
                  {/* Non-editable Rate inputs */}
                  <div className="grid grid-cols-3 gap-4 bg-muted/20 p-3 rounded-md border border-border/60">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-muted-foreground">Mould Lab (₹/pc)</label>
                        <span className="text-[10px] text-muted-foreground/80 flex items-center gap-0.5">
                          <Lock className="w-2.5 h-2.5" /> Non-editable
                        </span>
                      </div>
                      <Input 
                        type="text" 
                        readOnly 
                        disabled 
                        value={`₹ ${config.mouldLab} / pc ${config.mouldRateTypeName ? `· ${config.mouldRateTypeName}` : ''}`} 
                        className="h-8 text-xs font-mono font-semibold bg-muted/60 cursor-not-allowed text-foreground" 
                        title={config.mouldRateTypeName ? `Mould Type: ${config.mouldRateTypeName}` : ""}
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-muted-foreground">Steel Lab (₹/kg)</label>
                        <span className="text-[10px] text-muted-foreground/80 flex items-center gap-0.5">
                          <Lock className="w-2.5 h-2.5" /> Non-editable
                        </span>
                      </div>
                      <Input 
                        type="text" 
                        readOnly 
                        disabled 
                        value={`₹ ${config.steelLab} / kg`} 
                        className="h-8 text-xs font-mono font-semibold bg-muted/60 cursor-not-allowed text-foreground" 
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-muted-foreground">Concrete Lab (₹/m³)</label>
                        <span className="text-[10px] text-muted-foreground/80 flex items-center gap-0.5">
                          <Lock className="w-2.5 h-2.5" /> Non-editable
                        </span>
                      </div>
                      <Input 
                        type="text" 
                        readOnly 
                        disabled 
                        value={`₹ ${config.concLab} / m³`} 
                        className="h-8 text-xs font-mono font-semibold bg-muted/60 cursor-not-allowed text-foreground" 
                      />
                    </div>
                  </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <label className="text-xs font-semibold text-muted-foreground">Assign Elements</label>
                      <span className="text-xs text-muted-foreground">({config.selectedElements.length} elements selected)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {config.projectCode && (
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          className="h-6 text-[10px] px-2 text-primary"
                          onClick={() => {
                            const matchingIds = poElements
                              .filter((e: any) => e.project_code === config.projectCode)
                              .map((e: any) => e.id);
                            setRateConfigs(prev => prev.map(c => {
                              if (c.id === config.id) {
                                const combined = Array.from(new Set([...c.selectedElements, ...matchingIds]));
                                return { ...c, selectedElements: combined };
                              }
                              return c;
                            }));
                          }}
                        >
                          + Select All {config.projectCode}
                        </Button>
                      )}
                      <Button 
                        variant="ghost" 
                        size="sm" 
                        className="h-6 text-[10px] px-2 text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          setRateConfigs(prev => prev.map(c => c.id === config.id ? { ...c, selectedElements: [] } : c));
                        }}
                      >
                        Clear
                      </Button>
                    </div>
                  </div>
                  <div className="border border-border rounded-md max-h-48 overflow-y-auto bg-background/50 p-2">
                    {poElements.length === 0 ? (
                      <div className="p-4 text-center text-xs text-muted-foreground">No elements in this Production Order.</div>
                    ) : (
                      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
                        {poElements.map((el: any) => {
                          const isAssignedToOther = rateConfigs.some(c => c.id !== config.id && c.selectedElements.includes(el.id));
                          return (
                            <div key={el.id} className="flex items-center space-x-2">
                              <Checkbox 
                                id={`el-${config.id}-${el.id}`}
                                disabled={isAssignedToOther}
                                checked={config.selectedElements.includes(el.id)}
                                onCheckedChange={(checked) => {
                                  setRateConfigs(prev => prev.map(c => {
                                    if (c.id === config.id) {
                                      return {
                                        ...c,
                                        selectedElements: checked 
                                          ? [...c.selectedElements, el.id]
                                          : c.selectedElements.filter(id => id !== el.id)
                                      };
                                    }
                                    return c;
                                  }));
                                }}
                              />
                              <label 
                                htmlFor={`el-${config.id}-${el.id}`} 
                                className={cn("text-xs cursor-pointer font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70", isAssignedToOther && "opacity-50 line-through")}
                                title={isAssignedToOther ? "Assigned to another group" : ""}
                              >
                                {el.mark} <span className="text-[10px] text-muted-foreground font-normal ml-1">({el.type}{el.project_code ? ` · ${el.project_code}` : ""})</span>
                              </label>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

            <Button 
              variant="outline" 
              size="sm"
              className="w-full border-dashed"
              onClick={() => {
                const nextProj = orderProjects[rateConfigs.length % orderProjects.length] || orderProjects[0];
                const defMould = nextProj?.rate?.mouldRates?.find(m => m.isDefault) || nextProj?.rate?.mouldRates?.[0];
                setRateConfigs(prev => [
                  ...prev, 
                  { 
                    id: `group-${Date.now()}`, 
                    projectCode: nextProj?.code || "",
                    mouldRateTypeId: defMould?.id || "mould-flat",
                    mouldRateTypeName: defMould?.name || "Flat Surface Wall (Standard)",
                    mouldLab: String(defMould?.rate || nextProj?.rate?.mouldRate || 350), 
                    steelLab: String(nextProj?.rate?.steelRate || 5), 
                    concLab: String(nextProj?.rate?.concreteRate || 150), 
                    selectedElements: [] 
                  }
                ]);
              }}
            >
              <Plus className="w-4 h-4 mr-2" /> Add Another Rate Group
            </Button>
          </div>

          <DialogFooter className="mt-4 pt-4 border-t border-border">
            <Button variant="outline" onClick={() => setIsRateSettingsOpen(false)}>Cancel</Button>
            <Button 
              onClick={async () => {
                setIsSaving(true);
                try {
                  const promises: any[] = [];
                  
                  rateConfigs.forEach(config => {
                    config.selectedElements.forEach(elId => {
                      const el = poElements.find((e: any) => e.id === elId);
                      if (!el) return;
                      
                      const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data) : (el.mould_data || {});
                      const newCostingRates = {
                        ...(mouldData.costing_rates || {}),
                        mouldLab: Number(config.mouldLab) || 350,
                        mouldRateTypeId: config.mouldRateTypeId || "",
                        mouldRateTypeName: config.mouldRateTypeName || "",
                        steelLab: Number(config.steelLab) || 5,
                        concLab: Number(config.concLab) || 150,
                        project_rate_code: config.projectCode || el.project_code
                      };
                      
                      promises.push(
                        supabase
                          .from("project_elements" as any)
                          .update({ mould_data: { ...mouldData, costing_rates: newCostingRates } })
                          .eq("id", el.id)
                      );
                    });
                  });
                  
                  if (promises.length === 0) {
                    toast.warning("No elements selected to update.");
                    setIsSaving(false);
                    return;
                  }
                  
                  await Promise.all(promises);
                  toast.success(`Successfully updated rates for ${promises.length} elements!`);
                  queryClient.invalidateQueries({ queryKey: ["po_elements"] });
                  queryClient.invalidateQueries({ queryKey: ["project_elements_for_tracker"] });
                  setIsRateSettingsOpen(false);
                } catch (error: any) {
                  toast.error("Failed to save rates: " + error.message);
                } finally {
                  setIsSaving(false);
                }
              }}
              disabled={isSaving}
              className="bg-primary hover:bg-primary/90"
            >
              {isSaving ? "Saving..." : "Apply & Save Rates"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog for Steel Details Popup */}
      <Dialog open={!!steelDetailsEl} onOpenChange={(open) => !open && setSteelDetailsEl(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Steel Breakdown - {steelDetailsEl?.el?.mark}</DialogTitle>
            <DialogDescription>Detailed reinforcement requirement for this element from Revit Sync & BBS.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-4">
            {steelDetailsEl && (() => {
              const el = steelDetailsEl.el;
              const steelData = typeof el.steel_data === 'string' ? JSON.parse(el.steel_data || '{}') : (el.steel_data || {});
              const cleanMat = sanitizeElementSteelMatValues(steelDetailsEl.matValues, steelData, el);
              
              const mergedMat: Record<string, number> = {};
              STEEL_MATERIAL_REQUIREMENTS.filter((r: any) => r.type === "Reinforcement" || r.type === "Strands").forEach((item: any) => {
                const valMT = getSteelMatValueInMT(item.id, cleanMat[item.id]);
                if (valMT > 0) mergedMat[item.id] = valMT;
              });

              const summaryStr = steelData?.summary || steelData?.steelDetails || el?.steelDetails || "";
              if (summaryStr && Object.keys(mergedMat).length === 0) {
                const parts = String(summaryStr).split(",");
                parts.forEach((p: string) => {
                  const match = p.match(/(\d+)\s*mm\s*[-:\s]*([\d.]+)\s*kg/i);
                  if (match) {
                    const dia = match[1].padStart(2, "0");
                    const kg = parseFloat(match[2]);
                    if (!isNaN(kg) && kg > 0) {
                      mergedMat[`steel_${dia}`] = kg / 1000;
                    }
                  }
                });
              }

              const items = Object.entries(mergedMat).map(([k, valMT]) => {
                const req = STEEL_MATERIAL_REQUIREMENTS.find((r: any) => r.id === k);
                const name = req ? req.name.replace(" (Tonnes)", "").replace(" (kgs)", "") : k;
                return { name, valMT };
              });

              const plannedMT = getPlannedSteel(el);

              return (
                <>
                  {items.map((item, idx) => (
                    <div key={idx} className="flex justify-between items-center border-b border-border/50 pb-2 last:border-0 last:pb-0">
                      <span className="text-sm font-medium">{item.name}</span>
                      <span className="text-sm font-mono font-medium">
                        {Number((item.valMT * 1000).toFixed(2))} kg{" "}
                        <span className="text-muted-foreground text-xs">({item.valMT.toFixed(3)} MT)</span>
                      </span>
                    </div>
                  ))}
                  <div className="pt-2 border-t border-border flex justify-between font-bold text-sm">
                    <span>Total Planned Steel:</span>
                    <span className="text-primary font-mono">
                      {Math.round(plannedMT * 1000)} kg ({plannedMT.toFixed(3)} MT)
                    </span>
                  </div>
                </>
              );
            })()}
          </div>
          <DialogFooter>
            <Button onClick={() => setSteelDetailsEl(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
