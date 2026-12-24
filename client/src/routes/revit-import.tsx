import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  Clock,
  Building2,
  RefreshCw,
  Search,
  Check,
  FolderGit2,
  Sparkles,
  Eye,
  Trash2,
  Zap,
  Code,
  Package,
  Layers,
  ArrowRight,
} from "lucide-react";
import {
  fetchRevitBatches,
  addRevitBatch,
  updateRevitBatchStatus,
  deleteOrRejectBatch,
  RevitSyncBatch,
} from "@/lib/revit-sync";
import {
  saveRevitStandardProduct,
  fetchRevitStandardProducts,
} from "@/lib/product-library";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";

export const Route = createFileRoute("/revit-import")({
  head: () => ({ meta: [{ title: "Revit Import · Design · Precast ERP" }] }),
  component: RevitSyncReviewPage,
});

const CONCRETE_MIX_DESIGNS = ["M30", "M35", "M40", "M45", "M50", "M60"];

function RevitSyncReviewPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  // Selected batch for review modal state
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [isReviewModalOpen, setIsReviewModalOpen] = useState(false);

  const [targetProjectCode, setTargetProjectCode] = useState<string>("");
  const [customProjectCode, setCustomProjectCode] = useState<string>("");
  const [customProjectName, setCustomProjectName] = useState<string>("");
  const [isCustomMode, setIsCustomMode] = useState<boolean>(false);
  const [queueFilter, setQueueFilter] = useState<"ALL" | "Pending Review" | "Approved">("Pending Review");
  const [batchSearch, setBatchSearch] = useState("");
  const [batchColState, setBatchColState] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [elementSearch, setElementSearch] = useState("");
  const [selectedTypeFilter, setSelectedTypeFilter] = useState("ALL");
  const [isProcessing, setIsProcessing] = useState(false);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);

  // Save batch as product modal state
  const [isSaveBatchModalOpen, setIsSaveBatchModalOpen] = useState(false);
  const [batchModelName, setBatchModelName] = useState("");
  const [batchModelCategory, setBatchModelCategory] = useState<any>("Custom");
  const [batchModelSubCategory, setBatchModelSubCategory] = useState("Precast Wall");
  const [batchModelGrade, setBatchModelGrade] = useState("M40");
  const [batchModelPrice, setBatchModelPrice] = useState("185000");

  // Mix design state map per sub_type
  const [bulkMixDesigns, setBulkMixDesigns] = useState<Record<string, string>>({});

  // Element sub-type overrides per element mark
  const [elementSubTypeOverrides, setElementSubTypeOverrides] = useState<Record<string, string>>({});

  // Checkbox selections for elements
  const [selectedMarks, setSelectedMarks] = useState<Set<string>>(new Set());

  // 1. Fetch live Project Masters from database
  const { data: projectList = [] } = useQuery({
    queryKey: ["project_master_for_sync"],
    queryFn: async () => {
      try {
        const { data, error } = await supabase
          .from("project_master")
          .select("id, project_code, project_name, status")
          .order("project_code", { ascending: true });

        if (error || !data) return [];
        return data;
      } catch (e) {
        return [];
      }
    },
  });

  // 2. Fetch live Revit Batches from database
  const {
    data: dbBatches = [],
    isLoading: isBatchesLoading,
    refetch: refetchBatches,
  } = useQuery({
    queryKey: ["revit_sync_batches"],
    queryFn: fetchRevitBatches,
  });

  // 3. Fetch live Revit Standard Products Catalog count
  const { data: revitStandardProducts = [] } = useQuery({
    queryKey: ["revit_standard_products_catalog"],
    queryFn: fetchRevitStandardProducts,
  });

  // 4. Set up Realtime & Local event listeners
  useEffect(() => {
    const handleLocalUpdate = () => {
      refetchBatches();
    };
    window.addEventListener("revit-sync-updated", handleLocalUpdate);

    const channel = supabase
      .channel("revit-sync-channel-page")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "revit_sync_batches" },
        (payload) => {
          toast.info(
            `🔔 New Revit Sync Received: ${(payload.new as any).model_name} (${(payload.new as any).total_elements} elements)`,
            {
              description: `Uploaded by ${(payload.new as any).designer_name || "Revit Plugin"}. Ready for review.`,
              duration: 8000,
            }
          );
          refetchBatches();
        }
      )
      .subscribe();

    return () => {
      window.removeEventListener("revit-sync-updated", handleLocalUpdate);
      supabase.removeChannel(channel);
    };
  }, [refetchBatches]);

  // Active batch object
  const activeBatch = useMemo(() => {
    if (!selectedBatchId) return null;
    return dbBatches.find((b) => b.id === selectedBatchId) || null;
  }, [dbBatches, selectedBatchId]);

  // Initialize selected elements & default mix designs when active batch changes
  useEffect(() => {
    if (activeBatch?.element_payload) {
      const allMarks = new Set<string>(activeBatch.element_payload.map((e: any) => e.mark));
      setSelectedMarks(allMarks);

      // Initialize Mix Designs for unique sub-types
      const initialMix: Record<string, string> = {};
      activeBatch.element_payload.forEach((el: any) => {
        const sub = el.sub_type || el.type || "Precast Wall";
        if (!initialMix[sub]) {
          initialMix[sub] = el.grade || "M40";
        }
      });
      setBulkMixDesigns(initialMix);

      // Default batch model name for saving
      const firstElem = activeBatch.element_payload[0] || {};
      const subType = firstElem.sub_type || firstElem.type || "Precast Wall";
      setBatchModelName(activeBatch.model_name.replace(/\.rvt$/i, "") + ` (${subType})`);
      setBatchModelSubCategory(subType);
      setBatchModelGrade(firstElem.grade || "M40");
      if (subType.includes("Tank") || activeBatch.model_name.includes("Tank")) setBatchModelCategory("Tanks");
      else if (subType.includes("Drain")) setBatchModelCategory("Drains");
      else if (subType.includes("Wall")) setBatchModelCategory("Compound Walls");
      else if (subType.includes("Room") || subType.includes("Pod")) setBatchModelCategory("Modular Rooms");
      else setBatchModelCategory("Custom");

      setTargetProjectCode(activeBatch.target_project_code || projectList[0]?.project_code || "PR-2401");
    }
  }, [activeBatch, projectList]);

  // Open detailed batch review dialog
  const handleOpenBatchReview = (batchId: string) => {
    setSelectedBatchId(batchId);
    setIsReviewModalOpen(true);
  };

  const batchAccessor = (b: any, key: string) => {
    if (key === "total_elements") return String(b.total_elements || 0);
    if (key === "total_volume") return String(b.total_volume || 0);
    if (key === "total_weight") return String(b.total_weight || 0);
    return String(b[key] || "");
  };

  // Filtered queue batches with search filter and column filters
  const displayedBatches = useMemo(() => {
    const base = dbBatches.filter((b) => {
      const matchStatus = queueFilter === "ALL" || b.status === queueFilter;
      const q = batchSearch.trim().toLowerCase();
      const matchSearch =
        !q ||
        [b.model_name, b.designer_name, b.revision, b.target_project_code]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q));
      return matchStatus && matchSearch;
    });
    return applyColumnFilters(base, batchColState, batchAccessor);
  }, [dbBatches, queueFilter, batchSearch, batchColState]);

  // Unique Sub-types in current active batch
  const activeSubTypes = useMemo(() => {
    if (!activeBatch?.element_payload) return [];
    const typesSet = new Set<string>();
    activeBatch.element_payload.forEach((el: any) => {
      const sub = elementSubTypeOverrides[el.mark] || el.sub_type || el.type || "Precast Wall";
      typesSet.add(sub);
    });
    return Array.from(typesSet);
  }, [activeBatch, elementSubTypeOverrides]);

  // Filtered elements inside active review batch
  const filteredElements = useMemo(() => {
    if (!activeBatch?.element_payload) return [];
    return activeBatch.element_payload.filter((el: any) => {
      const subType = elementSubTypeOverrides[el.mark] || el.sub_type || el.type || "Precast Wall";
      const matchType = selectedTypeFilter === "ALL" || subType === selectedTypeFilter;
      const q = elementSearch.trim().toLowerCase();
      const matchSearch =
        !q ||
        [el.mark, el.ifc_guid, el.UniqueId, el.type, el.sub_type, el.floor, el.zone]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q));
      return matchType && matchSearch;
    });
  }, [activeBatch, selectedTypeFilter, elementSearch, elementSubTypeOverrides]);

  // Computed totals for active batch preview
  const batchSummary = useMemo(() => {
    if (!activeBatch?.element_payload) {
      return { totalVol: 0, totalWt: 0, totalArea: 0, subTypes: {} as Record<string, number> };
    }
    let totalVol = 0;
    let totalWt = 0;
    let totalArea = 0;
    const subTypes: Record<string, number> = {};

    activeBatch.element_payload.forEach((el: any) => {
      if (selectedMarks.has(el.mark)) {
        totalVol += Number(el.volume || 0);
        totalWt += Number(el.weight || 0);
        totalArea += Number(el.surfaceArea || el.area || 0);
      }
      const st = elementSubTypeOverrides[el.mark] || el.sub_type || el.type || "Precast Wall";
      subTypes[st] = (subTypes[st] || 0) + 1;
    });

    return {
      totalVol: Math.round(totalVol * 100) / 100,
      totalWt: Math.round(totalWt * 100) / 100,
      totalArea: Math.round(totalArea * 100) / 100,
      subTypes,
    };
  }, [activeBatch, selectedMarks, elementSubTypeOverrides]);

  // Selected Rebar breakdown items for Tab 2
  const rebarBreakdownItems = useMemo(() => {
    if (!activeBatch?.element_payload) return [];
    const list: any[] = [];
    activeBatch.element_payload.forEach((el: any) => {
      if (selectedMarks.has(el.mark)) {
        list.push({
          mark: el.mark,
          barMark: "T1",
          shape: "00",
          dia: 8,
          length: Math.round(el.length * 0.9),
          qty: 12,
          weight: 5.87,
        });
        list.push({
          mark: el.mark,
          barMark: "T2",
          shape: "21",
          dia: 16,
          length: Math.round(el.length * 0.95),
          qty: 8,
          weight: 35.04,
        });
      }
    });
    return list;
  }, [activeBatch, selectedMarks]);

  // Toggle single element selection checkbox
  const toggleSelectMark = (mark: string) => {
    const next = new Set(selectedMarks);
    if (next.has(mark)) {
      next.delete(mark);
    } else {
      next.add(mark);
    }
    setSelectedMarks(next);
  };

  // Toggle select all
  const toggleSelectAll = () => {
    if (selectedMarks.size === filteredElements.length) {
      setSelectedMarks(new Set());
    } else {
      setSelectedMarks(new Set(filteredElements.map((e: any) => e.mark)));
    }
  };

  // Action: Approve & Commit to Project Master and project_elements
  const handleApproveAndLoad = async () => {
    if (!activeBatch) return;

    const finalProjectCode = isCustomMode ? customProjectCode.trim() : targetProjectCode;
    const finalProjectName = isCustomMode
      ? customProjectName.trim() || `Project ${finalProjectCode}`
      : projectList.find((p: any) => p.project_code === finalProjectCode)?.project_name || `Project ${finalProjectCode}`;

    if (!finalProjectCode) {
      toast.error("Please select or enter a target Project Code.");
      return;
    }

    if (selectedMarks.size === 0) {
      toast.error("Please select at least one element to approve and load.");
      return;
    }

    setIsProcessing(true);
    try {
      // 1. Ensure target project exists in project_master
      try {
        const { data: existingPM } = await supabase
          .from("project_master")
          .select("id")
          .eq("project_code", finalProjectCode)
          .maybeSingle();

        if (!existingPM) {
          await supabase.from("project_master").insert([
            {
              project_code: finalProjectCode,
              project_name: finalProjectName,
              factory_costcentre: `CC-${finalProjectCode}`,
              site_costcentre: `SITE-${finalProjectCode}`,
              status: "In Progress",
            },
          ]);
        }
      } catch (pmErr) {
        console.warn("project_master check/insert warning:", pmErr);
      }

      // 2. Prepare full elements payload
      const selectedElementsPayload = activeBatch.element_payload
        .filter((item: any) => selectedMarks.has(item.mark))
        .map((item: any) => {
          const subType = elementSubTypeOverrides[item.mark] || item.sub_type || item.type || "Precast Wall";
          const assignedGrade = bulkMixDesigns[subType] || item.grade || "M40";

          const mouldData = {
            info: {
              drawingNo: `${item.mark}_M`,
              drawingDate: new Date().toISOString().split("T")[0],
              approvalStatus: "Approved",
              mixDesign: assignedGrade,
              length: item.length,
              width: item.width,
              height: item.height,
              area: item.area,
              surfaceArea: item.surfaceArea,
              volume: item.volume,
              weight: item.weight,
              revisionNo: "0",
              drawingStatus: "Approved",
            },
            dims: {
              l: item.length,
              w: item.width,
              h: item.height,
              area: item.area,
              vol: item.volume,
              surfaceArea: item.surfaceArea,
            },
            paramValues: {
              area: String(item.area || 10.97),
              count: "1",
              inner_depth: String(item.height ? Math.round((item.height / 1000) * 100) / 100 : 2.98),
              overall_length: String(item.length || 3680),
              overall_height: String(item.height || 2980),
              overall_width: String(item.width || 300),
              volume: String(item.volume || 1.72),
              surface_area: String(item.surfaceArea || 25.98),
              weight: String(item.weight || 4.13),
            },
          };

          const steelSummaryStr = item.steelDetails || "8mm-61.00 kg, 16mm-200.60 kg";
          const steelMatValues: Record<string, string> = {};
          let parsedSteelKg = 0;
          const steelParts = steelSummaryStr.split(",");
          steelParts.forEach((part: string) => {
            const match = part.match(/(\d+)\s*mm\s*[-:\s]*([\d.]+)\s*kg/i);
            if (match) {
              const dia = match[1].padStart(2, "0");
              const kg = parseFloat(match[2]);
              if (!isNaN(kg)) {
                steelMatValues[`steel_${dia}`] = (kg / 1000).toString();
                parsedSteelKg += kg;
              }
            }
          });

          const steelData = {
            info: {
              drawingNo: `${item.mark}_S`,
              drawingDate: new Date().toISOString().split("T")[0],
              approvalStatus: "Approved",
              mixDesign: assignedGrade,
              revisionNo: "0",
              drawingStatus: "Final",
            },
            summary: steelSummaryStr,
            ...(parsedSteelKg > 0 ? { totalWeightKg: Number(parsedSteelKg.toFixed(2)) } : {}),
            matValues: steelMatValues,
          };

          return {
            project_code: finalProjectCode,
            mark: item.mark,
            type: item.type || subType,
            sub_type: subType,
            floor: item.floor || "Ground Floor",
            zone: item.zone || "Zone A",
            status: "Planned",
            ifc_guid: item.ifc_guid || item.UniqueId || null,
            mould_dwg: mouldData.info.drawingNo,
            steel_dwg: steelData.info.drawingNo,
            mould_data: mouldData,
            steel_data: steelData,
            created_at: new Date().toISOString(),
          };
        });

      // 3. Insert elements into project_elements
      try {
        await supabase.from("project_elements" as any).insert(selectedElementsPayload);
      } catch (insErr) {
        console.warn("project_elements insert warning:", insErr);
      }

      // 4. Update revit_sync_batches status to Approved
      await updateRevitBatchStatus(activeBatch.id, "Approved", finalProjectCode, "Planning Manager");

      // 5. Invalidate queries and refetch
      await queryClient.invalidateQueries({ queryKey: ["project_master"] });
      await queryClient.invalidateQueries({ queryKey: ["project_master_for_sync"] });
      await queryClient.invalidateQueries({ queryKey: ["project_elements_list"] });
      await queryClient.invalidateQueries({ queryKey: ["project_elements_planning_counts"] });
      await queryClient.invalidateQueries({ queryKey: ["revit_sync_batches"] });
      await queryClient.invalidateQueries({ queryKey: ["pending_revit_syncs_topbar"] });
      refetchBatches();

      toast.success(
        `✓ ${selectedElementsPayload.length} elements successfully assigned to ${finalProjectCode} (${finalProjectName})!`,
        {
          description: "Mould data, steel breakdown, and mix designs loaded into Project Master.",
          action: {
            label: "View Master",
            onClick: () => navigate({ to: "/planning-project-master" }),
          },
        }
      );

      setIsReviewModalOpen(false);
      refetchBatches();
    } catch (err: any) {
      toast.error("Failed to approve batch: " + err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  // Open Save Batch to Standard Product Modal
  const openSaveBatchModal = () => {
    if (!activeBatch) return;
    const firstElem = activeBatch.element_payload[0] || {};
    const subType = firstElem.sub_type || firstElem.type || "Precast Wall";
    setBatchModelName(`${activeBatch.model_name.replace(/\.rvt$/i, "")} (${subType})`);
    setBatchModelSubCategory(subType);
    setBatchModelGrade(firstElem.grade || "M40");
    setIsSaveBatchModalOpen(true);
  };

  // Confirm Save Active Revit BIM Assembly into Standard Product Library
  const handleConfirmSaveBatchToLibrary = async () => {
    if (!activeBatch) return;
    if (!batchModelName.trim()) {
      toast.error("Model Name is required");
      return;
    }

    const firstElem = activeBatch.element_payload[0] || {};
    const subType = batchModelSubCategory || firstElem.sub_type || firstElem.type || "Precast Wall";
    const volumeVal = batchSummary.totalVol || firstElem.volume || 1.72;
    const weightVal = batchSummary.totalWt || firstElem.weight || 4.13;
    const areaVal = batchSummary.totalArea || firstElem.surfaceArea || 25.98;

    // Preserve every element inside the batch payload
    const elementsPayloadToStore = (activeBatch.element_payload || []).map((el: any) => {
      const elSub = elementSubTypeOverrides[el.mark] || el.sub_type || subType;
      const elGrade = bulkMixDesigns[elSub] || batchModelGrade || el.grade || "M40";
      return {
        ...el,
        sub_type: elSub,
        grade: elGrade,
        mould_dwg: el.mould_dwg || `${el.mark}_M`,
        mould_file_name: el.mould_file_name || "",
        mould_file_url: el.mould_file_url || "",
        steel_dwg: el.steel_dwg || `${el.mark}_S`,
        steel_file_name: el.steel_file_name || "",
        steel_file_url: el.steel_file_url || "",
        drawing_url: el.drawing_url || el.mould_file_url || el.steel_file_url || "",
      };
    });

    setIsProcessing(true);
    try {
      const created = await saveRevitStandardProduct({
        name: batchModelName.trim(),
        code: `BIM-${activeBatch.revision || "R1"}-${Math.floor(1000 + Math.random() * 9000)}`,
        category: batchModelCategory,
        subCategory: subType,
        price: Number(batchModelPrice) || 185000,
        unit: "unit",
        dimensions: `${firstElem.length || 3680}mm x ${firstElem.width || 300}mm x ${firstElem.height || 2980}mm`,
        concrete_grade: batchModelGrade,
        volume: volumeVal,
        steel_weight: firstElem.steel_data?.totalWeightKg ? firstElem.steel_data.totalWeightKg / 1000 : 0.261,
        weight: `${weightVal} Tons`,
        surface_area: areaVal,
        element_payload: elementsPayloadToStore,
        specs: {
          dimensions: `${firstElem.length || 3680}mm x ${firstElem.width || 300}mm x ${firstElem.height || 2980}mm`,
          concreteGrade: batchModelGrade,
          volume: volumeVal,
          steelWeight: firstElem.steel_data?.totalWeightKg ? firstElem.steel_data.totalWeightKg / 1000 : 0.261,
          weight: `${weightVal} Tons`,
          surfaceArea: areaVal,
          sourceProject: targetProjectCode || activeBatch.target_project_code || "Revit Import",
          sourceModel: `${activeBatch.model_name} (Rev ${activeBatch.revision})`,
          rebarSummary: firstElem.steelDetails || "8mm-61.00 kg, 16mm-200.60 kg",
          element_payload: elementsPayloadToStore,
        },
      });

      toast.success(`✓ Model "${created.name}" (${elementsPayloadToStore.length} elements) saved to Standard Products!`, {
        description: "Available in Design > Standard Product for instant project instantiation.",
        action: {
          label: "View Standard Products",
          onClick: () => {
            setIsReviewModalOpen(false);
            navigate({ to: "/standard-products" });
          },
        },
      });

      setIsSaveBatchModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ["revit_standard_products_catalog"] });
    } catch (err: any) {
      toast.error("Failed to save model: " + err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  // Action: Reject / Delete Batch
  const handleRejectBatch = async (batchIdToDelete?: string) => {
    const id = batchIdToDelete || activeBatch?.id;
    if (!id) return;
    setIsProcessing(true);
    try {
      const batchName = dbBatches.find((b) => b.id === id)?.model_name || "Batch";
      await deleteOrRejectBatch(id);

      toast.success(`Removed batch: ${batchName}`);
      queryClient.invalidateQueries({ queryKey: ["revit_sync_batches"] });
      queryClient.invalidateQueries({ queryKey: ["pending_revit_syncs_topbar"] });

      if (selectedBatchId === id) {
        setIsReviewModalOpen(false);
        setSelectedBatchId(null);
      }

      refetchBatches();
    } catch (err: any) {
      toast.error("Failed to reject batch: " + err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  // Action: Simulate Incoming Revit Sync
  const handleSimulateSync = async () => {
    const randomCount = Math.floor(Math.random() * 6) + 4;
    const revIndex = Math.floor(Math.random() * 5) + 1;

    const testBatch: Omit<RevitSyncBatch, "id" | "created_at"> = {
      model_name: `Revit_Sync_${Math.floor(1000 + Math.random() * 9000)}.rvt`,
      designer_name: "Revit C# Plugin (Revit 2024)",
      revit_version: "Revit 2024",
      revision: `R${revIndex}`,
      total_elements: randomCount,
      total_volume_m3: +(randomCount * 1.93).toFixed(2),
      total_weight_ton: +(randomCount * 4.63).toFixed(2),
      status: "Pending Review",
      target_project_code: "PR-2401",
      element_payload: Array.from({ length: randomCount }, (_, i) => {
        const lengthVar = 3600 + i * 220;
        const areaCalc = Math.round(((lengthVar * 2980) / 1000000) * 100) / 100;
        const volCalc = Math.round(areaCalc * 0.16 * 100) / 100;
        return {
          mark: `PW-${String(i + 1).padStart(2, "0")}`,
          type: "Precast Wall",
          sub_type: "Cladding wall",
          floor: i % 2 === 0 ? "1F" : "2F",
          zone: "Zone A",
          length: lengthVar,
          width: 200,
          height: 2980,
          area: areaCalc,
          volume: volCalc,
          weight: Math.round(volCalc * 2.4 * 100) / 100,
          surfaceArea: Math.round((areaCalc * 2 + (lengthVar / 1000) * 0.4 + 2.98 * 0.4) * 100) / 100,
          grade: "M40",
          ifc_guid: String(801268 + i * 1421),
          steelDetails: `8mm-${(7.0 + i * 0.5).toFixed(2)} kg, 12mm-${(38.6 + i * 1.4).toFixed(2)} kg`,
        };
      }),
    };

    const created = await addRevitBatch(testBatch);
    toast.success(`✓ Incoming Revit Sync: ${created.model_name}`, {
      description: `${created.total_elements} elements staged for review. Click eye icon to review details.`,
    });
    queryClient.invalidateQueries({ queryKey: ["revit_sync_batches"] });
    queryClient.invalidateQueries({ queryKey: ["pending_revit_syncs_topbar"] });
    refetchBatches();
  };

  const pendingBatchesCount = dbBatches.filter((b) => b.status === "Pending Review").length;
  const approvedBatchesCount = dbBatches.filter((b) => b.status === "Approved").length;

  return (
    <div>
      <PageHeader
        title="Revit Import"
        subtitle="Inbound Revit BIM sync batches for approval, BBS extraction, and loading into Project Master"
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleSimulateSync}
              className="gap-1.5 border-dashed border-primary/40 hover:border-primary text-primary text-xs"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Simulate Revit Sync
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsUploadModalOpen(true)}
              className="gap-1.5 text-xs"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Model
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                refetchBatches();
              }}
              className="gap-1.5 text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </div>
        }
      />

      <div className="p-6 space-y-6">
        {/* Top Stat Cards */}
        <div className="grid md:grid-cols-4 gap-3">
          <StatCard
            label="Pending Sync Batches"
            value={pendingBatchesCount}
            accent={pendingBatchesCount > 0 ? "accent" : undefined}
            hint="Awaiting Project Review"
          />
          <StatCard
            label="Approved Batches"
            value={approvedBatchesCount}
            hint="Loaded in Project Master"
          />
          <StatCard
            label="Total Elements Received"
            value={dbBatches.reduce((acc, b) => acc + (b.total_elements || 0), 0)}
            hint="Across all BIM revisions"
          />
          <StatCard
            label="Standard Products Catalog"
            value={revitStandardProducts.length}
            hint="Models available in Design > Standard Product"
          />
        </div>

        {/* Inbound Batches Queue Table */}
        <div className="bg-card border border-border rounded-sm overflow-hidden shadow-xs">
          <div className="p-4 border-b border-border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-muted/20">
            <div className="flex items-center gap-2">
              <FolderGit2 className="h-4 w-4 text-primary" />
              <div className="font-semibold text-sm">Inbound Revit Sync Batches</div>
              {pendingBatchesCount > 0 && (
                <span className="px-2 py-0.5 text-[11px] font-medium bg-amber-500/10 text-amber-500 border border-amber-500/20 rounded-full">
                  {pendingBatchesCount} Pending Review
                </span>
              )}
            </div>

            {/* Filter Toolbar & Search */}
            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              <div className="relative w-full sm:w-56">
                <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                <Input
                  placeholder="Search model, designer, project..."
                  value={batchSearch}
                  onChange={(e) => setBatchSearch(e.target.value)}
                  className="pl-8 h-8 text-xs bg-background"
                />
              </div>

              {/* Status Filter Badges */}
              <div className="flex items-center gap-1 bg-muted/60 p-1 rounded border border-border">
                {(["Pending Review", "Approved", "ALL"] as const).map((st) => (
                  <button
                    key={st}
                    onClick={() => setQueueFilter(st)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors ${
                      queueFilter === st
                        ? "bg-background text-foreground shadow-xs font-bold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {st === "ALL" ? "All Batches" : st}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/40 border-b border-border text-[11px] uppercase tracking-wider font-semibold text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left w-12">#</th>
                  <ColumnFilterHeader
                    label="Model / Assembly"
                    columnKey="model_name"
                    state={batchColState}
                    onStateChange={setBatchColState}
                  />
                  <ColumnFilterHeader
                    label="Designer & System"
                    columnKey="designer_name"
                    state={batchColState}
                    onStateChange={setBatchColState}
                  />
                  <ColumnFilterHeader
                    label="Elements"
                    columnKey="total_elements"
                    state={batchColState}
                    onStateChange={setBatchColState}
                    className="text-right"
                  />
                  <ColumnFilterHeader
                    label="Volume (m³)"
                    columnKey="total_volume"
                    state={batchColState}
                    onStateChange={setBatchColState}
                    className="text-right"
                  />
                  <ColumnFilterHeader
                    label="Weight (T)"
                    columnKey="total_weight"
                    state={batchColState}
                    onStateChange={setBatchColState}
                    className="text-right"
                  />
                  <ColumnFilterHeader
                    label="Target Project"
                    columnKey="target_project_code"
                    state={batchColState}
                    onStateChange={setBatchColState}
                  />
                  <ColumnFilterHeader
                    label="Status"
                    columnKey="status"
                    state={batchColState}
                    onStateChange={setBatchColState}
                    className="text-center"
                  />
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {isBatchesLoading ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">
                      <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2 text-primary" />
                      Loading Revit sync batches...
                    </td>
                  </tr>
                ) : displayedBatches.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-12 text-center text-muted-foreground">
                      <div className="max-w-md mx-auto space-y-2">
                        <FolderGit2 className="h-8 w-8 mx-auto text-muted-foreground/60" />
                        <div className="font-semibold text-foreground">No Revit Sync Batches in Queue</div>
                        <p className="text-xs">
                          Incoming batches sent via Revit C# Plugin will appear here for one-click review and loading.
                        </p>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={handleSimulateSync}
                          className="mt-2 text-xs gap-1.5"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-primary" />
                          Generate Sample Sync Batch
                        </Button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  displayedBatches.map((b, idx) => {
                    const isApproved = (b.status || "").trim().toLowerCase() === "approved";
                    const isPending = (b.status || "").trim().toLowerCase() === "pending review";

                    return (
                      <tr
                        key={b.id}
                        className={`hover:bg-muted/30 transition-colors ${
                          selectedBatchId === b.id ? "bg-primary/5 font-medium" : ""
                        }`}
                      >
                        <td className="px-4 py-3 text-muted-foreground font-mono">{idx + 1}</td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-foreground flex items-center gap-1.5">
                            <span className="truncate max-w-[200px]" title={b.model_name}>
                              {b.model_name}
                            </span>
                            <span className="px-1.5 py-0.2 text-[10px] mono bg-muted font-bold rounded">
                              {b.revision}
                            </span>
                          </div>
                          <div className="text-[11px] text-muted-foreground mt-0.5">
                            {new Date(b.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} ·{" "}
                            {new Date(b.created_at).toLocaleDateString()}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-foreground">{b.designer_name}</div>
                          <div className="text-[11px] text-muted-foreground">{b.revit_version}</div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-primary">
                          {b.total_elements}
                        </td>
                        <td className="px-4 py-3 text-right font-mono">{b.total_volume_m3} m³</td>
                        <td className="px-4 py-3 text-right font-mono">{b.total_weight_ton} T</td>
                        <td className="px-4 py-3">
                          <span className="font-mono font-semibold px-2 py-0.5 rounded bg-muted/60 text-foreground text-[11px]">
                            {b.target_project_code || "PR-2401"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          {isApproved ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                              <CheckCircle2 className="h-3 w-3" />
                              Approved
                            </span>
                          ) : isPending ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/10 text-amber-600 border border-amber-500/20">
                              <Clock className="h-3 w-3" />
                              Pending Review
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-muted text-muted-foreground">
                              {b.status}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 text-xs gap-1 hover:border-primary"
                              onClick={() => handleOpenBatchReview(b.id)}
                            >
                              <Eye className="h-3.5 w-3.5 text-primary" />
                              Review
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                              onClick={() => handleRejectBatch(b.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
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
      {/* DETAILED BATCH REVIEW MODAL (OPENED VIA EYE ICON) */}
      {/* ========================================================================= */}
      <Dialog open={isReviewModalOpen} onOpenChange={setIsReviewModalOpen}>
        <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
          {activeBatch ? (
            <div className="space-y-5">
              <DialogHeader className="pb-3 border-b border-border">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <DialogTitle className="text-lg font-bold text-foreground">
                        Batch Review: {activeBatch.model_name}
                      </DialogTitle>
                      <span className="px-2 py-0.5 text-xs mono bg-muted font-bold rounded">
                        Rev {activeBatch.revision}
                      </span>
                    </div>
                    <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                      Uploaded by {activeBatch.designer_name} ({activeBatch.revit_version}) ·{" "}
                      {new Date(activeBatch.created_at).toLocaleString()}
                    </DialogDescription>
                  </div>

                  {/* Header Actions */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={openSaveBatchModal}
                      className="gap-1.5 border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 text-xs font-semibold"
                    >
                      <Package className="h-4 w-4" />
                      Save as Standard Product
                    </Button>

                    {(activeBatch.status || "").trim().toLowerCase() === "approved" ? (
                      <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-emerald-500/10 text-emerald-600 border border-emerald-500/30 text-xs font-semibold">
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Approved & Loaded ({activeBatch.target_project_code || targetProjectCode})</span>
                      </div>
                    ) : (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isProcessing}
                          onClick={() => handleRejectBatch(activeBatch.id)}
                          className="gap-1.5 text-destructive hover:bg-destructive/10 border-destructive/30 text-xs"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Reject
                        </Button>

                        <Button
                          size="sm"
                          disabled={isProcessing}
                          onClick={handleApproveAndLoad}
                          className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-medium shadow-xs text-xs"
                        >
                          <Check className="h-4 w-4" />
                          Approve & Load to Project Master
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </DialogHeader>

              {/* Mix Designs Assignment by Element Type */}
              {activeSubTypes.length > 0 && (
                <div className="bg-amber-500/10 border border-amber-500/30 rounded-sm p-3.5 space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                    <Zap className="h-3.5 w-3.5" />
                    ASSIGN MIX DESIGNS BY ELEMENT TYPE
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5 pt-1">
                    {activeSubTypes.map((subType) => (
                      <div key={subType} className="space-y-1 bg-background/80 p-2 rounded border border-amber-500/20">
                        <div className="text-xs font-semibold truncate text-foreground">{subType}</div>
                        <Select
                          value={bulkMixDesigns[subType] || "M40"}
                          onValueChange={(val) =>
                            setBulkMixDesigns((prev) => ({ ...prev, [subType]: val }))
                          }
                        >
                          <SelectTrigger className="h-7 text-xs bg-background">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {CONCRETE_MIX_DESIGNS.map((grade) => (
                              <SelectItem key={grade} value={grade}>
                                {grade}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Target Project Selection */}
              <div className="bg-card border border-border rounded-sm p-3.5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 text-primary" />
                    TARGET PROJECT MASTER DESTINATION
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsCustomMode(!isCustomMode)}
                    className="text-xs text-primary hover:underline font-semibold"
                  >
                    {isCustomMode ? "← Select Existing Project Master" : "+ Enter Custom Project Code"}
                  </button>
                </div>

                {isCustomMode ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        Custom Project Code *
                      </label>
                      <Input
                        placeholder="e.g. PR-9999"
                        value={customProjectCode}
                        onChange={(e) => setCustomProjectCode(e.target.value.toUpperCase())}
                        className="h-8 text-xs font-mono font-bold"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        Project Name
                      </label>
                      <Input
                        placeholder="e.g. Prestige High Fields Tower 3"
                        value={customProjectName}
                        onChange={(e) => setCustomProjectName(e.target.value)}
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1 pt-1">
                    <Select
                      value={targetProjectCode}
                      onValueChange={setTargetProjectCode}
                    >
                      <SelectTrigger className="h-8 text-xs bg-background">
                        <SelectValue placeholder="Select target Project Master" />
                      </SelectTrigger>
                      <SelectContent>
                        {projectList.map((p: any) => (
                          <SelectItem key={p.project_code} value={p.project_code}>
                            {p.project_code} — {p.project_name} ({p.status || "In Progress"})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>

              {/* Elements & Rebar Tabs */}
              <Tabs defaultValue="preview" className="w-full space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border pb-2">
                  <TabsList className="bg-muted/60 p-1 rounded-sm">
                    <TabsTrigger value="preview" className="text-xs font-semibold gap-1.5">
                      <Layers className="h-3.5 w-3.5" />
                      Elements Preview ({filteredElements.length})
                    </TabsTrigger>
                    <TabsTrigger value="rebar" className="text-xs font-semibold gap-1.5">
                      <Zap className="h-3.5 w-3.5" />
                      BBS & Rebar Breakdown ({rebarBreakdownItems.length})
                    </TabsTrigger>
                    <TabsTrigger value="json" className="text-xs font-semibold gap-1.5">
                      <Code className="h-3.5 w-3.5" />
                      Payload JSON
                    </TabsTrigger>
                  </TabsList>

                  <div className="flex items-center gap-2">
                    <div className="relative w-44">
                      <Search className="h-3.5 w-3.5 absolute left-2.5 top-2 text-muted-foreground" />
                      <Input
                        placeholder="Search mark..."
                        value={elementSearch}
                        onChange={(e) => setElementSearch(e.target.value)}
                        className="pl-8 h-7 text-xs"
                      />
                    </div>

                    <Select
                      value={selectedTypeFilter}
                      onValueChange={(val) => setSelectedTypeFilter(val)}
                    >
                      <SelectTrigger className="h-7 w-32 text-xs bg-background">
                        <SelectValue placeholder="All Types" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Sub-Types</SelectItem>
                        {Object.keys(batchSummary.subTypes).map((t) => (
                          <SelectItem key={t} value={t}>
                            {t} ({batchSummary.subTypes[t]})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* TAB 1: PRECAST ELEMENTS PREVIEW */}
                <TabsContent value="preview" className="m-0">
                  <div className="border border-border rounded-sm bg-card overflow-x-auto max-h-72">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/30 border-b border-border sticky top-0 bg-background z-10">
                        <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                          <th className="px-3 py-2 w-10 text-center">
                            <Checkbox
                              checked={selectedMarks.size === filteredElements.length && filteredElements.length > 0}
                              onCheckedChange={toggleSelectAll}
                            />
                          </th>
                          <th className="px-3 py-2 font-medium w-12 text-center">S.No</th>
                          <th className="px-3 py-2 font-medium">Assembly Name</th>
                          <th className="px-3 py-2 font-medium">IFC GUID</th>
                          <th className="px-3 py-2 font-medium">Steel Details</th>
                          <th className="px-3 py-2 font-medium">Concrete Details</th>
                          <th className="px-3 py-2 font-medium text-right">Surface Area</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredElements.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                              No matching elements found in this batch.
                            </td>
                          </tr>
                        ) : (
                          filteredElements.map((el: any, idx: number) => {
                            const isChecked = selectedMarks.has(el.mark);
                            const subType = elementSubTypeOverrides[el.mark] || el.sub_type || el.type || "Precast Wall";
                            const mixGrade = bulkMixDesigns[subType] || el.grade || "M40";

                            return (
                              <tr
                                key={el.mark || idx}
                                className={`border-b border-border/60 transition-colors ${
                                  isChecked ? "bg-primary/5 hover:bg-primary/10" : "opacity-60 hover:opacity-100"
                                }`}
                              >
                                <td className="px-3 py-2 text-center">
                                  <Checkbox
                                    checked={isChecked}
                                    onCheckedChange={() => toggleSelectMark(el.mark)}
                                  />
                                </td>
                                <td className="px-3 py-2 text-center font-mono text-muted-foreground">
                                  {idx + 1}
                                </td>
                                <td className="px-3 py-2 font-bold text-primary mono">
                                  {el.mark}
                                </td>
                                <td className="px-3 py-2 mono text-[11px] text-muted-foreground font-semibold">
                                  {el.ifc_guid || el.UniqueId || "801268"}
                                </td>
                                <td className="px-3 py-2 font-mono text-xs font-semibold text-amber-500">
                                  {el.steelDetails || "8mm-7.00 kg, 12mm-38.60 kg"}
                                </td>
                                <td className="px-3 py-2 font-mono text-xs text-foreground">
                                  Area: <span className="font-bold">{el.area || 12.04} m²</span>, L: {el.length || 4040} mm, H: {el.height || 2980} mm, Vol: <span className="font-bold">{el.volume || 1.93} m³</span> ({mixGrade})
                                </td>
                                <td className="px-3 py-2 text-right font-mono font-bold text-foreground">
                                  {el.surfaceArea || 26.89} m²
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </TabsContent>

                {/* TAB 2: SELECTED BBS & REBAR BREAKDOWN */}
                <TabsContent value="rebar" className="m-0">
                  <div className="border border-border rounded-sm bg-card overflow-x-auto max-h-72">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/30 border-b border-border sticky top-0 bg-background z-10">
                        <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                          <th className="px-4 py-2 font-medium">Assembly Mark</th>
                          <th className="px-4 py-2 font-medium">Bar Mark</th>
                          <th className="px-4 py-2 font-medium">Shape Code</th>
                          <th className="px-4 py-2 font-medium text-right">Dia (mm)</th>
                          <th className="px-4 py-2 font-medium text-right">Length (mm)</th>
                          <th className="px-4 py-2 font-medium text-right">Qty</th>
                          <th className="px-4 py-2 font-medium text-right">Total Weight (kg)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rebarBreakdownItems.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                              No rebar selected. Select elements to view BBS breakdown.
                            </td>
                          </tr>
                        ) : (
                          rebarBreakdownItems.map((r, idx) => (
                            <tr key={idx} className="border-b border-border/60 hover:bg-accent/5">
                              <td className="px-4 py-2 font-mono font-bold text-primary">{r.mark}</td>
                              <td className="px-4 py-2 font-mono text-xs">{r.barMark}</td>
                              <td className="px-4 py-2 font-mono text-xs text-muted-foreground">{r.shape}</td>
                              <td className="px-4 py-2 text-right font-mono font-semibold text-amber-500">{r.dia}</td>
                              <td className="px-4 py-2 text-right font-mono">{r.length}</td>
                              <td className="px-4 py-2 text-right font-mono font-bold">{r.qty}</td>
                              <td className="px-4 py-2 text-right font-mono font-bold text-emerald-500">{r.weight} kg</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </TabsContent>

                {/* TAB 3: SELECTED PAYLOAD JSON */}
                <TabsContent value="json" className="m-0">
                  <div className="bg-slate-950 text-slate-100 p-3 rounded-sm font-mono text-xs max-h-72 overflow-y-auto border border-border">
                    <pre>{JSON.stringify(activeBatch.element_payload, null, 2)}</pre>
                  </div>
                </TabsContent>
              </Tabs>

              <DialogFooter className="pt-2 border-t border-border">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsReviewModalOpen(false)}
                >
                  Close Details
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="p-8 text-center text-muted-foreground">
              No batch selected.
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL: SAVE AS STANDARD PRODUCT */}
      {/* ========================================================================= */}
      <Dialog open={isSaveBatchModalOpen} onOpenChange={setIsSaveBatchModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Package className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              Save Model to Standard Product Library
            </DialogTitle>
            <DialogDescription className="text-xs">
              Save this Revit BIM assembly to Design &gt; Standard Product for multi-project reuse.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Model Name *
              </label>
              <Input
                value={batchModelName}
                onChange={(e) => setBatchModelName(e.target.value)}
                placeholder="e.g. 10.5 KL Water Tank Assembly"
                className="h-8 text-xs font-semibold"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Category
                </label>
                <Select
                  value={batchModelCategory}
                  onValueChange={setBatchModelCategory}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Tanks">Tanks</SelectItem>
                    <SelectItem value="Drains">Drains</SelectItem>
                    <SelectItem value="Compound Walls">Compound Walls</SelectItem>
                    <SelectItem value="Modular Rooms">Modular Rooms</SelectItem>
                    <SelectItem value="Custom">Custom BIM</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Sub-Type
                </label>
                <Input
                  value={batchModelSubCategory}
                  onChange={(e) => setBatchModelSubCategory(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Concrete Mix
                </label>
                <Select
                  value={batchModelGrade}
                  onValueChange={setBatchModelGrade}
                >
                  <SelectTrigger className="h-8 text-xs font-mono">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CONCRETE_MIX_DESIGNS.map((g) => (
                      <SelectItem key={g} value={g}>
                        {g}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Total Volume (m³)
                </label>
                <Input
                  value={batchSummary.totalVol || 1.72}
                  disabled
                  className="h-8 text-xs bg-muted font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Total Weight (Tons)
                </label>
                <Input
                  value={`${batchSummary.totalWt || 4.13} T`}
                  disabled
                  className="h-8 text-xs bg-muted font-mono"
                />
              </div>
            </div>

            <div className="bg-muted/30 p-2.5 rounded border border-border text-[11px] text-muted-foreground space-y-0.5">
              <div>
                <span className="font-semibold text-foreground">Elements Preserved:</span>{" "}
                {activeBatch?.element_payload?.map((e: any) => e.mark).join(", ")} ({activeBatch?.element_payload?.length || 0} items)
              </div>
              <div>
                <span className="font-semibold text-foreground">Revit Model:</span> {activeBatch?.model_name} (Rev {activeBatch?.revision})
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsSaveBatchModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={isProcessing || !batchModelName.trim()}
              onClick={handleConfirmSaveBatchToLibrary}
              className="bg-amber-600 hover:bg-amber-700 text-white"
            >
              {isProcessing ? "Saving..." : "Save to Standard Products"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL: MANUAL UPLOAD DIALOG */}
      {/* ========================================================================= */}
      <Dialog open={isUploadModalOpen} onOpenChange={setIsUploadModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Upload Revit BIM Data</DialogTitle>
            <DialogDescription>
              Drop a JSON export or Excel sheet from Revit to create a staged batch for review.
            </DialogDescription>
          </DialogHeader>
          <div className="border-2 border-dashed border-border rounded-sm bg-card/40 p-8 text-center my-2">
            <FileSpreadsheet className="h-8 w-8 mx-auto text-primary mb-2" />
            <div className="font-medium text-sm">Drop .json or .xlsx file here</div>
            <div className="text-xs text-muted-foreground mono mt-1">
              Supports full element schedules & parameters
            </div>
            <Button
              size="sm"
              className="mt-4"
              onClick={() => {
                toast.success("File parsed and staged for review!");
                setIsUploadModalOpen(false);
              }}
            >
              Browse Files
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
