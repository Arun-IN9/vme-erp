import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useEffect, useMemo, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError } from "@/lib/db-errors";
import { StatCard } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Package,
  Plus,
  RefreshCw,
  Search,
  Check,
  Eye,
  Trash2,
  Edit3,
  ListTree,
  Calculator,
  ArrowRight,
  Ruler,
  Cuboid,
  ShieldCheck,
  Box,
  Layers,
  FileText,
  Paperclip,
  ExternalLink,
  Sparkles,
  Upload,
  Download,
  Printer,
  FileCheck2,
  FileSpreadsheet,
} from "lucide-react";
import {
  StandardProduct,
  fetchRevitStandardProducts,
  saveRevitStandardProduct,
  deleteRevitStandardProduct,
} from "@/lib/product-library";
import {
  uploadDrawingFile,
  generateStandardProductDrawingPdf,
  DrawingAttachment,
} from "@/lib/drawing-storage";
import {
  DrawingViewerModal,
  DrawingItem,
} from "@/components/drawings/DrawingViewerModal";
import { getAllStandardTankProducts } from "@/lib/products/tank-drawings-registry";

export interface RebarScheduleItem {
  id: string;
  diameter: string;
  weightKg: number;
  description?: string;
}

export const COMMON_REBAR_DIAMETERS = [
  "6mm",
  "8mm",
  "10mm",
  "12mm",
  "16mm",
  "20mm",
  "22mm",
  "24mm",
  "25mm",
  "26mm",
  "28mm",
  "32mm",
  "36mm",
  "40mm",
];

export const Route = createFileRoute("/standard-products")({
  head: () => ({ meta: [{ title: "Standard Product · Design · Precast ERP" }] }),
  component: StandardProductsPage,
});

const CONCRETE_MIX_DESIGNS = ["M30", "M35", "M40", "M45", "M50", "M60"];
const SUB_TYPES_OPTIONS = [
  "Cladding wall",
  "Precast Wall",
  "Solid slab",
  "HCS-200",
  "Precast Beam",
  "Staircase",
  "Precast Column",
  "Footing",
  "Window Band",
  "Water Tank Base",
  "Water Tank Wall",
  "Water Tank Cover",
  "U-Drain Box",
];

function StandardProductsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const productDrawingFileInputRef = useRef<HTMLInputElement>(null);
  const elementMouldFileInputRef = useRef<HTMLInputElement>(null);
  const elementSteelFileInputRef = useRef<HTMLInputElement>(null);

  const [librarySearch, setLibrarySearch] = useState("");
  const [libraryCategoryFilter, setLibraryCategoryFilter] = useState<string>("ALL");
  const [isEditProductModalOpen, setIsEditProductModalOpen] = useState(false);
  const [isUseInProjectModalOpen, setIsUseInProjectModalOpen] = useState(false);
  const [inspectingProductElements, setInspectingProductElements] = useState<StandardProduct | null>(null);

  const [editingProduct, setEditingProduct] = useState<Partial<StandardProduct> | null>(null);
  const [instantiatingProduct, setInstantiatingProduct] = useState<StandardProduct | null>(null);
  const [instantiateProjectCode, setInstantiateProjectCode] = useState("");
  const [instantiateQty, setInstantiateQty] = useState("1");
  const [instantiatePrefix, setInstantiatePrefix] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [isUploadingDwg, setIsUploadingDwg] = useState(false);

  // Dedicated Element Modal
  const [isElementModalOpen, setIsElementModalOpen] = useState(false);
  const [editingElementIndex, setEditingElementIndex] = useState<number | null>(null);
  const [elementDraft, setElementDraft] = useState<{
    mark: string;
    sub_type: string;
    grade: string;
    volume: number;
    weight: number;
    mould_dwg: string;
    mould_file_name: string;
    mould_file_url: string;
    steel_dwg: string;
    steel_file_name: string;
    steel_file_url: string;
    drawing_url: string;
    rebars: RebarScheduleItem[];
  }>({
    mark: "",
    sub_type: "",
    grade: "M40",
    volume: 0.43,
    weight: 1.03,
    mould_dwg: "",
    mould_file_name: "",
    mould_file_url: "",
    steel_dwg: "",
    steel_file_name: "",
    steel_file_url: "",
    drawing_url: "",
    rebars: [],
  });

  // Drawing Viewer Modal State
  const [isDrawingViewerOpen, setIsDrawingViewerOpen] = useState(false);
  const [viewerDrawings, setViewerDrawings] = useState<DrawingItem[]>([]);
  const [viewerTitle, setViewerTitle] = useState("");
  const [viewerProductCode, setViewerProductCode] = useState("");
  const [viewerProductName, setViewerProductName] = useState("");
  const [viewerInitialIndex, setViewerInitialIndex] = useState(0);

  // Query: Revit Standard Products Catalog
  const {
    data: revitStandardProducts = [],
    isLoading: isLibraryLoading,
    refetch: refetchRevitLibrary,
  } = useQuery({
    queryKey: ["revit_standard_products_catalog"],
    queryFn: async () => {
      return await fetchRevitStandardProducts();
    },
    staleTime: 5000,
  });

  // Query: Active Projects List
  const { data: projectList = [] } = useQuery({
    queryKey: ["projects_list_for_sync"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("project_master" as any)
        .select("project_code, project_name, status")
        .order("created_at", { ascending: false });
      if (error) reportLoadError("projects", error);
      return ((data || []) as any[]).map((p) => ({ project_code: p.project_code as string, name: p.project_name as string, status: p.status as string }));
    },
  });

  // Standard PT Tank models with official client PDF shop drawings
  const standardTankProducts = useMemo(() => getAllStandardTankProducts(), []);

  // Combined Catalog: Revit Database + Verified Standard PT Tank Models
  const allCatalogProducts = useMemo(() => {
    const list: StandardProduct[] = [...revitStandardProducts];
    standardTankProducts.forEach((tp: any) => {
      if (!list.some((existing) => existing.code === tp.code || existing.id === tp.id)) {
        list.push(tp);
      }
    });
    return list;
  }, [revitStandardProducts, standardTankProducts]);

  // Filtered Products
  const filteredRevitProducts = useMemo(() => {
    return allCatalogProducts.filter((p) => {
      const matchesCategory = libraryCategoryFilter === "ALL" || p.category === libraryCategoryFilter;
      const q = librarySearch.toLowerCase().trim();
      const matchesSearch =
        !q ||
        [p.code, p.name, p.category, p.subCategory, p.specs?.sourceModel, p.concrete_grade, p.specs?.dimensions]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q));
      return matchesCategory && matchesSearch;
    });
  }, [allCatalogProducts, libraryCategoryFilter, librarySearch]);

  // Overall catalog KPI summaries
  const totalVolumeAll = useMemo(() => {
    return (
      Math.round(
        allCatalogProducts.reduce((sum, p) => sum + Number(p.volume || p.specs?.volume || 0), 0) * 100
      ) / 100
    );
  }, [allCatalogProducts]);

  const totalElementsContained = useMemo(() => {
    return allCatalogProducts.reduce(
      (sum, p) => sum + ((p.element_payload || p.specs?.element_payload || []).length || 1),
      0
    );
  }, [allCatalogProducts]);

  // Parse element rebar schedule
  const parseElementRebars = (el: any): RebarScheduleItem[] => {
    if (Array.isArray(el.rebar_schedule) && el.rebar_schedule.length > 0) {
      return el.rebar_schedule.map((r: any) => ({
        id: r.id || `rbar-${Math.random().toString(36).slice(2, 6)}`,
        diameter: r.diameter || "12mm",
        weightKg: Number(r.weightKg ?? r.weight_kg ?? 0),
        description: r.description || "",
      }));
    }

    const schedule: RebarScheduleItem[] = [];
    const diaList = [
      { d: "6mm", val: el.steel_6mm },
      { d: "8mm", val: el.steel_8mm },
      { d: "10mm", val: el.steel_10mm },
      { d: "12mm", val: el.steel_12mm },
      { d: "16mm", val: el.steel_16mm },
      { d: "20mm", val: el.steel_20mm },
      { d: "24mm", val: el.steel_24mm },
      { d: "26mm", val: el.steel_26mm },
      { d: "28mm", val: el.steel_28mm },
      { d: "32mm", val: el.steel_32mm },
    ];
    diaList.forEach(({ d, val }) => {
      const num = parseFloat(val);
      if (!isNaN(num) && num > 0) {
        schedule.push({
          id: `rbar-legacy-${d}`,
          diameter: d,
          weightKg: num,
        });
      }
    });

    if (schedule.length === 0 && el.steelDetails) {
      const parts = String(el.steelDetails).split(",");
      parts.forEach((p, idx) => {
        const match = p.trim().match(/([0-9]+mm)-([0-9.]+)\s*kg/i);
        if (match) {
          schedule.push({
            id: `rbar-str-${idx}`,
            diameter: match[1],
            weightKg: parseFloat(match[2]) || 0,
          });
        }
      });
    }

    return schedule;
  };

  const calculateRowSteelTotal = (el: any): number => {
    const rebars = parseElementRebars(el);
    if (rebars.length > 0) {
      const sum = rebars.reduce((s, r) => s + (Number(r.weightKg) || 0), 0);
      return Math.round(sum * 100) / 100;
    }
    const legacy =
      (parseFloat(el.steel_6mm) || 0) +
      (parseFloat(el.steel_8mm) || 0) +
      (parseFloat(el.steel_10mm) || 0) +
      (parseFloat(el.steel_12mm) || 0) +
      (parseFloat(el.steel_16mm) || 0) +
      (parseFloat(el.steel_20mm) || 0) +
      (parseFloat(el.steel_24mm) || 0) +
      (parseFloat(el.steel_26mm) || 0) +
      (parseFloat(el.steel_28mm) || 0) +
      (parseFloat(el.steel_32mm) || 0);
    return Math.round(legacy * 100) / 100;
  };

  // Helper: Collect all drawing sheets for a product
  const collectProductDrawings = (prod: Partial<StandardProduct>): DrawingItem[] => {
    const list: DrawingItem[] = [];
    const pCode = prod.code || "BIM-STD";
    const pName = prod.name || "Precast Standard Model";

    // 1. Main Tank / Product Drawing
    const mainUrl = prod.drawing_file_url || prod.specs?.drawing_file_url || "";
    const mainName = prod.drawing_file_name || prod.specs?.drawing_file_name || "";
    const mainNo = prod.drawing_number || prod.specs?.drawing_number || `DWG-${pCode}`;
    const mainTitle =
      prod.drawing_title || prod.specs?.drawing_title || `${pName} — General Fabrication Drawing`;

    if (mainUrl) {
      list.push({
        id: `dwg-main-${prod.id || pCode}`,
        title: mainTitle,
        fileName: mainName || `${pCode}_Drawing.pdf`,
        fileUrl: mainUrl,
        drawingNo: mainNo,
        type: "tank_general",
      });
    }

    // 2. Extra drawings in drawings array
    const extraDrawings = prod.drawings || prod.specs?.drawings || [];
    extraDrawings.forEach((d, idx) => {
      if (d.fileUrl && !list.some((existing) => existing.fileUrl === d.fileUrl)) {
        list.push({
          id: d.id || `dwg-extra-${idx}`,
          title: d.title || `Drawing Sheet ${idx + 1}`,
          fileName: d.fileName || `Sheet_${idx + 1}.pdf`,
          fileUrl: d.fileUrl,
          fileSize: d.fileSize,
          type: d.type || "other",
          elementMark: d.elementMark,
        });
      }
    });

    // 3. Contained Elements drawings (Mould & Steel drawings)
    const elements = prod.element_payload || prod.specs?.element_payload || [];
    elements.forEach((el: any, idx: number) => {
      const mark = el.mark || `EL-${idx + 1}`;
      if (el.mould_file_url) {
        list.push({
          id: `dwg-mould-${mark}`,
          title: `${mark} — Mould / Formwork Drawing`,
          fileName: el.mould_file_name || `${mark}_Mould.pdf`,
          fileUrl: el.mould_file_url,
          drawingNo: el.mould_dwg || `${mark}_M`,
          elementMark: mark,
          type: "mould",
        });
      }
      if (el.steel_file_url) {
        list.push({
          id: `dwg-steel-${mark}`,
          title: `${mark} — Steel Reinforcement BBS Drawing`,
          fileName: el.steel_file_name || `${mark}_Steel.pdf`,
          fileUrl: el.steel_file_url,
          drawingNo: el.steel_dwg || `${mark}_S`,
          elementMark: mark,
          type: "steel",
        });
      }
      if (el.drawing_url && el.drawing_url !== el.mould_file_url && el.drawing_url !== el.steel_file_url) {
        list.push({
          id: `dwg-el-${mark}`,
          title: `${mark} — Element Drawing`,
          fileName: el.drawing_file_name || `${mark}_Drawing.pdf`,
          fileUrl: el.drawing_url,
          elementMark: mark,
          type: "finished",
        });
      }
    });

    return list;
  };

  // Open Drawing Viewer for a Product
  const handleOpenProductDrawing = (prod: StandardProduct, initialIndex = 0) => {
    let drawings = collectProductDrawings(prod);

    // If no drawing exists yet, generate one on the fly!
    if (drawings.length === 0) {
      const generated = generateStandardProductDrawingPdf(prod);
      drawings = [
        {
          id: `dwg-gen-${prod.id}`,
          title: `${prod.name} — Technical Fabrication Drawing (Generated)`,
          fileName: generated.fileName,
          fileUrl: generated.fileUrl,
          fileSize: generated.fileSize,
          drawingNo: `DWG-${prod.code}`,
          type: "tank_general",
        },
      ];
    }

    setViewerDrawings(drawings);
    setViewerTitle(`${prod.name} — Engineering Drawing`);
    setViewerProductCode(prod.code);
    setViewerProductName(prod.name);
    setViewerInitialIndex(initialIndex);
    setIsDrawingViewerOpen(true);
  };

  // Open Single Drawing Viewer
  const handleOpenSingleDrawing = (url: string, title: string, mark?: string, drawingNo?: string) => {
    if (!url) {
      toast.error("No drawing file URL available to view");
      return;
    }
    setViewerDrawings([
      {
        title: title || "Precast Element Drawing",
        fileUrl: url,
        elementMark: mark,
        drawingNo: drawingNo,
        fileName: `${mark || "Element"}_Drawing.pdf`,
      },
    ]);
    setViewerTitle(title);
    setViewerProductCode(mark || editingProduct?.code || "PRECAST");
    setViewerProductName(editingProduct?.name || "");
    setViewerInitialIndex(0);
    setIsDrawingViewerOpen(true);
  };

  // Upload Product Level Drawing PDF
  const handleUploadProductDrawing = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingProduct) return;
    setIsUploadingDwg(true);
    try {
      toast.info(`Uploading "${file.name}"...`, { id: "dwg-upload" });
      const res = await uploadDrawingFile(file, "standard-products");
      const defaultDwgNo = editingProduct.drawing_number || `DWG-${editingProduct.code || "STD"}`;
      const defaultTitle =
        editingProduct.drawing_title || `${editingProduct.name || "Tank Model"} Fabrication Drawing`;

      setEditingProduct({
        ...editingProduct,
        drawing_file_name: res.fileName,
        drawing_file_url: res.fileUrl,
        drawing_number: defaultDwgNo,
        drawing_title: defaultTitle,
        specs: {
          ...(editingProduct.specs || ({} as any)),
          drawing_file_name: res.fileName,
          drawing_file_url: res.fileUrl,
          drawing_number: defaultDwgNo,
          drawing_title: defaultTitle,
        },
      });
      toast.success(`✓ Drawing "${res.fileName}" attached successfully!`, { id: "dwg-upload" });
    } catch (err: any) {
      toast.error("Upload failed: " + err.message, { id: "dwg-upload" });
    } finally {
      setIsUploadingDwg(false);
      if (productDrawingFileInputRef.current) productDrawingFileInputRef.current.value = "";
    }
  };

  // Remove Product Level Drawing
  const handleRemoveProductDrawing = () => {
    if (!editingProduct) return;
    setEditingProduct({
      ...editingProduct,
      drawing_file_name: "",
      drawing_file_url: "",
      specs: {
        ...(editingProduct.specs || ({} as any)),
        drawing_file_name: "",
        drawing_file_url: "",
      },
    });
    toast.info("Drawing removed from model");
  };

  // Generate Technical Drawing PDF for Product
  const handleGenerateTechnicalDwgPdf = () => {
    if (!editingProduct) return;
    try {
      const res = generateStandardProductDrawingPdf(editingProduct);
      const defaultDwgNo = editingProduct.drawing_number || `DWG-${editingProduct.code || "STD"}`;
      const defaultTitle = `${editingProduct.name || "Standard Model"} Engineering Fabrication Drawing`;

      setEditingProduct({
        ...editingProduct,
        drawing_file_name: res.fileName,
        drawing_file_url: res.fileUrl,
        drawing_number: defaultDwgNo,
        drawing_title: defaultTitle,
        specs: {
          ...(editingProduct.specs || ({} as any)),
          drawing_file_name: res.fileName,
          drawing_file_url: res.fileUrl,
          drawing_number: defaultDwgNo,
          drawing_title: defaultTitle,
        },
      });
      toast.success("✓ Technical Engineering Drawing PDF generated and attached!");

      // Open viewer immediately for review
      setViewerDrawings([
        {
          title: defaultTitle,
          fileName: res.fileName,
          fileUrl: res.fileUrl,
          fileSize: res.fileSize,
          drawingNo: defaultDwgNo,
        },
      ]);
      setViewerTitle(`${editingProduct.name || "Standard Model"} Technical Drawing`);
      setViewerProductCode(editingProduct.code || "BIM-STD");
      setViewerProductName(editingProduct.name || "");
      setViewerInitialIndex(0);
      setIsDrawingViewerOpen(true);
    } catch (err: any) {
      toast.error("Generation failed: " + err.message);
    }
  };

  // Upload Element Mould Drawing
  const handleUploadElementMouldDwg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      toast.info(`Uploading mould drawing "${file.name}"...`, { id: "el-mould-upload" });
      const res = await uploadDrawingFile(file, "element-drawings");
      setElementDraft((prev) => ({
        ...prev,
        mould_file_name: res.fileName,
        mould_file_url: res.fileUrl,
        mould_dwg: prev.mould_dwg || `${prev.mark || "EL"}_M`,
      }));
      toast.success(`✓ Mould drawing attached!`, { id: "el-mould-upload" });
    } catch (err: any) {
      toast.error("Upload failed: " + err.message, { id: "el-mould-upload" });
    } finally {
      if (elementMouldFileInputRef.current) elementMouldFileInputRef.current.value = "";
    }
  };

  // Upload Element Steel Drawing
  const handleUploadElementSteelDwg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      toast.info(`Uploading steel drawing "${file.name}"...`, { id: "el-steel-upload" });
      const res = await uploadDrawingFile(file, "element-drawings");
      setElementDraft((prev) => ({
        ...prev,
        steel_file_name: res.fileName,
        steel_file_url: res.fileUrl,
        steel_dwg: prev.steel_dwg || `${prev.mark || "EL"}_S`,
      }));
      toast.success(`✓ Steel drawing attached!`, { id: "el-steel-upload" });
    } catch (err: any) {
      toast.error("Upload failed: " + err.message, { id: "el-steel-upload" });
    } finally {
      if (elementSteelFileInputRef.current) elementSteelFileInputRef.current.value = "";
    }
  };

  // Open Add Element Modal
  const openAddElementModal = () => {
    const count = (editingProduct?.element_payload || []).length;
    setEditingElementIndex(null);
    setElementDraft({
      mark: `EL-${String(count + 1).padStart(2, "0")}`,
      sub_type: editingProduct?.subCategory || "Precast Wall",
      grade: editingProduct?.concrete_grade || "M40",
      volume: 0.43,
      weight: 1.03,
      mould_dwg: `EL-${String(count + 1).padStart(2, "0")}_M`,
      mould_file_name: "",
      mould_file_url: "",
      steel_dwg: `EL-${String(count + 1).padStart(2, "0")}_S`,
      steel_file_name: "",
      steel_file_url: "",
      drawing_url: "",
      rebars: [
        { id: `rbar-${Date.now()}-1`, diameter: "8mm", weightKg: 12.5 },
        { id: `rbar-${Date.now()}-2`, diameter: "12mm", weightKg: 28.0 },
      ],
    });
    setIsElementModalOpen(true);
  };

  // Open Edit Element Modal
  const openEditElementModal = (idx: number) => {
    if (!editingProduct) return;
    const elements = editingProduct.element_payload || editingProduct.specs?.element_payload || [];
    const el = elements[idx];
    if (!el) return;

    setEditingElementIndex(idx);
    const existingRebars = parseElementRebars(el);

    setElementDraft({
      mark: el.mark || `EL-${idx + 1}`,
      sub_type: el.sub_type || el.type || editingProduct.subCategory || "Precast Element",
      grade: el.grade || editingProduct.concrete_grade || "M40",
      volume: Number(el.volume) || 0.43,
      weight: Number(el.weight) || 1.03,
      mould_dwg: el.mould_dwg || `${el.mark || "EL"}_M`,
      mould_file_name: el.mould_file_name || "",
      mould_file_url: el.mould_file_url || "",
      steel_dwg: el.steel_dwg || `${el.mark || "EL"}_S`,
      steel_file_name: el.steel_file_name || "",
      steel_file_url: el.steel_file_url || "",
      drawing_url: el.drawing_url || "",
      rebars:
        existingRebars.length > 0
          ? existingRebars
          : [{ id: `rbar-${Date.now()}`, diameter: "12mm", weightKg: 10.0 }],
    });
    setIsElementModalOpen(true);
  };

  const handleAddDraftRebar = () => {
    const existingDias = new Set(elementDraft.rebars.map((r) => r.diameter));
    const nextDia = COMMON_REBAR_DIAMETERS.find((d) => !existingDias.has(d)) || "16mm";
    setElementDraft((prev) => ({
      ...prev,
      rebars: [
        ...prev.rebars,
        {
          id: `rbar-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          diameter: nextDia,
          weightKg: 0,
        },
      ],
    }));
  };

  const handleUpdateDraftRebar = (rIdx: number, field: keyof RebarScheduleItem, val: any) => {
    setElementDraft((prev) => {
      const updated = [...prev.rebars];
      if (updated[rIdx]) {
        updated[rIdx] = {
          ...updated[rIdx],
          [field]: field === "weightKg" ? parseFloat(val) || 0 : val,
        };
      }
      return { ...prev, rebars: updated };
    });
  };

  const handleDeleteDraftRebar = (rIdx: number) => {
    setElementDraft((prev) => ({
      ...prev,
      rebars: prev.rebars.filter((_, i) => i !== rIdx),
    }));
  };

  const handleSaveElementDraft = () => {
    if (!editingProduct) return;
    if (!elementDraft.mark.trim()) {
      toast.error("Element Mark / ID is required");
      return;
    }

    const validRebars = elementDraft.rebars.filter((r) => r.diameter && Number(r.weightKg) > 0);
    const totalSteelKg = Math.round(validRebars.reduce((s, r) => s + (Number(r.weightKg) || 0), 0) * 100) / 100;
    const rebarParts = validRebars.map((r) => `${r.diameter}-${r.weightKg} kg`);
    const steelSummary = rebarParts.length > 0 ? rebarParts.join(", ") : totalSteelKg > 0 ? `${totalSteelKg} kg` : "-";

    const vol = Number(elementDraft.volume) || 0.43;
    const wt = Number(elementDraft.weight) || Math.round(vol * 2.4 * 100) / 100;
    const mouldDwg = elementDraft.mould_dwg.trim() || `${elementDraft.mark.trim()}_M`;
    const steelDwg = elementDraft.steel_dwg.trim() || `${elementDraft.mark.trim()}_S`;

    const newElementData = {
      mark: elementDraft.mark.trim().toUpperCase(),
      type: editingProduct.category || "Precast Element",
      sub_type: elementDraft.sub_type.trim() || editingProduct.subCategory || "Precast Element",
      grade: elementDraft.grade || editingProduct.concrete_grade || "M40",
      volume: vol,
      weight: wt,
      rebar_schedule: validRebars,
      steelDetails: steelSummary,
      steel_details: steelSummary,
      steel_weight_kg: totalSteelKg,
      mould_dwg: mouldDwg,
      mould_file_name: elementDraft.mould_file_name || "",
      mould_file_url: elementDraft.mould_file_url || "",
      steel_dwg: steelDwg,
      steel_file_name: elementDraft.steel_file_name || "",
      steel_file_url: elementDraft.steel_file_url || "",
      drawing_url: elementDraft.mould_file_url || elementDraft.steel_file_url || elementDraft.drawing_url || "",
    };

    const currentElements = [...(editingProduct.element_payload || editingProduct.specs?.element_payload || [])];

    if (editingElementIndex !== null && editingElementIndex >= 0 && editingElementIndex < currentElements.length) {
      currentElements[editingElementIndex] = {
        ...currentElements[editingElementIndex],
        ...newElementData,
      };
    } else {
      currentElements.push(newElementData);
    }

    const totalVol = currentElements.reduce((s, e) => s + (Number(e.volume) || 0), 0);
    const totalModelSteel = currentElements.reduce((s, e) => s + calculateRowSteelTotal(e), 0);
    const roundedVol = Math.round(totalVol * 1000) / 1000;
    const steelTon = Math.round((totalModelSteel / 1000) * 1000) / 1000;
    const estWeight = `${(roundedVol * 2.4).toFixed(2)} Tons`;

    setEditingProduct({
      ...editingProduct,
      volume: roundedVol,
      steel_weight: steelTon,
      weight: estWeight,
      element_payload: currentElements,
      specs: {
        ...(editingProduct.specs || ({} as any)),
        volume: roundedVol,
        steelWeight: steelTon,
        weight: estWeight,
        element_payload: currentElements,
      },
    });

    setIsElementModalOpen(false);
    toast.success(`✓ Element "${newElementData.mark}" saved (${totalSteelKg} kg steel)`);
  };

  const handleDeleteElementRow = (idx: number) => {
    if (!editingProduct) return;
    const currentElements = (editingProduct.element_payload || editingProduct.specs?.element_payload || []).filter(
      (_, i) => i !== idx
    );
    const totalVol = currentElements.reduce((s, e) => s + (Number(e.volume) || 0), 0);
    const totalModelSteel = currentElements.reduce((s, e) => s + calculateRowSteelTotal(e), 0);
    const roundedVol = Math.round(totalVol * 1000) / 1000;
    const steelTon = Math.round((totalModelSteel / 1000) * 1000) / 1000;
    const estWeight = `${(roundedVol * 2.4).toFixed(2)} Tons`;

    setEditingProduct({
      ...editingProduct,
      volume: roundedVol,
      steel_weight: steelTon,
      weight: estWeight,
      element_payload: currentElements,
      specs: {
        ...(editingProduct.specs || ({} as any)),
        volume: roundedVol,
        steelWeight: steelTon,
        weight: estWeight,
        element_payload: currentElements,
      },
    });
    toast.info("Element removed from schedule");
  };

  const handleAutoCalculateTotals = () => {
    if (!editingProduct) return;
    const elements = editingProduct.element_payload || editingProduct.specs?.element_payload || [];
    const totalVol = elements.reduce((s, e) => s + (Number(e.volume) || 0), 0);
    const totalSteel = elements.reduce((s, e) => s + calculateRowSteelTotal(e), 0);
    const roundedVol = Math.round(totalVol * 1000) / 1000;
    const steelTon = Math.round((totalSteel / 1000) * 1000) / 1000;
    const estWeight = `${(roundedVol * 2.4).toFixed(2)} Tons`;

    setEditingProduct({
      ...editingProduct,
      volume: roundedVol,
      steel_weight: steelTon,
      weight: estWeight,
      specs: {
        ...(editingProduct.specs || ({} as any)),
        volume: roundedVol,
        steelWeight: steelTon,
        weight: estWeight,
      },
    });
    toast.success(`Calculated: ${roundedVol} m³ volume, ${totalSteel} kg steel (${steelTon} MT)`);
  };

  const openAddProductModal = () => {
    const randomCode = `BIM-STD-${Math.floor(1000 + Math.random() * 9000)}`;
    setEditingProduct({
      id: `bim-prod-${Date.now()}`,
      code: randomCode,
      name: "",
      category: "Tanks",
      subCategory: "Precast Wall",
      concrete_grade: "M40",
      dimensions: "3680 x 300 x 2980 mm",
      volume: 0.86,
      steel_weight: 0.12,
      weight: "2.06 Tons",
      price: 185000,
      unit: "unit",
      rate_type: "per_unit",
      load_rating: "Heavy Duty",
      drawing_file_name: "",
      drawing_file_url: "",
      drawing_number: `DWG-${randomCode}`,
      drawing_title: "",
      drawings: [],
      element_payload: [
        {
          mark: "WALL-01",
          type: "Tanks",
          sub_type: "Water Tank Wall",
          grade: "M40",
          volume: 0.43,
          weight: 1.03,
          mould_dwg: "WALL-01_M",
          steel_dwg: "WALL-01_S",
          rebar_schedule: [
            { id: "rbar-1", diameter: "8mm", weightKg: 14.5 },
            { id: "rbar-2", diameter: "12mm", weightKg: 32.0 },
          ],
          steelDetails: "8mm-14.5 kg, 12mm-32.0 kg",
          steel_weight_kg: 46.5,
        },
      ],
      specs: {
        dimensions: "3680 x 300 x 2980 mm",
        concreteGrade: "M40",
        volume: 0.86,
        steelWeight: 0.12,
        weight: "2.06 Tons",
        sourceModel: "Standard Precast Catalog",
        sourceProject: "Standard Products",
        drawing_file_name: "",
        drawing_file_url: "",
        drawing_number: `DWG-${randomCode}`,
        drawing_title: "",
        drawings: [],
        element_payload: [],
      },
    });
    setIsEditProductModalOpen(true);
  };

  const handleSaveProduct = async () => {
    if (!editingProduct || !editingProduct.name?.trim()) {
      toast.error("Model Name is required");
      return;
    }
    setIsProcessing(true);
    try {
      const elements = editingProduct.element_payload || editingProduct.specs?.element_payload || [];
      const totalSteelKg = elements.reduce((s, e) => s + calculateRowSteelTotal(e), 0);
      const rebarSum = elements.map((e) => `${e.mark || "EL"}: ${calculateRowSteelTotal(e)}kg`).join("; ");

      const drawingFileName = editingProduct.drawing_file_name || editingProduct.specs?.drawing_file_name || "";
      const drawingFileUrl = editingProduct.drawing_file_url || editingProduct.specs?.drawing_file_url || "";
      const drawingNumber = editingProduct.drawing_number || editingProduct.specs?.drawing_number || "";
      const drawingTitle = editingProduct.drawing_title || editingProduct.specs?.drawing_title || "";
      const drawings = editingProduct.drawings || editingProduct.specs?.drawings || [];

      const productToSave: Partial<StandardProduct> = {
        ...editingProduct,
        dimensions: editingProduct.dimensions || editingProduct.specs?.dimensions || "3680 x 300 x 2980 mm",
        volume: Number(editingProduct.volume || editingProduct.specs?.volume || 0.86),
        steel_weight: Number(editingProduct.steel_weight || editingProduct.specs?.steelWeight || totalSteelKg / 1000),
        weight: editingProduct.weight || `${(Number(editingProduct.volume || 0.86) * 2.4).toFixed(2)} Tons`,
        drawing_file_name: drawingFileName,
        drawing_file_url: drawingFileUrl,
        drawing_number: drawingNumber,
        drawing_title: drawingTitle,
        drawings: drawings,
        element_payload: elements,
        specs: {
          ...(editingProduct.specs || {}),
          dimensions: editingProduct.dimensions || "3680 x 300 x 2980 mm",
          concreteGrade: editingProduct.concrete_grade || "M40",
          volume: Number(editingProduct.volume || 0.86),
          steelWeight: Number(editingProduct.steel_weight || totalSteelKg / 1000),
          weight: editingProduct.weight || `${(Number(editingProduct.volume || 0.86) * 2.4).toFixed(2)} Tons`,
          drawing_file_name: drawingFileName,
          drawing_file_url: drawingFileUrl,
          drawing_number: drawingNumber,
          drawing_title: drawingTitle,
          drawings: drawings,
          rebarSummary: rebarSum,
          element_payload: elements,
          sourceModel: editingProduct.specs?.sourceModel || "Standard Precast Catalog",
          sourceProject: editingProduct.specs?.sourceProject || "Standard Products",
        },
      };

      await saveRevitStandardProduct(productToSave);
      toast.success(`✓ Standard Product saved: "${editingProduct.name}"`, {
        description: `Stored with ${elements.length} element schedule records and drawing attachments.`,
      });

      await queryClient.invalidateQueries({ queryKey: ["revit_standard_products_catalog"] });
      refetchRevitLibrary();
      setIsEditProductModalOpen(false);
      setEditingProduct(null);
    } catch (err: any) {
      toast.error("Failed to save product: " + err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDeleteProduct = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to remove "${name}" from Standard Products?`)) return;
    try {
      await deleteRevitStandardProduct(id);
      toast.success(`Removed "${name}" from Standard Products`);
      await queryClient.invalidateQueries({ queryKey: ["revit_standard_products_catalog"] });
      refetchRevitLibrary();
    } catch (err: any) {
      toast.error("Failed to delete: " + err.message);
    }
  };

  const handleInstantiateProduct = async () => {
    if (!instantiatingProduct || !instantiateProjectCode) {
      toast.error("Please select a target Project Code");
      return;
    }
    const qty = parseInt(instantiateQty, 10) || 1;
    if (qty < 1) {
      toast.error("Quantity must be at least 1");
      return;
    }

    setIsProcessing(true);
    try {
      const elementsToClone =
        instantiatingProduct.element_payload || instantiatingProduct.specs?.element_payload || [];
      const prefix = instantiatePrefix.trim() || instantiatingProduct.code?.slice(0, 4) || "STD";

      const rowsToInsert: any[] = [];
      for (let s = 1; s <= qty; s++) {
        elementsToClone.forEach((el, idx) => {
          const setMark =
            qty === 1
              ? `${prefix}-${el.mark || `EL${idx + 1}`}`
              : `${prefix}-S${s}-${el.mark || `EL${idx + 1}`}`;

          rowsToInsert.push({
            project_code: instantiateProjectCode,
            mark: setMark,
            type: instantiatingProduct.category || "Precast Element",
            sub_type: el.sub_type || el.type || "Precast Element",
            status: "Planned",
            mould_dwg: el.mould_dwg || "",
            steel_dwg: el.steel_dwg || "",
            mould_data: {
              name: `${instantiatingProduct.name} - ${el.sub_type || el.type || "Component"}`,
              volume: Number(el.volume || 0.43),
              steel_weight: Number(calculateRowSteelTotal(el)), // kg (same unit as every other loader)
              steel_kg: Number(calculateRowSteelTotal(el)),
              concrete_grade: el.grade || instantiatingProduct.concrete_grade || "M40",
              drawing_url: el.drawing_url || el.mould_file_url || el.steel_file_url || instantiatingProduct.drawing_file_url || "",
            },
            steel_data: {
              rebar_schedule: el.rebar_schedule || [],
              steelDetails: el.steelDetails || `${calculateRowSteelTotal(el)} kg`,
              total_weight_kg: Number(calculateRowSteelTotal(el)),
              totalWeightKg: Number(calculateRowSteelTotal(el)),
            },
          });
        });
      }

      const { error } = await (supabase as any).from("project_elements").insert(rowsToInsert);
      if (error) throw error;

      toast.success(`✓ Added ${rowsToInsert.length} elements to ${instantiateProjectCode}!`, {
        description: `Instantiated ${qty} sets of "${instantiatingProduct.name}".`,
      });
      setIsUseInProjectModalOpen(false);
      setInstantiatingProduct(null);
    } catch (err: any) {
      toast.error("Failed to instantiate: " + err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 p-6 max-w-[1600px] mx-auto w-full">
      {/* Hidden File Inputs for Drawing PDF Uploads */}
      <input
        type="file"
        ref={productDrawingFileInputRef}
        accept=".pdf,.dwg,.dxf,.png,.jpg,.jpeg"
        onChange={handleUploadProductDrawing}
        className="hidden"
      />
      <input
        type="file"
        ref={elementMouldFileInputRef}
        accept=".pdf,.dwg,.dxf,.png,.jpg,.jpeg"
        onChange={handleUploadElementMouldDwg}
        className="hidden"
      />
      <input
        type="file"
        ref={elementSteelFileInputRef}
        accept=".pdf,.dwg,.dxf,.png,.jpg,.jpeg"
        onChange={handleUploadElementSteelDwg}
        className="hidden"
      />

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Package className="h-6 w-6 text-primary" />
            Standard Product Catalog
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Standard precast models with technical drawing PDFs, fabrication element schedules, and reinforcement bar bending details.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetchRevitLibrary()}
            className="h-8 text-xs gap-1 border-border"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLibraryLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={openAddProductModal}
            className="h-8 text-xs gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Standard Product
          </Button>
        </div>
      </div>

      {/* KPI Stats Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="STANDARD REVIT MODELS"
          value={String(revitStandardProducts.length)}
          hint="Saved from Revit Sync Batches & Standard Catalog"
          accent="primary"
        />
        <StatCard
          label="TOTAL BATCH VOLUME"
          value={`${totalVolumeAll} m³`}
          hint="Cumulative concrete volume"
        />
        <StatCard
          label="TOTAL ELEMENTS CONTAINED"
          value={String(totalElementsContained)}
          hint="Ready to instantiate in projects"
        />
        <StatCard
          label="PROJECT USABILITY"
          value="Multi-Project"
          hint="Reusable in Project Master & Estimation"
          accent="green"
        />
      </div>

      {/* Catalog Search & Category Filter Controls */}
      <div className="bg-card border border-border rounded-sm p-3 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-2 w-full sm:w-auto flex-1 max-w-md">
          <div className="relative w-full">
            <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
            <Input
              placeholder="Search model name, code, grade, drawing..."
              value={librarySearch}
              onChange={(e) => setLibrarySearch(e.target.value)}
              className="h-8 pl-8 text-xs bg-background"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Select value={libraryCategoryFilter} onValueChange={setLibraryCategoryFilter}>
            <SelectTrigger className="h-8 text-xs w-full sm:w-[180px] bg-background">
              <SelectValue placeholder="All Categories" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Categories</SelectItem>
              <SelectItem value="Tanks">Tanks</SelectItem>
              <SelectItem value="Drains">Drains</SelectItem>
              <SelectItem value="Compound Walls">Compound Walls</SelectItem>
              <SelectItem value="Modular Rooms">Modular Rooms</SelectItem>
              <SelectItem value="Toilets">Toilets</SelectItem>
              <SelectItem value="Custom">Custom BIM Elements</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Standard Products Catalog Grid */}
      <div>
        {isLibraryLoading ? (
          <div className="p-12 text-center text-muted-foreground flex flex-col items-center justify-center gap-2">
            <RefreshCw className="h-6 w-6 animate-spin text-primary" />
            <span>Loading standard products library...</span>
          </div>
        ) : filteredRevitProducts.length === 0 ? (
          <div className="p-12 text-center border border-dashed border-border rounded-sm bg-card flex flex-col items-center justify-center gap-3">
            <Package className="h-10 w-10 text-muted-foreground opacity-40" />
            <div className="font-semibold text-base text-foreground">No Standard Products Added Yet</div>
            <p className="text-xs text-muted-foreground max-w-md">
              Click <strong>"+ Add Standard Product"</strong> to register standard precast models with technical drawing PDFs, or visit <strong>Design ➔ Revit Import</strong> to sync models directly from Revit.
            </p>
            <Button
              size="sm"
              onClick={openAddProductModal}
              className="mt-2 bg-primary text-primary-foreground font-semibold"
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              Create First Standard Product
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredRevitProducts.map((prod) => {
              const vol = prod.volume ?? prod.specs?.volume ?? 0.86;
              const grade = prod.concrete_grade || prod.specs?.concreteGrade || "M40";
              const dims = prod.dimensions || prod.specs?.dimensions || "3680 x 300 x 2980 mm";
              const steelDesc =
                prod.specs?.rebarSummary ||
                `${Math.round(Number(prod.steel_weight || prod.specs?.steelWeight || 0.26) * 1000)} kg steel`;
              const wt = prod.weight || prod.specs?.weight || `${Math.round(vol * 2.4 * 100) / 100} Tons`;
              const elementsInside = prod.element_payload || prod.specs?.element_payload || [];
              const hasDrawingPdf =
                Boolean(prod.drawing_file_url || prod.specs?.drawing_file_url) ||
                elementsInside.some((e: any) => Boolean(e.mould_file_url || e.steel_file_url || e.drawing_url));

              return (
                <div
                  key={prod.id}
                  className="bg-card border border-border hover:border-primary/50 transition-all rounded-sm p-4 flex flex-col justify-between space-y-3 shadow-xs group"
                >
                  <div>
                    {/* Header: Title & Badges */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-0.5 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[11px] font-bold text-primary bg-primary/10 px-2 py-0.5 rounded">
                            {prod.code}
                          </span>
                          <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded bg-muted text-muted-foreground">
                            {prod.category}
                          </span>
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 border border-amber-500/20 flex items-center gap-1">
                            <Cuboid className="h-3 w-3" /> Revit BIM
                          </span>
                          {hasDrawingPdf && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 flex items-center gap-1">
                              <FileText className="h-3 w-3" /> PDF Drawing
                            </span>
                          )}
                        </div>
                        <h3
                          className="font-semibold text-sm text-foreground group-hover:text-primary transition-colors line-clamp-1 mt-1"
                          title={prod.name}
                        >
                          {prod.name}
                        </h3>
                      </div>
                    </div>

                    {/* Contained Elements Pill / Badge */}
                    {elementsInside.length > 0 && (
                      <div className="mt-2 bg-primary/5 border border-primary/20 rounded p-1.5 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-1 text-primary font-semibold text-[11px]">
                          <ListTree className="h-3.5 w-3.5" />
                          <span>{elementsInside.length} Elements Inside</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setInspectingProductElements(prod)}
                          className="text-[10px] text-primary hover:underline font-bold"
                        >
                          View List
                        </button>
                      </div>
                    )}

                    {/* Specs Grid */}
                    <div className="grid grid-cols-2 gap-2 mt-2.5 pt-2.5 border-t border-border/60 text-xs">
                      <div className="bg-muted/30 p-2 rounded">
                        <span className="text-[10px] text-muted-foreground uppercase block font-semibold">
                          Volume (m³)
                        </span>
                        <span className="font-mono font-bold text-foreground">{vol} m³</span>
                      </div>
                      <div className="bg-muted/30 p-2 rounded">
                        <span className="text-[10px] text-muted-foreground uppercase block font-semibold">
                          Concrete Mix
                        </span>
                        <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          {grade}
                        </span>
                      </div>
                      <div className="bg-muted/30 p-2 rounded">
                        <span className="text-[10px] text-muted-foreground uppercase block font-semibold">
                          Rebar Steel
                        </span>
                        <span
                          className="font-mono font-bold text-amber-600 dark:text-amber-400 truncate block"
                          title={steelDesc}
                        >
                          {steelDesc}
                        </span>
                      </div>
                      <div className="bg-muted/30 p-2 rounded">
                        <span className="text-[10px] text-muted-foreground uppercase block font-semibold">
                          Total Weight
                        </span>
                        <span className="font-mono font-bold text-foreground">{wt}</span>
                      </div>
                    </div>

                    {/* Dimensions & Source details */}
                    <div className="mt-2 text-[11px] text-muted-foreground space-y-0.5">
                      <div className="truncate">
                        <span className="font-medium text-foreground">Dimensions:</span> {dims}
                      </div>
                      {prod.specs?.sourceModel && (
                        <div className="truncate text-primary/80">
                          <span className="font-medium">Source:</span> {prod.specs.sourceModel}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Footer Actions */}
                  <div className="pt-3 border-t border-border/60 flex flex-col gap-2">
                    {/* View Drawing Action Button */}
                    {prod.category === "Tanks" ? (
                      <Button
                        variant="default"
                        size="sm"
                        className="w-full h-7 text-xs gap-1.5 font-semibold bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer shadow-xs"
                        onClick={() => {
                          navigate({
                            to: "/configurator",
                            search: { product: "tank", step: "drawings" } as any,
                          });
                        }}
                      >
                        <Ruler className="h-3.5 w-3.5" />
                        View Drawings (System Generated CAD Sheets)
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full h-7 text-xs gap-1.5 border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 hover:border-rose-500 font-semibold cursor-pointer"
                        onClick={() => handleOpenProductDrawing(prod)}
                      >
                        <FileText className="h-3.5 w-3.5" />
                        View Drawing PDF
                      </Button>
                    )}

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs gap-1 hover:border-primary"
                          onClick={() => {
                            setEditingProduct({
                              ...prod,
                              dimensions: dims,
                              concrete_grade: grade,
                              volume: vol,
                              weight: wt,
                              steel_weight: prod.steel_weight ?? prod.specs?.steelWeight ?? 0.261,
                            });
                            setIsEditProductModalOpen(true);
                          }}
                        >
                          <Edit3 className="h-3 w-3" />
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                          onClick={() => handleDeleteProduct(prod.id, prod.name)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>

                      <Button
                        size="sm"
                        className="h-7 text-xs gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-xs"
                        onClick={() => {
                          setInstantiatingProduct(prod);
                          setInstantiateProjectCode(projectList[0]?.project_code || "PR-2401");
                          setInstantiateQty("1");
                          setInstantiatePrefix(prod.code?.replace(/[^A-Z0-9]/gi, "").slice(0, 4) || "PW");
                          setIsUseInProjectModalOpen(true);
                        }}
                      >
                        <ArrowRight className="h-3 w-3" />
                        Use in Project
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* MODAL 1: ADD / EDIT STANDARD PRODUCT */}
      {/* ========================================================================= */}
      <Dialog open={isEditProductModalOpen} onOpenChange={setIsEditProductModalOpen}>
        <DialogContent className="max-w-6xl max-h-[94vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Package className="h-5 w-5 text-primary" />
              {editingProduct?.id && !editingProduct.id.startsWith("bim-prod-")
                ? `Edit Standard Product — ${editingProduct.name || "Model"}`
                : "Add New Standard Product (Revit BIM)"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Configure product model properties, attach tank fabrication drawing PDFs, and enter element records manually with concrete quantities, mix grades, and reinforcement schedules.
            </DialogDescription>
          </DialogHeader>

          {editingProduct && (
            <div className="space-y-4 py-2 text-xs">
              {/* Section 1: General Product Model Information */}
              <div className="p-3.5 rounded-sm bg-muted/20 border border-border space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Box className="h-3.5 w-3.5 text-primary" />
                    Model General Specifications
                  </span>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Model Name *
                  </label>
                  <Input
                    placeholder="e.g. 50 KL Heavy Duty Water Tank Assembly"
                    value={editingProduct.name || ""}
                    onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                    className="h-8 text-xs font-semibold"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="space-y-1 sm:col-span-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Category
                    </label>
                    <Select
                      value={editingProduct.category || "Custom"}
                      onValueChange={(val: any) => setEditingProduct({ ...editingProduct, category: val })}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Tanks">Tanks</SelectItem>
                        <SelectItem value="Drains">Drains</SelectItem>
                        <SelectItem value="Compound Walls">Compound Walls</SelectItem>
                        <SelectItem value="Modular Rooms">Modular Rooms</SelectItem>
                        <SelectItem value="Toilets">Toilets</SelectItem>
                        <SelectItem value="Custom">Custom BIM Elements</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1 sm:col-span-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Sub-Type
                    </label>
                    <Select
                      value={editingProduct.subCategory || "Precast Wall"}
                      onValueChange={(val) => setEditingProduct({ ...editingProduct, subCategory: val })}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SUB_TYPES_OPTIONS.map((st) => (
                          <SelectItem key={st} value={st}>
                            {st}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1 sm:col-span-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Default Concrete Mix
                    </label>
                    <Select
                      value={editingProduct.concrete_grade || editingProduct.specs?.concreteGrade || "M40"}
                      onValueChange={(val) => setEditingProduct({ ...editingProduct, concrete_grade: val })}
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

                  <div className="space-y-1 sm:col-span-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Total Volume (m³)
                    </label>
                    <Input
                      type="number"
                      step="0.001"
                      value={editingProduct.volume ?? editingProduct.specs?.volume ?? 0.86}
                      onChange={(e) =>
                        setEditingProduct({ ...editingProduct, volume: parseFloat(e.target.value) || 0 })
                      }
                      className="h-8 text-xs font-mono font-bold"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Tank / Product Technical Drawing (PDF) Section */}
              <div className="p-3.5 rounded-sm bg-rose-500/5 border border-rose-500/20 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-rose-500/20">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                      <FileText className="h-4 w-4" />
                      Tank & Model Fabrication Drawing (PDF)
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">
                      Attach the official fabrication, general arrangement (GA), or BBS drawing PDF for this standard product.
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleGenerateTechnicalDwgPdf}
                      className="h-7 text-xs gap-1 border-sky-500/40 text-sky-700 dark:text-sky-300 hover:bg-sky-500/10"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-sky-600" />
                      Auto-Generate Drawing PDF
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isUploadingDwg}
                      onClick={() => productDrawingFileInputRef.current?.click()}
                      className="h-7 text-xs gap-1 border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-500/10"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {isUploadingDwg ? "Uploading..." : "Upload Drawing PDF"}
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1 sm:col-span-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Drawing Number / Sheet ID
                    </label>
                    <Input
                      placeholder="e.g. DWG-TK-12KL-01"
                      value={editingProduct.drawing_number || editingProduct.specs?.drawing_number || ""}
                      onChange={(e) =>
                        setEditingProduct({
                          ...editingProduct,
                          drawing_number: e.target.value,
                          specs: { ...(editingProduct.specs || ({} as any)), drawing_number: e.target.value },
                        })
                      }
                      className="h-8 text-xs font-mono"
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Drawing Sheet Title
                    </label>
                    <Input
                      placeholder="e.g. 12 KL Precast Water Tank Fabrication & BBS Assembly"
                      value={editingProduct.drawing_title || editingProduct.specs?.drawing_title || ""}
                      onChange={(e) =>
                        setEditingProduct({
                          ...editingProduct,
                          drawing_title: e.target.value,
                          specs: { ...(editingProduct.specs || ({} as any)), drawing_title: e.target.value },
                        })
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                </div>

                {/* Uploaded Drawing Status Card */}
                {editingProduct.drawing_file_url ? (
                  <div className="flex items-center justify-between p-2.5 rounded-sm bg-background border border-rose-500/30">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-8 w-8 rounded-sm bg-rose-500/10 border border-rose-500/20 flex items-center justify-center shrink-0">
                        <FileText className="h-4 w-4 text-rose-600" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-xs text-foreground truncate">
                          {editingProduct.drawing_file_name || "Technical_Drawing.pdf"}
                        </p>
                        <p className="text-[10px] text-muted-foreground font-mono">
                          {editingProduct.drawing_number || `DWG-${editingProduct.code || "STD"}`} · Ready for production review
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleOpenProductDrawing(editingProduct as StandardProduct)}
                        className="h-7 text-xs gap-1 border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        View PDF
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={handleRemoveProductDrawing}
                        className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 border border-dashed border-rose-500/30 rounded-sm text-center bg-rose-500/5 space-y-1">
                    <p className="text-xs text-muted-foreground">
                      No drawing PDF attached yet. Click <strong>"Upload Drawing PDF"</strong> or <strong>"Auto-Generate Drawing PDF"</strong> to attach engineering drawings.
                    </p>
                  </div>
                )}
              </div>

              {/* Section 3: Interactive Element Schedule */}
              <div className="space-y-2 border border-border rounded-sm bg-card p-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-border">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
                      <ListTree className="h-4 w-4" />
                      Precast Elements Schedule ({(editingProduct.element_payload || []).length} Elements)
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">
                      Enter and manage separate precast elements with concrete quantities, mix grades, drawings, and custom steel reinforcement bar schedules (6mm–40mm).
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleAutoCalculateTotals}
                      className="h-7 text-xs gap-1 border-primary/40 text-primary hover:bg-primary/10"
                    >
                      <Calculator className="h-3.5 w-3.5" />
                      Auto-Sum Totals
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={openAddElementModal}
                      className="h-7 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-xs"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Element
                    </Button>
                  </div>
                </div>

                {/* Elements Table */}
                <div className="border border-border rounded-sm overflow-x-auto max-h-[420px]">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/60 sticky top-0 border-b border-border z-10">
                      <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                        <th className="px-2.5 py-2 w-7 text-center">#</th>
                        <th className="px-3 py-2 min-w-[110px]">Mark / ID</th>
                        <th className="px-3 py-2 min-w-[140px]">Component Type</th>
                        <th className="px-2.5 py-2 min-w-[85px] text-center">Mix</th>
                        <th className="px-2.5 py-2 min-w-[95px] text-right">Concrete (m³)</th>
                        <th className="px-3 py-2 min-w-[240px]">Steel Reinforcement Schedule</th>
                        <th className="px-2.5 py-2 min-w-[115px]">Mould Dwg</th>
                        <th className="px-2.5 py-2 min-w-[115px]">Steel Dwg</th>
                        <th className="px-2.5 py-2 w-20 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {!editingProduct.element_payload || editingProduct.element_payload.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="px-4 py-8 text-center text-muted-foreground bg-muted/10">
                            <div className="space-y-2">
                              <Package className="h-7 w-7 mx-auto opacity-40 text-primary" />
                              <p className="text-xs">No elements in schedule yet.</p>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={openAddElementModal}
                                className="h-7 text-xs gap-1 border-primary/40 text-primary"
                              >
                                <Plus className="h-3 w-3" />
                                Add First Precast Element
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ) : (
                        editingProduct.element_payload.map((el: any, idx: number) => {
                          const rowTotalSteel = calculateRowSteelTotal(el);
                          const rebars = parseElementRebars(el).filter((r) => Number(r.weightKg) > 0);
                          const hasMouldPdf = Boolean(el.mould_file_url);
                          const hasSteelPdf = Boolean(el.steel_file_url);

                          return (
                            <tr key={idx} className="hover:bg-accent/5 transition-colors">
                              <td className="px-2.5 py-2 text-center font-mono text-muted-foreground font-semibold">
                                {idx + 1}
                              </td>
                              <td className="px-3 py-2">
                                <Badge
                                  variant="outline"
                                  className="font-mono font-bold text-primary bg-primary/5 border-primary/30 px-2 py-0.5 cursor-pointer hover:bg-primary/15"
                                  onClick={() => openEditElementModal(idx)}
                                >
                                  {el.mark || `EL-${idx + 1}`}
                                </Badge>
                              </td>
                              <td className="px-3 py-2 font-medium text-foreground">
                                {el.sub_type || el.type || editingProduct.subCategory || "Precast Element"}
                              </td>
                              <td className="px-2.5 py-2 text-center">
                                <Badge variant="secondary" className="font-mono text-[11px] px-1.5 py-0">
                                  {el.grade || editingProduct.concrete_grade || "M40"}
                                </Badge>
                              </td>
                              <td className="px-2.5 py-2 text-right font-mono font-semibold">
                                {(Number(el.volume) || 0).toFixed(3)} m³
                              </td>
                              <td className="px-3 py-2">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                                    {rowTotalSteel > 0 ? `${rowTotalSteel} kg` : "0 kg"}
                                  </span>
                                  {rebars.length > 0 && (
                                    <div className="flex items-center gap-1 flex-wrap">
                                      {rebars.map((r, rIdx) => (
                                        <Badge
                                          key={rIdx}
                                          variant="outline"
                                          className="text-[10px] px-1.5 py-0 font-mono bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                                        >
                                          {r.diameter}: {r.weightKg}kg
                                        </Badge>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </td>
                              <td className="px-2.5 py-2">
                                {hasMouldPdf ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleOpenSingleDrawing(
                                        el.mould_file_url,
                                        `${el.mark} — Mould Drawing`,
                                        el.mark,
                                        el.mould_dwg
                                      )
                                    }
                                    className="font-mono text-xs text-rose-600 dark:text-rose-400 font-semibold hover:underline flex items-center gap-1"
                                  >
                                    <FileText className="h-3 w-3" />
                                    {el.mould_dwg || `${el.mark || "EL"}_M`}
                                  </button>
                                ) : (
                                  <span className="font-mono text-xs text-primary font-medium">
                                    {el.mould_dwg || `${el.mark || "EL"}_M`}
                                  </span>
                                )}
                              </td>
                              <td className="px-2.5 py-2">
                                {hasSteelPdf ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleOpenSingleDrawing(
                                        el.steel_file_url,
                                        `${el.mark} — Steel BBS Drawing`,
                                        el.mark,
                                        el.steel_dwg
                                      )
                                    }
                                    className="font-mono text-xs text-rose-600 dark:text-rose-400 font-semibold hover:underline flex items-center gap-1"
                                  >
                                    <FileText className="h-3 w-3" />
                                    {el.steel_dwg || `${el.mark || "EL"}_S`}
                                  </button>
                                ) : (
                                  <span className="font-mono text-xs text-primary font-medium">
                                    {el.steel_dwg || `${el.mark || "EL"}_S`}
                                  </span>
                                )}
                              </td>
                              <td className="px-2.5 py-2 text-center">
                                <div className="flex items-center justify-center gap-1">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-6 w-6 text-primary hover:bg-primary/10"
                                    onClick={() => openEditElementModal(idx)}
                                  >
                                    <Edit3 className="h-3 w-3" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-6 w-6 text-destructive hover:bg-destructive/10"
                                    onClick={() => handleDeleteElementRow(idx)}
                                  >
                                    <Trash2 className="h-3 w-3" />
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
          )}

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsEditProductModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={isProcessing || !editingProduct?.name?.trim()}
              onClick={handleSaveProduct}
              className="bg-primary text-primary-foreground font-semibold"
            >
              {isProcessing ? "Saving Product..." : "Save Standard Product"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL 2: EDIT SINGLE ELEMENT REBAR, DRAWINGS & PROPERTIES */}
      {/* ========================================================================= */}
      <Dialog open={isElementModalOpen} onOpenChange={setIsElementModalOpen}>
        <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <ListTree className="h-5 w-5 text-primary" />
              {editingElementIndex !== null ? `Edit Element — ${elementDraft.mark}` : "Add Precast Element to Schedule"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Configure element properties, concrete mix, drawing PDFs (Mould & Reinforcement), and steel bar schedules.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Element Mark / ID *
                </label>
                <Input
                  value={elementDraft.mark}
                  onChange={(e) => setElementDraft({ ...elementDraft, mark: e.target.value })}
                  placeholder="e.g. TANK-WALL-01"
                  className="h-8 text-xs font-mono font-bold uppercase"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Component Type
                </label>
                <Select
                  value={elementDraft.sub_type || "Precast Wall"}
                  onValueChange={(val) => setElementDraft({ ...elementDraft, sub_type: val })}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SUB_TYPES_OPTIONS.map((st) => (
                      <SelectItem key={st} value={st}>
                        {st}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Mix Design
                </label>
                <Select
                  value={elementDraft.grade || "M40"}
                  onValueChange={(val) => setElementDraft({ ...elementDraft, grade: val })}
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
                  Concrete Volume (m³)
                </label>
                <Input
                  type="number"
                  step="0.001"
                  value={elementDraft.volume}
                  onChange={(e) =>
                    setElementDraft({
                      ...elementDraft,
                      volume: parseFloat(e.target.value) || 0,
                      weight: Math.round((parseFloat(e.target.value) || 0) * 2.4 * 100) / 100,
                    })
                  }
                  className="h-8 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Calculated Weight (Tons)
                </label>
                <Input
                  type="number"
                  step="0.01"
                  value={elementDraft.weight}
                  onChange={(e) => setElementDraft({ ...elementDraft, weight: parseFloat(e.target.value) || 0 })}
                  className="h-8 text-xs font-mono bg-muted"
                />
              </div>
            </div>

            {/* Element Drawings Section (Mould & Steel Reinforcement PDFs) */}
            <div className="border border-border rounded-sm p-3 bg-muted/20 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 text-rose-600" />
                Element Drawing PDFs (Mould & Steel Reinforcement)
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Mould Drawing Box */}
                <div className="p-2.5 rounded-sm bg-background border border-border space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-xs text-foreground">1. Mould Preparation Drawing</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => elementMouldFileInputRef.current?.click()}
                      className="h-6 text-[11px] gap-1 border-primary/40 text-primary"
                    >
                      <Upload className="h-3 w-3" /> Attach Mould PDF
                    </Button>
                  </div>
                  <Input
                    placeholder="Mould Dwg No (e.g. WALL-01_M)"
                    value={elementDraft.mould_dwg}
                    onChange={(e) => setElementDraft({ ...elementDraft, mould_dwg: e.target.value })}
                    className="h-7 text-xs font-mono"
                  />
                  {elementDraft.mould_file_url && (
                    <div className="flex items-center justify-between p-1.5 bg-rose-500/10 rounded border border-rose-500/20 text-[11px]">
                      <span className="text-rose-700 dark:text-rose-300 truncate max-w-[180px] font-medium">
                        {elementDraft.mould_file_name || "Mould_Drawing.pdf"}
                      </span>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            handleOpenSingleDrawing(
                              elementDraft.mould_file_url,
                              `${elementDraft.mark} — Mould Drawing`,
                              elementDraft.mark,
                              elementDraft.mould_dwg
                            )
                          }
                          className="h-5 px-1.5 text-[10px] text-rose-600 font-bold hover:bg-rose-500/20"
                        >
                          View PDF
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() =>
                            setElementDraft({ ...elementDraft, mould_file_name: "", mould_file_url: "" })
                          }
                          className="h-5 w-5 text-destructive"
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Steel BBS Drawing Box */}
                <div className="p-2.5 rounded-sm bg-background border border-border space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-xs text-foreground">2. Steel BBS Reinforcement</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => elementSteelFileInputRef.current?.click()}
                      className="h-6 text-[11px] gap-1 border-amber-500/40 text-amber-700 dark:text-amber-300"
                    >
                      <Upload className="h-3 w-3" /> Attach Steel PDF
                    </Button>
                  </div>
                  <Input
                    placeholder="Steel Dwg No (e.g. WALL-01_S)"
                    value={elementDraft.steel_dwg}
                    onChange={(e) => setElementDraft({ ...elementDraft, steel_dwg: e.target.value })}
                    className="h-7 text-xs font-mono"
                  />
                  {elementDraft.steel_file_url && (
                    <div className="flex items-center justify-between p-1.5 bg-amber-500/10 rounded border border-amber-500/20 text-[11px]">
                      <span className="text-amber-700 dark:text-amber-300 truncate max-w-[180px] font-medium">
                        {elementDraft.steel_file_name || "Steel_BBS.pdf"}
                      </span>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            handleOpenSingleDrawing(
                              elementDraft.steel_file_url,
                              `${elementDraft.mark} — Steel Reinforcement Drawing`,
                              elementDraft.mark,
                              elementDraft.steel_dwg
                            )
                          }
                          className="h-5 px-1.5 text-[10px] text-amber-700 font-bold hover:bg-amber-500/20"
                        >
                          View PDF
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() =>
                            setElementDraft({ ...elementDraft, steel_file_name: "", steel_file_url: "" })
                          }
                          className="h-5 w-5 text-destructive"
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Rebar Schedule Section */}
            <div className="border border-border rounded-sm p-3 bg-muted/20 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                  <Box className="h-3.5 w-3.5 text-amber-600" />
                  Steel Reinforcement Bar Schedule
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleAddDraftRebar}
                  className="h-6 px-2 text-[11px] gap-1 border-amber-500/40 text-amber-700 dark:text-amber-300"
                >
                  <Plus className="h-3 w-3" />
                  Add Bar Diameter
                </Button>
              </div>

              <div className="space-y-2">
                {elementDraft.rebars.map((r, rIdx) => (
                  <div key={r.id || rIdx} className="flex items-center gap-2 bg-background p-2 rounded border border-border">
                    <div className="w-28">
                      <Select
                        value={r.diameter}
                        onValueChange={(val) => handleUpdateDraftRebar(rIdx, "diameter", val)}
                      >
                        <SelectTrigger className="h-7 text-xs font-mono">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {COMMON_REBAR_DIAMETERS.map((d) => (
                            <SelectItem key={d} value={d}>
                              {d}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="flex-1 flex items-center gap-1">
                      <Input
                        type="number"
                        step="0.01"
                        value={r.weightKg}
                        onChange={(e) => handleUpdateDraftRebar(rIdx, "weightKg", e.target.value)}
                        placeholder="0.00"
                        className="h-7 text-xs font-mono"
                      />
                      <span className="text-[11px] text-muted-foreground font-mono">kg</span>
                    </div>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDeleteDraftRebar(rIdx)}
                      className="h-7 w-7 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsElementModalOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSaveElementDraft} className="bg-primary text-white">
              Save Element
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL 3: INSPECT SUB-ELEMENTS POPUP */}
      {/* ========================================================================= */}
      <Dialog
        open={!!inspectingProductElements}
        onOpenChange={(open) => !open && setInspectingProductElements(null)}
      >
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
          {inspectingProductElements && (
            <div className="space-y-4">
              <DialogHeader>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <DialogTitle className="flex items-center gap-2 text-base">
                      <ListTree className="h-5 w-5 text-primary" />
                      Precast Elements Inside: {inspectingProductElements.name}
                    </DialogTitle>
                    <DialogDescription className="text-xs">
                      {inspectingProductElements.code} · {(inspectingProductElements.element_payload || []).length} Elements contained
                    </DialogDescription>
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs gap-1 border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                    onClick={() => handleOpenProductDrawing(inspectingProductElements)}
                  >
                    <FileText className="h-3.5 w-3.5" />
                    View Tank Drawing PDF
                  </Button>
                </div>
              </DialogHeader>

              <div className="border border-border rounded-sm overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/60 border-b border-border">
                    <tr className="text-[10px] uppercase text-muted-foreground text-left">
                      <th className="px-3 py-2">Mark</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2 text-center">Mix</th>
                      <th className="px-3 py-2 text-right">Concrete</th>
                      <th className="px-3 py-2">Steel Schedule</th>
                      <th className="px-3 py-2">Mould Dwg</th>
                      <th className="px-3 py-2">Steel Dwg</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {(inspectingProductElements.element_payload || []).map((el: any, idx: number) => {
                      const rebars = parseElementRebars(el).filter((r) => Number(r.weightKg) > 0);
                      return (
                        <tr key={idx} className="hover:bg-accent/5">
                          <td className="px-3 py-2 font-mono font-bold text-primary">{el.mark}</td>
                          <td className="px-3 py-2">{el.sub_type || el.type}</td>
                          <td className="px-3 py-2 text-center font-mono">{el.grade || "M40"}</td>
                          <td className="px-3 py-2 text-right font-mono font-semibold">
                            {(Number(el.volume) || 0).toFixed(3)} m³
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-1 flex-wrap">
                              {rebars.map((r, rIdx) => (
                                <Badge key={rIdx} variant="outline" className="text-[10px] font-mono">
                                  {r.diameter}: {r.weightKg}kg
                                </Badge>
                              ))}
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            {el.mould_file_url ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenSingleDrawing(
                                    el.mould_file_url,
                                    `${el.mark} — Mould Drawing`,
                                    el.mark,
                                    el.mould_dwg
                                  )
                                }
                                className="text-rose-600 dark:text-rose-400 font-semibold hover:underline flex items-center gap-1 font-mono text-[11px]"
                              >
                                <FileText className="h-3 w-3" />
                                {el.mould_dwg || "View PDF"}
                              </button>
                            ) : (
                              <span className="font-mono text-muted-foreground">{el.mould_dwg || "-"}</span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            {el.steel_file_url ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenSingleDrawing(
                                    el.steel_file_url,
                                    `${el.mark} — Steel BBS Drawing`,
                                    el.mark,
                                    el.steel_dwg
                                  )
                                }
                                className="text-amber-600 dark:text-amber-400 font-semibold hover:underline flex items-center gap-1 font-mono text-[11px]"
                              >
                                <FileText className="h-3 w-3" />
                                {el.steel_dwg || "View PDF"}
                              </button>
                            ) : (
                              <span className="font-mono text-muted-foreground">{el.steel_dwg || "-"}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL 4: INSTANTIATE / USE IN PROJECT MASTER */}
      {/* ========================================================================= */}
      <Dialog open={isUseInProjectModalOpen} onOpenChange={setIsUseInProjectModalOpen}>
        <DialogContent className="max-w-md">
          {instantiatingProduct && (
            <div className="space-y-4">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-base">
                  <ArrowRight className="h-5 w-5 text-primary" />
                  Instantiate into Project Master
                </DialogTitle>
                <DialogDescription className="text-xs">
                  Add elements from "{instantiatingProduct.name}" to any active project for production planning.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3 text-xs">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Target Project *
                  </label>
                  <Select value={instantiateProjectCode} onValueChange={setInstantiateProjectCode}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Select target project..." />
                    </SelectTrigger>
                    <SelectContent>
                      {projectList.map((p) => (
                        <SelectItem key={p.project_code} value={p.project_code}>
                          {p.project_code} — {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Quantity (Sets)
                    </label>
                    <Input
                      type="number"
                      min="1"
                      value={instantiateQty}
                      onChange={(e) => setInstantiateQty(e.target.value)}
                      className="h-8 text-xs font-bold"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Element Prefix
                    </label>
                    <Input
                      value={instantiatePrefix}
                      onChange={(e) => setInstantiatePrefix(e.target.value)}
                      placeholder="e.g. TANK"
                      className="h-8 text-xs font-mono uppercase"
                    />
                  </div>
                </div>
              </div>

              <DialogFooter>
                <Button variant="outline" size="sm" onClick={() => setIsUseInProjectModalOpen(false)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  disabled={isProcessing || !instantiateProjectCode}
                  onClick={handleInstantiateProduct}
                  className="bg-primary text-white font-semibold"
                >
                  {isProcessing ? "Adding..." : "Add to Project Master"}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL 5: FULL-SCREEN TECHNICAL DRAWING PDF VIEWER */}
      {/* ========================================================================= */}
      <DrawingViewerModal
        open={isDrawingViewerOpen}
        onOpenChange={setIsDrawingViewerOpen}
        title={viewerTitle}
        productCode={viewerProductCode}
        productName={viewerProductName}
        drawings={viewerDrawings}
        initialActiveIndex={viewerInitialIndex}
      />
    </div>
  );
}

export default StandardProductsPage;
