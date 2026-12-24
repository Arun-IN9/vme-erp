import { createFileRoute } from "@tanstack/react-router";
import { getProductSteelKg } from "@/lib/steel-units";
import { useState, useEffect, useMemo } from "react";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import {
  Search,
  Plus,
  Trash2,
  Eye,
  Pencil,
  Package,
  Calculator,
  Check,
  Droplets,
  Building,
  Home,
  Bath,
  Box,
  Save,
  Layers3,
  Sparkles,
  Info,
  CheckCircle2,
} from "lucide-react";
import { fmtINR } from "@/lib/mock";
import {
  StandardProduct,
  INITIAL_STANDARD_PRODUCTS,
  fetchProductLibrary,
  saveProductToLibrary,
  deleteProductFromLibrary,
  ProductRateBreakdownTableData,
  calculateTableRateBreakdown,
  CalculatedRateBreakdownResult,
  ProductRawMaterialRates,
  DEFAULT_PRODUCT_RAW_RATES,
  calculateConcreteRateMatrix,
  ConcreteRateMatrixResult,
  STANDARD_TANK_OPTIONS,
  normalizeProductSpecs,
  getStandardTankDetails,
} from "@/lib/product-library";

export const Route = createFileRoute("/sales/library")({
  head: () => ({
    meta: [
      { title: "Product Library · Sales · VME Precast ERP" },
      { name: "description", content: "Precast concrete standard product library, engineering rate analysis, specifications, and instant quotation generator." },
      { property: "og:title", content: "Product Library · Sales · VME Precast ERP" },
      { property: "og:description", content: "Precast standard product library and rate analysis." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SalesProductLibraryPage,
});

export function SalesProductLibraryPage() {
  const [products, setProducts] = useState<StandardProduct[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Rate Analysis Modal state
  const [rateModalOpen, setRateModalOpen] = useState(false);
  const [rateSelectedProduct, setRateSelectedProduct] = useState<StandardProduct | null>(null);

  // Concrete Mix Matrix Breakdown Sub-Modal state
  const [concreteMatrixModalOpen, setConcreteMatrixModalOpen] = useState(false);
  const [concreteMatrixGrade, setConcreteMatrixGrade] = useState("M40");
  const [concreteMatrixVolume, setConcreteMatrixVolume] = useState(1.72);
  const [concreteMatrixRawRates, setConcreteMatrixRawRates] = useState<Partial<ProductRawMaterialRates>>({
    cementRatePerTn: 5650.0,
    steelRatePerTn: 55000.0,
    sandRatePerTn: 1250.0,
    agg12_5RatePerTn: 1250.0,
    agg20RatePerTn: 1250.0,
    admixtureRatePerLtr: 130.0,
    flyashRatePerTn: 1000.0,
  });

  // Add / Edit Product Modal state
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<StandardProduct | null>(null);
  const [modalTab, setModalTab] = useState<"SPECS" | "RATE_ANALYSIS">("SPECS");

  // Form State for Specs
  const [formCode, setFormCode] = useState("");
  const [formName, setFormName] = useState("");
  const [formCategory, setFormCategory] = useState<StandardProduct["category"]>("Tanks");
  const [formSubCategory, setFormSubCategory] = useState("");
  const [formDimensions, setFormDimensions] = useState("");
  const [formCapacityLitres, setFormCapacityLitres] = useState("");
  const [formRate, setFormRate] = useState("15.00");
  const [formUnit, setFormUnit] = useState("Litres");
  const [formConcreteGrade, setFormConcreteGrade] = useState("M40");
  const [formVolume, setFormVolume] = useState("2.42");
  const [formSteelWeight, setFormSteelWeight] = useState("0.303");
  const [formWeight, setFormWeight] = useState("5.8 Tons");
  const [formSurfaceArea, setFormSurfaceArea] = useState("25.98");
  const [formLoadRating, setFormLoadRating] = useState("Heavy Duty");
  const [formDescription, setFormDescription] = useState("");

  // Compound Wall specific states
  const [formCwPanelLength, setFormCwPanelLength] = useState("2.0 m");
  const [formCwPanelHeight, setFormCwPanelHeight] = useState("1.5 m");
  const [formCwPanelThickness, setFormCwPanelThickness] = useState("75 mm");
  const [formCwPostHeight, setFormCwPostHeight] = useState("2.1 m");
  const [formCwPostSize, setFormCwPostSize] = useState("125 × 125 mm");

  // Drain specific states
  const [formDrainInternalWidth, setFormDrainInternalWidth] = useState("300 mm");
  const [formDrainInternalDepth, setFormDrainInternalDepth] = useState("300 mm");
  const [formDrainWallThickness, setFormDrainWallThickness] = useState("50 mm");
  const [formDrainLength, setFormDrainLength] = useState("1.0 m");

  // Form State for Rate Analysis Table (Matching Excel Structure from Image 2)
  const [tableConcreteQty, setTableConcreteQty] = useState("2.42");
  const [tableConcreteRate, setTableConcreteRate] = useState("4538.00");

  const [tableSteelQty, setTableSteelQty] = useState("303.17");
  const [tableSteelRate, setTableSteelRate] = useState("55.00");

  const [tableSteelLabourQty, setTableSteelLabourQty] = useState("303.17");
  const [tableSteelLabourRate, setTableSteelLabourRate] = useState("15.00");

  const [tableConsumableQty, setTableConsumableQty] = useState("2.42");
  const [tableConsumableRate, setTableConsumableRate] = useState("750.00");

  const [tablePlantMachineryQty, setTablePlantMachineryQty] = useState("2.42");
  const [tablePlantMachineryRate, setTablePlantMachineryRate] = useState("250.00");

  const [tableOverheadsQty, setTableOverheadsQty] = useState("2.42");
  const [tableOverheadsRate, setTableOverheadsRate] = useState("2000.00");

  const [tableMouldQty, setTableMouldQty] = useState("1.00");
  const [tableMouldRate, setTableMouldRate] = useState("3100.00");

  const [tablePaintingQty, setTablePaintingQty] = useState("1.00");
  const [tablePaintingRate, setTablePaintingRate] = useState("1000.00");

  const [tableManholeCoverQty, setTableManholeCoverQty] = useState("1.00");
  const [tableManholeCoverRate, setTableManholeCoverRate] = useState("1066.81");

  const [tableCapacityOfTank, setTableCapacityOfTank] = useState("6000.00");
  const [tableQuoteBasicRate, setTableQuoteBasicRate] = useState("15.00");

  // Load Library from Storage / Cloud
  useEffect(() => {
    fetchProductLibrary().then((prods) => {
      if (prods && prods.length > 0) setProducts(prods);
    });
  }, []);

  // Category change handler with auto-presets
  const handleCategoryChange = (newCat: StandardProduct["category"]) => {
    setFormCategory(newCat);
    if (newCat === "Compound Walls") {
      setFormCwPanelLength("2.0 m");
      setFormCwPanelHeight("1.5 m");
      setFormCwPanelThickness("75 mm");
      setFormCwPostHeight("2.1 m");
      setFormCwPostSize("125 × 125 mm");
      setFormDimensions("Panel: 2.0m x 1.5m x 75mm | Post: 2.1m (125x125mm)");
      setFormUnit("Rmt");
      setFormVolume("0.38");
      setFormSteelWeight("0.045");
      setFormRate("2200.00");
      setFormDescription("Precast boundary compound wall with prestressed panels and H-columns.");
      setTableConcreteQty("0.38");
      setTableSteelQty("45.00");
      setTableSteelLabourQty("45.00");
      setTableCapacityOfTank("1");
      setTableQuoteBasicRate("2200.00");
    } else if (newCat === "Drains") {
      setFormDrainInternalWidth("300 mm");
      setFormDrainInternalDepth("300 mm");
      setFormDrainWallThickness("50 mm");
      setFormDrainLength("1.0 m");
      setFormDimensions("300mm W x 300mm D x 50mm T x 1.0m L");
      setFormUnit("Rmt");
      setFormVolume("0.22");
      setFormSteelWeight("0.030");
      setFormRate("1850.00");
      setFormDescription("Precast RCC stormwater U-Drain channel.");
      setTableConcreteQty("0.22");
      setTableSteelQty("30.00");
      setTableSteelLabourQty("30.00");
      setTableCapacityOfTank("1");
      setTableQuoteBasicRate("1850.00");
    } else if (newCat === "Tanks") {
      setFormCapacityLitres("6000");
      setFormDimensions("2.0m x 1.5m x 2.0m");
      setFormUnit("Litres");
      setFormVolume("2.42");
      setFormSteelWeight("0.303");
      setFormLoadRating("Heavy & Medium");
      setFormRate("15.00");
      setFormDescription("Standard watertight precast concrete tank unit.");
      setTableConcreteQty("2.42");
      setTableSteelQty("303.17");
      setTableSteelLabourQty("303.17");
      setTableCapacityOfTank("6000");
      setTableQuoteBasicRate("15.00");
    }
  };

  const updateCwDimensions = (
    pLen = formCwPanelLength,
    pHgt = formCwPanelHeight,
    pThk = formCwPanelThickness,
    pstHgt = formCwPostHeight,
    pstSz = formCwPostSize
  ) => {
    setFormCwPanelLength(pLen);
    setFormCwPanelHeight(pHgt);
    setFormCwPanelThickness(pThk);
    setFormCwPostHeight(pstHgt);
    setFormCwPostSize(pstSz);
    setFormDimensions(`Panel: ${pLen} x ${pHgt} x ${pThk} | Post: ${pstHgt} (${pstSz})`);
  };

  const updateDrainDimensions = (
    w = formDrainInternalWidth,
    d = formDrainInternalDepth,
    t = formDrainWallThickness,
    l = formDrainLength
  ) => {
    setFormDrainInternalWidth(w);
    setFormDrainInternalDepth(d);
    setFormDrainWallThickness(t);
    setFormDrainLength(l);
    setFormDimensions(`${w} W x ${d} D x ${t} T x ${l} L`);
  };

  // Filtered Products
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchCat =
        categoryFilter === "ALL" ||
        p.category === categoryFilter ||
        (categoryFilter === "Water Tank" && (p.category === "Tanks" || p.name.toLowerCase().includes("tank"))) ||
        (categoryFilter === "Drain" && (p.category === "Drains" || p.name.toLowerCase().includes("drain"))) ||
        (categoryFilter === "Compound Wall" && (p.category === "Compound Walls" || p.name.toLowerCase().includes("compound"))) ||
        (categoryFilter === "Modular Units" && (p.category === "Modular Rooms" || p.name.toLowerCase().includes("modular"))) ||
        (categoryFilter === "Toilets" && (p.category === "Toilets" || p.name.toLowerCase().includes("toilet")));

      const q = searchQuery.trim().toLowerCase();
      const matchSearch =
        !q ||
        [p.code, p.name, p.category, p.dimensions, p.concrete_grade, p.load_rating, p.specs?.dimensions]
          .filter(Boolean)
          .some((v: any) => String(v).toLowerCase().includes(q));

      return matchCat && matchSearch;
    });
  }, [products, categoryFilter, searchQuery]);

  // Key Totals for Header KPI Cards
  const totals = useMemo(() => {
    const totalItems = products.length;
    const tanksCount = products.filter((p) => p.category === "Tanks" || p.name.toLowerCase().includes("tank")).length;
    const infraCount = products.filter((p) => ["Drains", "Ducts", "Chambers", "Compound Walls"].includes(p.category)).length;
    return { totalItems, tanksCount, infraCount };
  }, [products]);

  // Open Rate Analysis Modal for a Product
  function handleOpenRateAnalysis(p: StandardProduct) {
    setRateSelectedProduct(p);
    setConcreteMatrixGrade(p.concrete_grade || p.specs?.concreteGrade || "M40");
    setConcreteMatrixVolume(p.volume ?? p.specs?.volume ?? 1.72);
    setRateModalOpen(true);
  }

  // Open Concrete Design Mix Matrix popup
  function handleOpenConcreteMatrix(grade?: string, vol?: number) {
    if (grade) setConcreteMatrixGrade(grade);
    if (vol) setConcreteMatrixVolume(vol);
    setConcreteMatrixModalOpen(true);
  }

  // Open Add Product Dialog
  function handleOpenAddProduct() {
    setEditingProduct(null);
    setFormCode(`PRD-${Math.floor(1000 + Math.random() * 9000)}`);
    setFormName("");
    setFormCategory("Tanks");
    setFormSubCategory("");
    setFormDimensions("2.0m x 1.5m x 2.0m");
    setFormCapacityLitres("6000");
    setFormRate("15.00");
    setFormUnit("Litres");
    setFormConcreteGrade("M40");
    setFormVolume("2.42");
    setFormSteelWeight("0.303");
    setFormWeight("5.8 Tons");
    setFormSurfaceArea("25.98");
    setFormLoadRating("Heavy & Medium");
    setFormDescription("Standard watertight precast concrete unit.");

    // Compound Wall default values
    setFormCwPanelLength("2.0 m");
    setFormCwPanelHeight("1.5 m");
    setFormCwPanelThickness("75 mm");
    setFormCwPostHeight("2.1 m");
    setFormCwPostSize("125 × 125 mm");

    // Drain default values
    setFormDrainInternalWidth("300 mm");
    setFormDrainInternalDepth("300 mm");
    setFormDrainWallThickness("50 mm");
    setFormDrainLength("1.0 m");

    // Reset Table Rate state to Image 2 defaults
    setTableConcreteQty("2.42");
    setTableConcreteRate("4538.00");
    setTableSteelQty("303.17");
    setTableSteelRate("55.00");
    setTableSteelLabourQty("303.17");
    setTableSteelLabourRate("15.00");
    setTableConsumableQty("2.42");
    setTableConsumableRate("750.00");
    setTablePlantMachineryQty("2.42");
    setTablePlantMachineryRate("250.00");
    setTableOverheadsQty("2.42");
    setTableOverheadsRate("2000.00");
    setTableMouldQty("1.00");
    setTableMouldRate("3100.00");
    setTablePaintingQty("1.00");
    setTablePaintingRate("1000.00");
    setTableManholeCoverQty("1.00");
    setTableManholeCoverRate("1066.81");
    setTableCapacityOfTank("6000.00");
    setTableQuoteBasicRate("15.00");

    setModalTab("SPECS");
    setIsProductModalOpen(true);
  }

  // Open Edit Product Dialog
  function handleOpenEditProduct(p: StandardProduct) {
    const norm = normalizeProductSpecs(p);
    setEditingProduct(norm);
    setFormCode(norm.code);
    setFormName(norm.name);
    setFormCategory(norm.category);
    setFormSubCategory(norm.subCategory || "");
    setFormDimensions(norm.dimensions || norm.specs?.dimensions || "2.0m x 1.5m x 2.0m");
    setFormCapacityLitres(String(norm.capacity_litres || (norm.category === "Tanks" ? 6000 : "")));
    setFormRate(String(norm.price || 15.00));
    setFormUnit(norm.unit || (norm.category === "Tanks" ? "Litres" : "unit"));
    setFormConcreteGrade(norm.concrete_grade || norm.specs?.concreteGrade || "M40");
    setFormLoadRating(norm.load_rating || norm.specs?.loadRating || "Heavy & Medium");
    
    // Load category-specific specifications
    if (p.category === "Compound Walls" || p.name.toLowerCase().includes("compound") || p.name.toLowerCase().includes("wall")) {
      setFormCwPanelLength(p.specs?.panelLength || "2.0 m");
      setFormCwPanelHeight(p.specs?.panelHeight || "1.5 m");
      setFormCwPanelThickness(p.specs?.panelThickness || "75 mm");
      setFormCwPostHeight(p.specs?.postHeight || "2.1 m");
      setFormCwPostSize(p.specs?.postSize || "125 × 125 mm");
    } else {
      setFormCwPanelLength("2.0 m");
      setFormCwPanelHeight("1.5 m");
      setFormCwPanelThickness("75 mm");
      setFormCwPostHeight("2.1 m");
      setFormCwPostSize("125 × 125 mm");
    }

    if (p.category === "Drains" || p.name.toLowerCase().includes("drain")) {
      setFormDrainInternalWidth(p.specs?.internalWidth || "300 mm");
      setFormDrainInternalDepth(p.specs?.internalDepth || "300 mm");
      setFormDrainWallThickness(p.specs?.wallThickness || "50 mm");
      setFormDrainLength(p.specs?.length || "1.0 m");
    } else {
      setFormDrainInternalWidth("300 mm");
      setFormDrainInternalDepth("300 mm");
      setFormDrainWallThickness("50 mm");
      setFormDrainLength("1.0 m");
    }

    const volVal = p.volume ?? p.specs?.volume ?? 2.42;
    const steelKg = getProductSteelKg(p) || 303; // kg (product steel_weight is MT)
    const steelMT = steelKg / 1000;
    const capLitres = p.capacity_litres || (p.category === "Tanks" ? 6000 : 1);
    const basicRate = p.price || 15.00;

    setFormVolume(String(volVal));
    setFormSteelWeight(String(steelMT));
    setFormWeight(p.weight || p.specs?.weight || "5.8 Tons");
    setFormSurfaceArea(String(p.surface_area || p.specs?.surfaceArea || 25.0));
    setFormLoadRating(p.load_rating || p.specs?.loadRating || "Heavy Duty");
    setFormDescription(p.default_description || "");

    // Load table rate breakdown if exists or calculate from specs
    const tb = p.table_rate_breakdown || p.specs?.table_rate_breakdown;
    setTableConcreteQty(String(tb?.concreteQty ?? volVal));
    setTableConcreteRate(String(tb?.concreteRate ?? 4538.00));

    setTableSteelQty(String(tb?.steelQty ?? steelKg.toFixed(2)));
    setTableSteelRate(String(tb?.steelRate ?? 55.00));

    setTableSteelLabourQty(String(tb?.steelLabourQty ?? steelKg.toFixed(2)));
    setTableSteelLabourRate(String(tb?.steelLabourRate ?? 15.00));

    setTableConsumableQty(String(tb?.consumableQty ?? volVal));
    setTableConsumableRate(String(tb?.consumableRate ?? 750.00));

    setTablePlantMachineryQty(String(tb?.plantMachineryQty ?? volVal));
    setTablePlantMachineryRate(String(tb?.plantMachineryRate ?? 250.00));

    setTableOverheadsQty(String(tb?.overheadsQty ?? volVal));
    setTableOverheadsRate(String(tb?.overheadsRate ?? 2000.00));

    setTableMouldQty(String(tb?.mouldQty ?? 1.00));
    setTableMouldRate(String(tb?.mouldRate ?? 3100.00));

    setTablePaintingQty(String(tb?.paintingQty ?? 1.00));
    setTablePaintingRate(String(tb?.paintingRate ?? 1000.00));

    setTableManholeCoverQty(String(tb?.manholeCoverQty ?? 1.00));
    setTableManholeCoverRate(String(tb?.manholeCoverRate ?? 1066.81));

    setTableCapacityOfTank(String(tb?.capacityOfTank ?? capLitres));
    setTableQuoteBasicRate(String(tb?.quoteBasicRate ?? basicRate));

    setModalTab("SPECS");
    setIsProductModalOpen(true);
  }

  // Live calculation of the Rate Analysis in the Edit Modal
  const editRateCalculation = useMemo<CalculatedRateBreakdownResult>(() => {
    const tableData: ProductRateBreakdownTableData = {
      concreteQty: parseFloat(tableConcreteQty) || 0,
      concreteRate: parseFloat(tableConcreteRate) || 0,

      steelQty: parseFloat(tableSteelQty) || 0,
      steelRate: parseFloat(tableSteelRate) || 0,

      steelLabourQty: parseFloat(tableSteelLabourQty) || 0,
      steelLabourRate: parseFloat(tableSteelLabourRate) || 0,

      consumableQty: parseFloat(tableConsumableQty) || 0,
      consumableRate: parseFloat(tableConsumableRate) || 0,

      plantMachineryQty: parseFloat(tablePlantMachineryQty) || 0,
      plantMachineryRate: parseFloat(tablePlantMachineryRate) || 0,

      overheadsQty: parseFloat(tableOverheadsQty) || 0,
      overheadsRate: parseFloat(tableOverheadsRate) || 0,

      mouldQty: parseFloat(tableMouldQty) || 0,
      mouldRate: parseFloat(tableMouldRate) || 0,

      paintingQty: parseFloat(tablePaintingQty) || 0,
      paintingRate: parseFloat(tablePaintingRate) || 0,

      manholeCoverQty: parseFloat(tableManholeCoverQty) || 0,
      manholeCoverRate: parseFloat(tableManholeCoverRate) || 0,

      capacityOfTank: parseFloat(tableCapacityOfTank) || 1,
      quoteBasicRate: parseFloat(tableQuoteBasicRate) || 0,
    };

    return calculateTableRateBreakdown(tableData, {
      volume: parseFloat(formVolume) || 2.42,
      capacity: parseFloat(formCapacityLitres) || 6000,
      rate: parseFloat(formRate) || 15.00,
      unit: formUnit,
    });
  }, [
    tableConcreteQty,
    tableConcreteRate,
    tableSteelQty,
    tableSteelRate,
    tableSteelLabourQty,
    tableSteelLabourRate,
    tableConsumableQty,
    tableConsumableRate,
    tablePlantMachineryQty,
    tablePlantMachineryRate,
    tableOverheadsQty,
    tableOverheadsRate,
    tableMouldQty,
    tableMouldRate,
    tablePaintingQty,
    tablePaintingRate,
    tableManholeCoverQty,
    tableManholeCoverRate,
    tableCapacityOfTank,
    tableQuoteBasicRate,
    formVolume,
    formCapacityLitres,
    formRate,
    formUnit,
  ]);

  // When volume changes in specs, auto-sync Qty in Rate Analysis table
  const handleVolumeChange = (newVol: string) => {
    setFormVolume(newVol);
    setTableConcreteQty(newVol);
    setTableConsumableQty(newVol);
    setTablePlantMachineryQty(newVol);
    setTableOverheadsQty(newVol);
  };

  // When steel weight changes in specs, auto-sync steel kg in table
  const handleSteelWeightChange = (newSteelMT: string) => {
    setFormSteelWeight(newSteelMT);
    const mt = parseFloat(newSteelMT) || 0;
    const kg = (mt * 1000).toFixed(2);
    setTableSteelQty(kg);
    setTableSteelLabourQty(kg);
  };

  // When capacity changes, auto-sync capacity in table
  const handleCapacityChange = (newCap: string) => {
    setFormCapacityLitres(newCap);
    setTableCapacityOfTank(newCap);
  };

  // When quote basic rate changes, sync
  const handleQuoteBasicRateChange = (newRate: string) => {
    setFormRate(newRate);
    setTableQuoteBasicRate(newRate);
  };

  // Save Product to Library
  async function handleSaveProduct() {
    if (!formName.trim()) {
      toast.error("Product name is required");
      return;
    }

    const volNum = parseFloat(formVolume) || (formCategory === "Compound Walls" ? 0.38 : formCategory === "Drains" ? 0.22 : 2.42);
    const steelNum = parseFloat(formSteelWeight) || (formCategory === "Compound Walls" ? 0.045 : formCategory === "Drains" ? 0.030 : 0.303);
    const capNum = parseFloat(tableCapacityOfTank) || parseFloat(formCapacityLitres) || (formCategory === "Tanks" ? 6000 : undefined);
    const basicRateNum = parseFloat(tableQuoteBasicRate) || parseFloat(formRate) || (formCategory === "Compound Walls" ? 2200 : formCategory === "Drains" ? 1850 : 15.00);

    const tableRatePayload: ProductRateBreakdownTableData = {
      concreteQty: parseFloat(tableConcreteQty) || volNum,
      concreteRate: parseFloat(tableConcreteRate) || 4538.0,

      steelQty: parseFloat(tableSteelQty) || (steelNum * 1000),
      steelRate: parseFloat(tableSteelRate) || 55.0,

      steelLabourQty: parseFloat(tableSteelLabourQty) || (steelNum * 1000),
      steelLabourRate: parseFloat(tableSteelLabourRate) || 15.0,

      consumableQty: parseFloat(tableConsumableQty) || volNum,
      consumableRate: parseFloat(tableConsumableRate) || 750.0,

      plantMachineryQty: parseFloat(tablePlantMachineryQty) || volNum,
      plantMachineryRate: parseFloat(tablePlantMachineryRate) || 250.0,

      overheadsQty: parseFloat(tableOverheadsQty) || volNum,
      overheadsRate: parseFloat(tableOverheadsRate) || 2000.0,

      mouldQty: parseFloat(tableMouldQty) || 1.0,
      mouldRate: parseFloat(tableMouldRate) || 3100.0,

      paintingQty: parseFloat(tablePaintingQty) || 1.0,
      paintingRate: parseFloat(tablePaintingRate) || 1000.0,

      manholeCoverQty: parseFloat(tableManholeCoverQty) || 1.0,
      manholeCoverRate: parseFloat(tableManholeCoverRate) || 1066.81,

      capacityOfTank: capNum || 1,
      quoteBasicRate: basicRateNum,
    };

    const productPayload: StandardProduct = {
      id: editingProduct ? editingProduct.id : `prod-${Date.now()}`,
      code: formCode || `PRD-${Math.floor(1000 + Math.random() * 9000)}`,
      name: formName,
      category: formCategory,
      subCategory: formSubCategory || undefined,
      price: basicRateNum,
      unit: formUnit,
      dimensions: formDimensions,
      capacity_litres: capNum,
      concrete_grade: formConcreteGrade,
      volume: volNum,
      steel_weight: steelNum,
      weight: formWeight,
      surface_area: parseFloat(formSurfaceArea) || 25.0,
      load_rating: formLoadRating,
      default_description: formDescription,
      table_rate_breakdown: tableRatePayload,
      specs: {
        dimensions: formDimensions,
        concreteGrade: formConcreteGrade,
        volume: volNum,
        steelWeight: steelNum,
        weight: formWeight,
        surfaceArea: parseFloat(formSurfaceArea) || 25.0,
        loadRating: formLoadRating,
        features: formDescription,
        table_rate_breakdown: tableRatePayload,
        // Save Compound Wall specs
        ...(formCategory === "Compound Walls"
          ? {
              panelLength: formCwPanelLength,
              panelHeight: formCwPanelHeight,
              panelThickness: formCwPanelThickness,
              postHeight: formCwPostHeight,
              postSize: formCwPostSize,
            }
          : {}),
        // Save Drain specs
        ...(formCategory === "Drains"
          ? {
              internalWidth: formDrainInternalWidth,
              internalDepth: formDrainInternalDepth,
              wallThickness: formDrainWallThickness,
              length: formDrainLength,
            }
          : {}),
      },
    };

    try {
      await saveProductToLibrary(productPayload);
      const updated = await fetchProductLibrary();
      setProducts(updated);
      setIsProductModalOpen(false);
      toast.success(editingProduct ? "Product & Rate Analysis updated!" : "New product added to library!");
    } catch (err: any) {
      toast.error(`Failed to save product: ${err.message}`);
    }
  }

  // Delete Product
  async function handleDeleteProduct(p: StandardProduct) {
    if (!confirm(`Are you sure you want to delete ${p.name} (${p.code}) from the library?`)) return;
    try {
      await deleteProductFromLibrary(p.id);
      const updated = await fetchProductLibrary();
      setProducts(updated);
      toast.success("Product deleted from library");
    } catch (err: any) {
      toast.error(`Failed to delete product: ${err.message}`);
    }
  }

  // Category Icon helper
  function getCategoryIcon(cat: string) {
    switch (cat) {
      case "Tanks":
      case "Water Tank":
        return <Droplets className="h-4 w-4 text-blue-600 dark:text-blue-400" />;
      case "Drains":
      case "Drain":
        return <Box className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />;
      case "Compound Walls":
      case "Compound Wall":
        return <Building className="h-4 w-4 text-amber-600 dark:text-amber-400" />;
      case "Modular Rooms":
      case "Modular Units":
        return <Home className="h-4 w-4 text-purple-600 dark:text-purple-400" />;
      case "Toilets":
        return <Bath className="h-4 w-4 text-rose-600 dark:text-rose-400" />;
      default:
        return <Package className="h-4 w-4 text-primary" />;
    }
  }

  return (
    <div>
      <PageHeader title="Sales — Standard Product Library" />

      <div className="p-6 space-y-6">
        {/* Stat Cards */}
        <div className="grid md:grid-cols-4 gap-3">
          <StatCard label="TOTAL LIBRARY PRODUCTS" value={totals.totalItems} accent="accent" />
          <StatCard label="WATERTIGHT TANKS" value={totals.tanksCount} accent="primary" />
          <StatCard label="INFRASTRUCTURE ELEMENTS" value={totals.infraCount} />
          <StatCard label="STANDARD CATEGORIES" value="5 Types" accent="green" />
        </div>

        {/* Action & Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-card p-4 rounded-lg border border-border shadow-sm">
          <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[280px]">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-9 bg-background"
                placeholder="Search by product code, name, dimensions, grade..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="w-52 bg-background font-medium">
                <SelectValue placeholder="All Categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Categories</SelectItem>
                <SelectItem value="Water Tank">Water Tanks (Tanks)</SelectItem>
                <SelectItem value="Drain">U-Drains & Box Culverts</SelectItem>
                <SelectItem value="Compound Wall">Precast Compound Walls</SelectItem>
                <SelectItem value="Modular Units">Modular Units & Rooms</SelectItem>
                <SelectItem value="Toilets">Precast Toilets & Sanitation</SelectItem>
                <SelectItem value="Ducts">Ducts & Cable Trench</SelectItem>
                <SelectItem value="Chambers">Inspection Chambers</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <Button onClick={handleOpenAddProduct} className="gap-2 bg-primary text-primary-foreground shadow-sm">
              <Plus className="h-4 w-4" /> Add Product to Library
            </Button>
          </div>
        </div>

        {/* Category Quick Filter Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {[
            { label: "All Products", val: "ALL" },
            { label: "Water Tank", val: "Water Tank" },
            { label: "Drain", val: "Drain" },
            { label: "Compound Wall", val: "Compound Wall" },
            { label: "Modular Units", val: "Modular Units" },
            { label: "Toilets", val: "Toilets" },
          ].map((tab) => (
            <Button
              key={tab.val}
              size="sm"
              variant={categoryFilter === tab.val ? "default" : "outline"}
              className={`h-8 text-xs font-medium rounded-full ${
                categoryFilter === tab.val ? "bg-primary text-primary-foreground" : "bg-card hover:bg-muted text-muted-foreground"
              }`}
              onClick={() => setCategoryFilter(tab.val)}
            >
              {tab.label}
            </Button>
          ))}
        </div>

        {/* Products Grid - 6 Cards per row on desktop */}
        {filteredProducts.length === 0 ? (
          <div className="text-center py-16 border border-dashed rounded-lg bg-card/50 text-muted-foreground space-y-3">
            <Package className="h-10 w-10 mx-auto text-muted-foreground/60" />
            <p className="font-semibold text-foreground">No products found matching your search.</p>
            <p className="text-xs">Try selecting a different category or click "Add Product to Library".</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4 gap-4">
            {filteredProducts.map((p) => {
              const isTank = p.category === "Tanks" || p.name.toLowerCase().includes("tank");
              const capLitres = isTank ? p.capacity_litres || 6000 : undefined;
              const vol = p.volume ?? p.specs?.volume ?? 2.42;
              const steelKg = getProductSteelKg(p) || 303; // kg (product steel_weight is MT)
              const grade = p.concrete_grade ?? p.specs?.concreteGrade ?? "M40";

              return (
                <div
                  key={p.id}
                  className="bg-card border border-border hover:border-primary/50 transition-all rounded-xl p-3.5 shadow-sm flex flex-col justify-between space-y-3 hover:shadow-md group relative"
                >
                  {/* Top: Title & Action buttons on top */}
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-1.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 mb-1">
                          <Badge variant="outline" className="text-[10px] font-semibold gap-1 py-0 px-1.5 bg-muted/60">
                            {getCategoryIcon(p.category)}
                            <span className="truncate max-w-[65px]">{p.category}</span>
                          </Badge>
                          <span className="mono text-[10px] font-bold text-muted-foreground">{p.code}</span>
                        </div>
                        <h3 className="text-sm font-bold text-foreground leading-tight line-clamp-1" title={p.name}>
                          {p.name}
                        </h3>
                      </div>

                      {/* Top Action Buttons: Rate, Edit, Delete */}
                      <div className="flex items-center gap-0.5 shrink-0 bg-muted/60 p-0.5 rounded-md border border-border/40">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-6 w-6 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100/70 dark:hover:bg-indigo-950 p-0"
                          onClick={() => handleOpenRateAnalysis(p)}
                          title="Rate Analysis Breakdown"
                        >
                          <Calculator className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-6 w-6 text-muted-foreground hover:text-foreground hover:bg-muted p-0"
                          onClick={() => handleOpenEditProduct(p)}
                          title="Edit Product & Specs"
                        >
                          <Pencil className="h-3 w-3" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-6 w-6 text-destructive/70 hover:text-destructive hover:bg-destructive/10 p-0"
                          onClick={() => handleDeleteProduct(p)}
                          title="Delete Product from Library"
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>

                    {/* Dimensions & Specific Specs box */}
                    <div className="text-[11px] text-muted-foreground bg-muted/30 p-2 rounded border border-border/50 space-y-1">
                      {p.category === "Compound Walls" && p.specs?.panelLength ? (
                        <div className="space-y-0.5 text-[10.5px]">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] text-muted-foreground">Panel:</span>
                            <span className="font-semibold text-foreground">{p.specs.panelLength} × {p.specs.panelHeight} ({p.specs.panelThickness})</span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] text-muted-foreground">Post:</span>
                            <span className="font-semibold text-foreground">{p.specs.postHeight} ({p.specs.postSize})</span>
                          </div>
                        </div>
                      ) : p.category === "Drains" && p.specs?.internalWidth ? (
                        <div className="space-y-0.5 text-[10.5px]">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] text-muted-foreground">Internal Size:</span>
                            <span className="font-semibold text-foreground">{p.specs.internalWidth} × {p.specs.internalDepth}</span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] text-muted-foreground">Thk / Len:</span>
                            <span className="font-semibold text-foreground">{p.specs.wallThickness} · {p.specs.length}</span>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-muted-foreground">Dimensions:</span>
                          <strong className="text-foreground text-[11px] truncate max-w-[110px]" title={p.dimensions || p.specs?.dimensions || "Standard"}>
                            {p.dimensions || p.specs?.dimensions || "Standard"}
                          </strong>
                        </div>
                      )}
                      {isTank && capLitres && (
                        <div className="flex items-center justify-between text-blue-600 dark:text-blue-400 font-semibold text-[11px]">
                          <span className="text-[10px]">Capacity:</span>
                          <span>{(capLitres / 1000).toFixed(1)} KL ({capLitres.toLocaleString()} L)</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Middle: Engineering Specs Matrix */}
                  <div className="grid grid-cols-3 gap-1 text-center text-[11px] py-1.5 border-y border-border/60">
                    <div className="bg-muted/40 p-1 rounded">
                      <span className="text-[9px] text-muted-foreground uppercase block">Vol</span>
                      <strong className="text-foreground text-[11px]">{vol.toFixed(2)}m³</strong>
                    </div>
                    <div className="bg-muted/40 p-1 rounded">
                      <span className="text-[9px] text-muted-foreground uppercase block">Steel</span>
                      <strong className="text-foreground text-[11px]">{steelKg.toFixed(0)}kg</strong>
                    </div>
                    <div className="bg-muted/40 p-1 rounded">
                      <span className="text-[9px] text-muted-foreground uppercase block">Grade</span>
                      <strong className="text-primary font-bold text-[11px]">{grade}</strong>
                    </div>
                  </div>

                  {/* Bottom: Commercial Base Rate */}
                  <div className="pt-0.5">
                    <div className="flex items-baseline justify-between">
                      <span className="text-[10.5px] text-muted-foreground">Ex-Factory Base Rate:</span>
                      <div className="text-right">
                        <span className="text-sm font-black text-primary">₹{Number(p.price || 15.00).toFixed(2)}</span>
                        <span className="text-[10px] text-muted-foreground ml-0.5">/{p.unit || (isTank ? "L" : "unit")}</span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* =========================================================================
          VIEW RATE ANALYSIS MODAL (Exact Tabular Structure from Image 2)
          ========================================================================= */}
      {rateSelectedProduct && (
        <ViewRateAnalysisModal
          open={rateModalOpen}
          onOpenChange={setRateModalOpen}
          product={rateSelectedProduct}
          onEdit={() => {
            setRateModalOpen(false);
            handleOpenEditProduct(rateSelectedProduct);
          }}
          onOpenConcreteMatrix={() => {
            handleOpenConcreteMatrix(
              rateSelectedProduct.concrete_grade || "M40",
              rateSelectedProduct.volume ?? 1.72
            );
          }}
        />
      )}

      {/* =========================================================================
          CONCRETE INGREDIENT RATE CONTRIBUTION MATRIX MODAL (MATCHING IMAGE 2)
          ========================================================================= */}
      <ConcreteRateContributionMatrixModal
        open={concreteMatrixModalOpen}
        onOpenChange={setConcreteMatrixModalOpen}
        grade={concreteMatrixGrade}
        volumeM3={concreteMatrixVolume}
        rawRates={concreteMatrixRawRates}
        onApplyRate={(calculatedRate) => {
          setTableConcreteRate(calculatedRate.toFixed(2));
          setConcreteMatrixModalOpen(false);
          toast.success(`Updated Concrete Rate to ₹${calculatedRate.toFixed(2)} / m³`);
        }}
        isEditableFromForm={isProductModalOpen}
      />

      {/* =========================================================================
          ADD / EDIT PRODUCT MODAL (With Tabular Rate Analysis from Image 2)
          ========================================================================= */}
      <Dialog open={isProductModalOpen} onOpenChange={setIsProductModalOpen}>
        <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Package className="h-5 w-5 text-primary" />
                <span>{editingProduct ? `Edit Product — ${editingProduct.name}` : "Add Standard Precast Product"}</span>
              </div>
              <Badge variant="outline" className="font-mono text-xs">{formCode}</Badge>
            </DialogTitle>
          </DialogHeader>

          <Tabs value={modalTab} onValueChange={(v) => setModalTab(v as any)} className="space-y-4 pt-1">
            <TabsList className="grid grid-cols-2 w-full">
              <TabsTrigger value="SPECS" className="text-xs font-semibold">1. Product Specs & Dimensions</TabsTrigger>
              <TabsTrigger value="RATE_ANALYSIS" className="text-xs font-semibold">2. Rate Analysis (Cost Table)</TabsTrigger>
            </TabsList>

            {/* TAB 1: TECHNICAL SPECS */}
            <TabsContent value="SPECS" className="space-y-4">
              <div className="grid md:grid-cols-2 gap-4">
                <div>
                  <Label className="text-xs font-semibold">Product Code</Label>
                  <Input value={formCode} onChange={(e) => setFormCode(e.target.value)} className="mt-1 font-mono font-bold" />
                </div>
                <div>
                  <Label className="text-xs font-semibold">Product Name *</Label>
                  <Input value={formName} onChange={(e) => setFormName(e.target.value)} className="mt-1 font-medium" />
                </div>

                <div>
                  <Label className="text-xs font-semibold">Category</Label>
                  <Select value={formCategory} onValueChange={(v: any) => handleCategoryChange(v)}>
                    <SelectTrigger className="mt-1 bg-background font-semibold"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Tanks">Water Tanks (Tanks)</SelectItem>
                      <SelectItem value="Drains">U-Drains & Box Culverts</SelectItem>
                      <SelectItem value="Compound Walls">Precast Compound Walls</SelectItem>
                      <SelectItem value="Modular Rooms">Modular Units & Rooms</SelectItem>
                      <SelectItem value="Toilets">Precast Toilets</SelectItem>
                      <SelectItem value="Ducts">Ducts & Cable Trench</SelectItem>
                      <SelectItem value="Chambers">Inspection Chambers</SelectItem>
                      <SelectItem value="Custom">Custom Scope</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* DEDICATED WATER TANK PRESETS & PARAMETERS */}
                {formCategory === "Tanks" && (
                  <div className="md:col-span-2 p-3 bg-sky-500/10 rounded-lg border border-sky-500/30 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-bold text-sky-900 dark:text-sky-200 uppercase tracking-wide">
                        <Droplets className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                        <span>Standard Tank Presets (Table Inner Dimensions & Duty Types)</span>
                      </div>
                      <span className="text-[10px] text-muted-foreground">Click a standard capacity to auto-fill</span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {STANDARD_TANK_OPTIONS.filter((t) => t.capacityLabel !== "Custom Tank").map((opt) => (
                        <Button
                          key={opt.capacityLabel}
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            const std = getStandardTankDetails(opt.capacityLabel);
                            if (std) {
                              setFormName(`${opt.capacityLabel} Tank`);
                              setFormCapacityLitres(String(std.capacityLitres));
                              setFormDimensions(std.dimensions);
                              setFormLoadRating(std.dutyType);
                              setFormVolume(String(std.volume));
                              setFormSteelWeight(String(std.steelWeight));
                              setFormWeight(std.weight);
                              setFormDescription(opt.defaultDescription);
                              setTableCapacityOfTank(String(std.capacityLitres));
                              setTableConcreteQty(String(std.volume));
                              setTableSteelQty(String(Math.round(std.steelWeight * 1000 * 100) / 100));
                              setTableSteelLabourQty(String(Math.round(std.steelWeight * 1000 * 100) / 100));
                            }
                          }}
                          className={`h-7 px-2.5 text-xs font-semibold ${
                            formCapacityLitres === String(opt.capacityLitres)
                              ? "bg-sky-600 text-white border-sky-600 hover:bg-sky-700"
                              : "bg-background hover:bg-sky-50 dark:hover:bg-sky-950/40 text-foreground"
                          }`}
                        >
                          {opt.capacityLabel}
                          <span className="ml-1 text-[10px] font-normal opacity-80">({opt.dimensions.replace(" (Inner)", "")})</span>
                        </Button>
                      ))}
                    </div>
                  </div>
                )}

                {/* DEDICATED COMPOUND WALL PARAMETERS (IMAGE 1) */}
                {formCategory === "Compound Walls" && (
                  <div className="md:col-span-2 p-3 bg-amber-500/10 rounded-lg border border-amber-500/30 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200 uppercase tracking-wide">
                      <Building className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                      <span>Compound Wall Technical Parameters</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                      <div>
                        <Label className="text-[11px] font-semibold text-foreground">Panel Length</Label>
                        <Input
                          value={formCwPanelLength}
                          onChange={(e) => updateCwDimensions(e.target.value, formCwPanelHeight, formCwPanelThickness, formCwPostHeight, formCwPostSize)}
                          className="mt-1 h-8 text-xs font-medium bg-background"
                          placeholder="2.0 m"
                        />
                      </div>
                      <div>
                        <Label className="text-[11px] font-semibold text-foreground">Panel Height</Label>
                        <Input
                          value={formCwPanelHeight}
                          onChange={(e) => updateCwDimensions(formCwPanelLength, e.target.value, formCwPanelThickness, formCwPostHeight, formCwPostSize)}
                          className="mt-1 h-8 text-xs font-medium bg-background"
                          placeholder="1.5 m"
                        />
                      </div>
                      <div>
                        <Label className="text-[11px] font-semibold text-foreground">Panel Thickness</Label>
                        <Input
                          value={formCwPanelThickness}
                          onChange={(e) => updateCwDimensions(formCwPanelLength, formCwPanelHeight, e.target.value, formCwPostHeight, formCwPostSize)}
                          className="mt-1 h-8 text-xs font-medium bg-background"
                          placeholder="75 mm"
                        />
                      </div>
                      <div>
                        <Label className="text-[11px] font-semibold text-foreground">Post Height</Label>
                        <Input
                          value={formCwPostHeight}
                          onChange={(e) => updateCwDimensions(formCwPanelLength, formCwPanelHeight, formCwPanelThickness, e.target.value, formCwPostSize)}
                          className="mt-1 h-8 text-xs font-medium bg-background"
                          placeholder="2.1 m"
                        />
                      </div>
                      <div>
                        <Label className="text-[11px] font-semibold text-foreground">Post Size</Label>
                        <Input
                          value={formCwPostSize}
                          onChange={(e) => updateCwDimensions(formCwPanelLength, formCwPanelHeight, formCwPanelThickness, formCwPostHeight, e.target.value)}
                          className="mt-1 h-8 text-xs font-medium bg-background"
                          placeholder="125 × 125 mm"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* DEDICATED DRAIN PARAMETERS (IMAGE 2) */}
                {formCategory === "Drains" && (
                  <div className="md:col-span-2 p-3 bg-emerald-500/10 rounded-lg border border-emerald-500/30 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-emerald-900 dark:text-emerald-200 uppercase tracking-wide">
                      <Box className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      <span>Drain Technical Parameters</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <Label className="text-[11px] font-semibold text-foreground">Internal Width</Label>
                        <Input
                          value={formDrainInternalWidth}
                          onChange={(e) => updateDrainDimensions(e.target.value, formDrainInternalDepth, formDrainWallThickness, formDrainLength)}
                          className="mt-1 h-8 text-xs font-medium bg-background"
                          placeholder="300 mm"
                        />
                      </div>
                      <div>
                        <Label className="text-[11px] font-semibold text-foreground">Internal Depth</Label>
                        <Input
                          value={formDrainInternalDepth}
                          onChange={(e) => updateDrainDimensions(formDrainInternalWidth, e.target.value, formDrainWallThickness, formDrainLength)}
                          className="mt-1 h-8 text-xs font-medium bg-background"
                          placeholder="300 mm"
                        />
                      </div>
                      <div>
                        <Label className="text-[11px] font-semibold text-foreground">Wall Thickness</Label>
                        <Input
                          value={formDrainWallThickness}
                          onChange={(e) => updateDrainDimensions(formDrainInternalWidth, formDrainInternalDepth, e.target.value, formDrainLength)}
                          className="mt-1 h-8 text-xs font-medium bg-background"
                          placeholder="50 mm"
                        />
                      </div>
                      <div>
                        <Label className="text-[11px] font-semibold text-foreground">Length</Label>
                        <Input
                          value={formDrainLength}
                          onChange={(e) => updateDrainDimensions(formDrainInternalWidth, formDrainInternalDepth, formDrainWallThickness, e.target.value)}
                          className="mt-1 h-8 text-xs font-medium bg-background"
                          placeholder="1.0 m"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <Label className="text-xs font-semibold">Dimensions (Length x Width x Height)</Label>
                  <Input value={formDimensions} onChange={(e) => setFormDimensions(e.target.value)} className="mt-1" />
                </div>

                <div>
                  <Label className="text-xs font-semibold">Concrete Grade</Label>
                  <Select
                    value={formConcreteGrade}
                    onValueChange={(g) => {
                      setFormConcreteGrade(g);
                      setConcreteMatrixGrade(g);
                    }}
                  >
                    <SelectTrigger className="mt-1 bg-background font-medium"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {["M30", "M35", "M40", "M45", "M50", "M60"].map((g) => (
                        <SelectItem key={g} value={g}>{g} Grade</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-xs font-semibold">Unit of Measure (UOM)</Label>
                  <Input value={formUnit} onChange={(e) => setFormUnit(e.target.value)} className="mt-1" />
                </div>

                <div>
                  <Label className="text-xs font-semibold">Concrete Volume (m³)</Label>
                  <Input type="number" step="0.01" value={formVolume} onChange={(e) => handleVolumeChange(e.target.value)} className="mt-1 font-semibold" />
                </div>

                <div>
                  <Label className="text-xs font-semibold">Rebar Steel Weight (MT)</Label>
                  <Input type="number" step="0.001" value={formSteelWeight} onChange={(e) => handleSteelWeightChange(e.target.value)} className="mt-1 font-semibold" />
                </div>

                {formCategory === "Tanks" && (
                  <div>
                    <Label className="text-xs font-semibold">Water Tank Capacity (Litres)</Label>
                    <Input type="number" value={formCapacityLitres} onChange={(e) => handleCapacityChange(e.target.value)} className="mt-1 font-semibold text-blue-600 dark:text-blue-400" />
                  </div>
                )}

                <div>
                  <Label className="text-xs font-semibold">Ex-Factory Selling Rate (₹ / {formUnit})</Label>
                  <Input type="number" step="0.01" value={formRate} onChange={(e) => handleQuoteBasicRateChange(e.target.value)} className="mt-1 font-bold text-primary" />
                </div>

                <div className="md:col-span-2">
                  <Label className="text-xs font-semibold">Technical Specifications & Description</Label>
                  <Textarea rows={2} value={formDescription} onChange={(e) => setFormDescription(e.target.value)} className="mt-1" />
                </div>
              </div>
            </TabsContent>

            {/* TAB 2: RATE ANALYSIS (EXCEL TABLE FROM IMAGE 2) */}
            <TabsContent value="RATE_ANALYSIS" className="space-y-4">
              <div className="border border-border rounded-lg bg-card overflow-hidden shadow-sm">
                <Table className="border-collapse">
                  <TableHeader>
                    <TableRow className="bg-muted/80 border-b border-border">
                      <TableHead className="w-[35%] text-xs font-bold text-foreground">Item Description</TableHead>
                      <TableHead className="w-[20%] text-right text-xs font-bold text-foreground">Quantity / Vol</TableHead>
                      <TableHead className="w-[20%] text-right text-xs font-bold text-foreground">Unit Rate (₹)</TableHead>
                      <TableHead className="w-[25%] text-right text-xs font-bold text-foreground">Total Cost (₹)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="text-xs font-sans">
                    {/* Row 1: Concrete */}
                    <TableRow className="hover:bg-muted/30">
                      <TableCell className="font-semibold text-foreground py-2">
                        <div className="flex items-center justify-between gap-1.5">
                          <span>Concrete</span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-6 px-1.5 text-[10px] gap-1 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900"
                            onClick={() => handleOpenConcreteMatrix(formConcreteGrade, parseFloat(formVolume) || 1.72)}
                            title="View Concrete Design Mix Rate Contribution Matrix (₹/m³)"
                          >
                            <Eye className="h-3 w-3" />
                            <span>Mix Details</span>
                          </Button>
                        </div>
                      </TableCell>
                      <TableCell className="text-right py-2">
                        <Input
                          type="number"
                          step="0.01"
                          className="h-8 text-right font-mono text-xs w-28 ml-auto"
                          value={tableConcreteQty}
                          onChange={(e) => setTableConcreteQty(e.target.value)}
                        />
                      </TableCell>
                      <TableCell className="text-right py-2">
                        <Input
                          type="number"
                          step="1"
                          className="h-8 text-right font-mono text-xs w-28 ml-auto"
                          value={tableConcreteRate}
                          onChange={(e) => setTableConcreteRate(e.target.value)}
                        />
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold py-2">
                        {fmtINR((parseFloat(tableConcreteQty) || 0) * (parseFloat(tableConcreteRate) || 0))}
                      </TableCell>
                    </TableRow>

                    {/* Row 2: Steel */}
                    <TableRow className="hover:bg-muted/30">
                      <TableCell className="font-semibold text-foreground py-2">Steel</TableCell>
                      <TableCell className="text-right py-2">
                        <Input
                          type="number"
                          step="0.01"
                          className="h-8 text-right font-mono text-xs w-28 ml-auto"
                          value={tableSteelQty}
                          onChange={(e) => setTableSteelQty(e.target.value)}
                        />
                      </TableCell>
                      <TableCell className="text-right py-2">
                        <Input
                          type="number"
                          step="0.1"
                          className="h-8 text-right font-mono text-xs w-28 ml-auto"
                          value={tableSteelRate}
                          onChange={(e) => setTableSteelRate(e.target.value)}
                        />
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold py-2">
                        {fmtINR((parseFloat(tableSteelQty) || 0) * (parseFloat(tableSteelRate) || 0))}
                      </TableCell>
                    </TableRow>

                    {/* Row 3: Steel Labour */}
                    <TableRow className="hover:bg-muted/30">
                      <TableCell className="font-semibold text-foreground py-2">Steel Labour</TableCell>
                      <TableCell className="text-right py-2">
                        <Input
                          type="number"
                          step="0.01"
                          className="h-8 text-right font-mono text-xs w-28 ml-auto"
                          value={tableSteelLabourQty}
                          onChange={(e) => setTableSteelLabourQty(e.target.value)}
                        />
                      </TableCell>
                      <TableCell className="text-right py-2">
                        <Input
                          type="number"
                          step="0.1"
                          className="h-8 text-right font-mono text-xs w-28 ml-auto"
                          value={tableSteelLabourRate}
                          onChange={(e) => setTableSteelLabourRate(e.target.value)}
                        />
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold py-2">
                        {fmtINR((parseFloat(tableSteelLabourQty) || 0) * (parseFloat(tableSteelLabourRate) || 0))}
                      </TableCell>
                    </TableRow>

                    {/* Row 4: Consumable */}
                    <TableRow className="hover:bg-muted/30">
                      <TableCell className="font-semibold text-foreground py-2">Consumable</TableCell>
                      <TableCell className="text-right py-2">
                        <Input
                          type="number"
                          step="0.01"
                          className="h-8 text-right font-mono text-xs w-28 ml-auto"
                          value={tableConsumableQty}
                          onChange={(e) => setTableConsumableQty(e.target.value)}
                        />
                      </TableCell>
                      <TableCell className="text-right py-2">
                        <Input
                          type="number"
                          step="1"
                          className="h-8 text-right font-mono text-xs w-28 ml-auto"
                          value={tableConsumableRate}
                          onChange={(e) => setTableConsumableRate(e.target.value)}
                        />
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold py-2">
                        {fmtINR((parseFloat(tableConsumableQty) || 0) * (parseFloat(tableConsumableRate) || 0))}
                      </TableCell>
                    </TableRow>

                    {/* Row 5: Plant Machiners */}
                    <TableRow className="hover:bg-muted/30">
                      <TableCell className="font-semibold text-foreground py-2">Plant Machiners</TableCell>
                      <TableCell className="text-right py-2">
                        <Input
                          type="number"
                          step="0.01"
                          className="h-8 text-right font-mono text-xs w-28 ml-auto"
                          value={tablePlantMachineryQty}
                          onChange={(e) => setTablePlantMachineryQty(e.target.value)}
                        />
                      </TableCell>
                      <TableCell className="text-right py-2">
                        <Input
                          type="number"
                          step="1"
                          className="h-8 text-right font-mono text-xs w-28 ml-auto"
                          value={tablePlantMachineryRate}
                          onChange={(e) => setTablePlantMachineryRate(e.target.value)}
                        />
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold py-2">
                        {fmtINR((parseFloat(tablePlantMachineryQty) || 0) * (parseFloat(tablePlantMachineryRate) || 0))}
                      </TableCell>
                    </TableRow>

                    {/* Row 6: Over Heads */}
                    <TableRow className="hover:bg-muted/30">
                      <TableCell className="font-semibold text-foreground py-2">Over Heads</TableCell>
                      <TableCell className="text-right py-2">
                        <Input
                          type="number"
                          step="0.01"
                          className="h-8 text-right font-mono text-xs w-28 ml-auto"
                          value={tableOverheadsQty}
                          onChange={(e) => setTableOverheadsQty(e.target.value)}
                        />
                      </TableCell>
                      <TableCell className="text-right py-2">
                        <Input
                          type="number"
                          step="1"
                          className="h-8 text-right font-mono text-xs w-28 ml-auto"
                          value={tableOverheadsRate}
                          onChange={(e) => setTableOverheadsRate(e.target.value)}
                        />
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold py-2">
                        {fmtINR((parseFloat(tableOverheadsQty) || 0) * (parseFloat(tableOverheadsRate) || 0))}
                      </TableCell>
                    </TableRow>

                    {/* Row 7: Mould */}
                    <TableRow className="hover:bg-muted/30">
                      <TableCell className="font-semibold text-foreground py-2">Mould</TableCell>
                      <TableCell className="text-right py-2">
                        <Input
                          type="number"
                          step="1"
                          className="h-8 text-right font-mono text-xs w-28 ml-auto"
                          value={tableMouldQty}
                          onChange={(e) => setTableMouldQty(e.target.value)}
                        />
                      </TableCell>
                      <TableCell className="text-right py-2">
                        <Input
                          type="number"
                          step="1"
                          className="h-8 text-right font-mono text-xs w-28 ml-auto"
                          value={tableMouldRate}
                          onChange={(e) => setTableMouldRate(e.target.value)}
                        />
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold py-2">
                        {fmtINR((parseFloat(tableMouldQty) || 0) * (parseFloat(tableMouldRate) || 0))}
                      </TableCell>
                    </TableRow>

                    {/* Row 8: Painting */}
                    <TableRow className="hover:bg-muted/30">
                      <TableCell className="font-semibold text-foreground py-2">Painting</TableCell>
                      <TableCell className="text-right py-2">
                        <Input
                          type="number"
                          step="1"
                          className="h-8 text-right font-mono text-xs w-28 ml-auto"
                          value={tablePaintingQty}
                          onChange={(e) => setTablePaintingQty(e.target.value)}
                        />
                      </TableCell>
                      <TableCell className="text-right py-2">
                        <Input
                          type="number"
                          step="1"
                          className="h-8 text-right font-mono text-xs w-28 ml-auto"
                          value={tablePaintingRate}
                          onChange={(e) => setTablePaintingRate(e.target.value)}
                        />
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold py-2">
                        {fmtINR((parseFloat(tablePaintingQty) || 0) * (parseFloat(tablePaintingRate) || 0))}
                      </TableCell>
                    </TableRow>

                    {/* Row 9: Manhole cover */}
                    <TableRow className="hover:bg-muted/30">
                      <TableCell className="font-semibold text-foreground py-2">Manhole cover</TableCell>
                      <TableCell className="text-right py-2">
                        <Input
                          type="number"
                          step="1"
                          className="h-8 text-right font-mono text-xs w-28 ml-auto"
                          value={tableManholeCoverQty}
                          onChange={(e) => setTableManholeCoverQty(e.target.value)}
                        />
                      </TableCell>
                      <TableCell className="text-right py-2">
                        <Input
                          type="number"
                          step="0.01"
                          className="h-8 text-right font-mono text-xs w-28 ml-auto"
                          value={tableManholeCoverRate}
                          onChange={(e) => setTableManholeCoverRate(e.target.value)}
                        />
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold py-2">
                        {fmtINR((parseFloat(tableManholeCoverQty) || 0) * (parseFloat(tableManholeCoverRate) || 0))}
                      </TableCell>
                    </TableRow>

                    {/* Subtotal / Total Cost Row */}
                    <TableRow className="border-t-2 border-border font-bold bg-muted/40">
                      <TableCell colSpan={3} className="text-right py-2 font-bold uppercase">
                        Total Production Cost (₹)
                      </TableCell>
                      <TableCell className="text-right font-mono font-bold text-sm text-foreground py-2">
                        {fmtINR(editRateCalculation.totalCost)}
                      </TableCell>
                    </TableRow>

                    {/* Capacity of tank Row */}
                    <TableRow className="border-t border-border">
                      <TableCell className="font-bold text-foreground py-2">Capacity of tank (Litres / Units)</TableCell>
                      <TableCell className="text-right py-2" colSpan={2}>
                        <Input
                          type="number"
                          step="1"
                          className="h-8 text-right font-mono font-bold text-xs w-36 ml-auto text-blue-600"
                          value={tableCapacityOfTank}
                          onChange={(e) => {
                            setTableCapacityOfTank(e.target.value);
                            setFormCapacityLitres(e.target.value);
                          }}
                        />
                      </TableCell>
                      <TableCell className="text-right font-mono font-bold py-2 text-blue-600">
                        {Number(tableCapacityOfTank).toLocaleString()}
                      </TableCell>
                    </TableRow>

                    {/* Production Rate / ltr (HIGHLIGHTED IN YELLOW AS IN IMAGE 2) */}
                    <TableRow className="bg-[#FFF59D] dark:bg-yellow-950/80 font-black border-y-2 border-yellow-400 text-black dark:text-yellow-200">
                      <TableCell className="font-black py-2.5 text-xs uppercase tracking-wide">
                        Production Rate / ltr
                      </TableCell>
                      <TableCell colSpan={2} className="text-right py-2.5 text-[11px] text-muted-foreground font-normal">
                        (Total Cost ÷ Capacity)
                      </TableCell>
                      <TableCell className="text-right font-mono font-black text-sm py-2.5">
                        ₹{editRateCalculation.productionRatePerLtr.toFixed(2)}
                      </TableCell>
                    </TableRow>

                    {/* Quote Basic Rate Row */}
                    <TableRow className="hover:bg-muted/30">
                      <TableCell className="font-bold text-foreground py-2">Quote Basic Rate</TableCell>
                      <TableCell className="text-right py-2" colSpan={2}>
                        <Input
                          type="number"
                          step="0.01"
                          className="h-8 text-right font-mono font-bold text-xs w-36 ml-auto text-primary"
                          value={tableQuoteBasicRate}
                          onChange={(e) => {
                            setTableQuoteBasicRate(e.target.value);
                            setFormRate(e.target.value);
                          }}
                        />
                      </TableCell>
                      <TableCell className="text-right font-mono font-bold py-2 text-primary">
                        ₹{Number(tableQuoteBasicRate).toFixed(2)}
                      </TableCell>
                    </TableRow>

                    {/* Margin Rate / ltr (HIGHLIGHTED IN YELLOW AS IN IMAGE 2) */}
                    <TableRow className="bg-[#FFF59D] dark:bg-yellow-950/80 font-black border-y-2 border-yellow-400 text-black dark:text-yellow-200">
                      <TableCell className="font-black py-2.5 text-xs uppercase tracking-wide">
                        Margin Rate / ltr
                      </TableCell>
                      <TableCell colSpan={2} className="text-right py-2.5 text-[11px] text-muted-foreground font-normal">
                        (Quote Basic Rate − Production Rate)
                      </TableCell>
                      <TableCell className="text-right font-mono font-black text-sm py-2.5">
                        ₹{editRateCalculation.marginRatePerLtr.toFixed(2)}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            </TabsContent>
          </Tabs>

          <DialogFooter className="gap-2 sm:gap-0 mt-4 border-t border-border pt-3">
            <Button variant="outline" onClick={() => setIsProductModalOpen(false)}>Cancel</Button>
            <Button onClick={handleSaveProduct} className="bg-primary text-primary-foreground font-semibold gap-1.5">
              <Save className="h-4 w-4" /> Save Product & Rate Analysis
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ==============================================================================
// VIEW RATE ANALYSIS BREAKDOWN MODAL (Exact Tabular Structure as Image 2)
// ==============================================================================
interface ViewRateAnalysisModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: StandardProduct;
  onEdit: () => void;
  onOpenConcreteMatrix: () => void;
}

function ViewRateAnalysisModal({ open, onOpenChange, product, onEdit, onOpenConcreteMatrix }: ViewRateAnalysisModalProps) {
  if (!product) return null;

  const vol = product.volume ?? product.specs?.volume ?? 2.42;
  const steelKg = getProductSteelKg(product) || 303; // kg (product steel_weight is MT)
  const capLitres = product.capacity_litres || (product.category === "Tanks" ? 6000 : 1);
  const basicRate = product.price || 15.00;

  const tb = product.table_rate_breakdown || product.specs?.table_rate_breakdown;
  const breakdown = calculateTableRateBreakdown(tb, {
    volume: vol,
    steelWeight: steelKg,
    capacity: capLitres,
    rate: basicRate,
    unit: product.unit,
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calculator className="h-5 w-5 text-primary" />
              <span>Rate Analysis — {product.name}</span>
            </div>
            <Badge variant="outline" className="font-mono text-xs">{product.code}</Badge>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          {/* Engineering Quick Bar */}
          <div className="grid grid-cols-3 gap-2 text-center text-xs p-2.5 bg-muted/40 rounded-lg border border-border">
            <div>
              <span className="text-[10px] text-muted-foreground uppercase block">Volume</span>
              <strong className="text-foreground">{vol.toFixed(2)} m³</strong>
            </div>
            <div>
              <span className="text-[10px] text-muted-foreground uppercase block">Rebar Steel</span>
              <strong className="text-foreground">{steelKg.toFixed(0)} kg</strong>
            </div>
            <div>
              <span className="text-[10px] text-muted-foreground uppercase block">Grade</span>
              <strong className="text-primary">{product.concrete_grade || "M40"}</strong>
            </div>
          </div>

          {/* DEDICATED COMPOUND WALL PARAMETERS (IMAGE 1) */}
          {(product.category === "Compound Walls" || product.specs?.panelLength) && (
            <div className="bg-card border border-border/80 rounded-lg overflow-hidden shadow-sm">
              <div className="bg-amber-500/10 px-3 py-2 border-b border-amber-500/20 flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900 dark:text-amber-300">
                  <Building className="h-3.5 w-3.5 text-amber-600" />
                  <span>Technical Parameters (Compound Wall)</span>
                </div>
                <Badge variant="outline" className="text-[10px] bg-background text-amber-800 dark:text-amber-200">
                  Prestressed Element
                </Badge>
              </div>
              <Table className="border-collapse">
                <TableBody className="text-xs">
                  <TableRow className="hover:bg-muted/20 border-b border-border/50">
                    <TableCell className="font-semibold text-foreground py-2 w-1/2">Panel Length</TableCell>
                    <TableCell className="text-right font-mono font-medium py-2">{product.specs?.panelLength || "2.0 m"}</TableCell>
                  </TableRow>
                  <TableRow className="hover:bg-muted/20 border-b border-border/50">
                    <TableCell className="font-semibold text-foreground py-2">Panel Height</TableCell>
                    <TableCell className="text-right font-mono font-medium py-2">{product.specs?.panelHeight || "1.5 m"}</TableCell>
                  </TableRow>
                  <TableRow className="hover:bg-muted/20 border-b border-border/50">
                    <TableCell className="font-semibold text-foreground py-2">Panel Thickness</TableCell>
                    <TableCell className="text-right font-mono font-medium py-2">{product.specs?.panelThickness || "75 mm"}</TableCell>
                  </TableRow>
                  <TableRow className="hover:bg-muted/20 border-b border-border/50">
                    <TableCell className="font-semibold text-foreground py-2">Post Height</TableCell>
                    <TableCell className="text-right font-mono font-medium py-2">{product.specs?.postHeight || "2.1 m"}</TableCell>
                  </TableRow>
                  <TableRow className="hover:bg-muted/20">
                    <TableCell className="font-semibold text-foreground py-2">Post Size</TableCell>
                    <TableCell className="text-right font-mono font-medium py-2">{product.specs?.postSize || "125 × 125 mm"}</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          )}

          {/* DEDICATED DRAIN PARAMETERS (IMAGE 2) */}
          {(product.category === "Drains" || product.specs?.internalWidth) && (
            <div className="bg-card border border-border/80 rounded-lg overflow-hidden shadow-sm">
              <div className="bg-emerald-500/10 px-3 py-2 border-b border-emerald-500/20 flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-300">
                  <Box className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Technical Parameters (Drain)</span>
                </div>
                <Badge variant="outline" className="text-[10px] bg-background text-emerald-800 dark:text-emerald-200">
                  Stormwater Channel
                </Badge>
              </div>
              <Table className="border-collapse">
                <TableBody className="text-xs">
                  <TableRow className="hover:bg-muted/20 border-b border-border/50">
                    <TableCell className="font-semibold text-foreground py-2 w-1/2">Internal Width</TableCell>
                    <TableCell className="text-right font-mono font-medium py-2">{product.specs?.internalWidth || "300 mm"}</TableCell>
                  </TableRow>
                  <TableRow className="hover:bg-muted/20 border-b border-border/50">
                    <TableCell className="font-semibold text-foreground py-2">Internal Depth</TableCell>
                    <TableCell className="text-right font-mono font-medium py-2">{product.specs?.internalDepth || "300 mm"}</TableCell>
                  </TableRow>
                  <TableRow className="hover:bg-muted/20 border-b border-border/50">
                    <TableCell className="font-semibold text-foreground py-2">Wall Thickness</TableCell>
                    <TableCell className="text-right font-mono font-medium py-2">{product.specs?.wallThickness || "50 mm"}</TableCell>
                  </TableRow>
                  <TableRow className="hover:bg-muted/20">
                    <TableCell className="font-semibold text-foreground py-2">Length</TableCell>
                    <TableCell className="text-right font-mono font-medium py-2">{product.specs?.length || "1.0 m"}</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          )}

          {/* EXACT TABLE AS SHOWN IN IMAGE 2 */}
          <div className="border border-border rounded-lg bg-card overflow-hidden shadow-sm">
            <Table className="border-collapse">
              <TableHeader>
                <TableRow className="bg-muted/80 border-b border-border">
                  <TableHead className="w-[35%] text-xs font-bold text-foreground">Item Description</TableHead>
                  <TableHead className="w-[20%] text-right text-xs font-bold text-foreground">Quantity</TableHead>
                  <TableHead className="w-[20%] text-right text-xs font-bold text-foreground">Unit Rate (₹)</TableHead>
                  <TableHead className="w-[25%] text-right text-xs font-bold text-foreground">Total Cost (₹)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="text-xs font-sans">
                {breakdown.rows.map((row, idx) => (
                  <TableRow key={idx} className="hover:bg-muted/30">
                    <TableCell className="font-semibold text-foreground py-2">
                      {row.item === "Concrete" ? (
                        <div className="flex items-center justify-between gap-1.5">
                          <span>Concrete</span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-6 px-1.5 text-[10px] gap-1 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900 font-semibold"
                            onClick={onOpenConcreteMatrix}
                            title="View Detailed Concrete Design Mix Rate Contribution Matrix (₹/m³)"
                          >
                            <Eye className="h-3 w-3" />
                            <span>Mix Details</span>
                          </Button>
                        </div>
                      ) : (
                        row.item
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono py-2">{row.qty.toFixed(2)}</TableCell>
                    <TableCell className="text-right font-mono text-muted-foreground py-2">{row.rate.toFixed(2)}</TableCell>
                    <TableCell className="text-right font-mono font-semibold text-foreground py-2">{fmtINR(row.amount)}</TableCell>
                  </TableRow>
                ))}

                {/* Subtotal / Total Cost Row */}
                <TableRow className="border-t-2 border-border font-bold bg-muted/40">
                  <TableCell colSpan={3} className="text-right py-2 font-bold uppercase">
                    Total Production Cost (₹)
                  </TableCell>
                  <TableCell className="text-right font-mono font-bold text-sm text-foreground py-2">
                    {fmtINR(breakdown.totalCost)}
                  </TableCell>
                </TableRow>

                {/* Capacity of tank Row */}
                <TableRow className="border-t border-border">
                  <TableCell className="font-bold text-foreground py-2">Capacity of tank</TableCell>
                  <TableCell colSpan={2}></TableCell>
                  <TableCell className="text-right font-mono font-bold py-2 text-blue-600">
                    {breakdown.capacityOfTank.toLocaleString()}
                  </TableCell>
                </TableRow>

                {/* Production Rate / ltr (YELLOW HIGHLIGHT) */}
                <TableRow className="bg-[#FFF59D] dark:bg-yellow-950/80 font-black border-y-2 border-yellow-400 text-black dark:text-yellow-200">
                  <TableCell className="font-black py-2.5 text-xs uppercase tracking-wide">
                    Production Rate / ltr
                  </TableCell>
                  <TableCell colSpan={2}></TableCell>
                  <TableCell className="text-right font-mono font-black text-sm py-2.5">
                    {breakdown.productionRatePerLtr.toFixed(2)}
                  </TableCell>
                </TableRow>

                {/* Quote Basic Rate Row */}
                <TableRow className="hover:bg-muted/30">
                  <TableCell className="font-bold text-foreground py-2">Quote Basic Rate</TableCell>
                  <TableCell colSpan={2}></TableCell>
                  <TableCell className="text-right font-mono font-bold py-2 text-primary">
                    {breakdown.quoteBasicRate.toFixed(2)}
                  </TableCell>
                </TableRow>

                {/* Margin Rate / ltr (YELLOW HIGHLIGHT) */}
                <TableRow className="bg-[#FFF59D] dark:bg-yellow-950/80 font-black border-y-2 border-yellow-400 text-black dark:text-yellow-200">
                  <TableCell className="font-black py-2.5 text-xs uppercase tracking-wide">
                    Margin Rate / ltr
                  </TableCell>
                  <TableCell colSpan={2}></TableCell>
                  <TableCell className="text-right font-mono font-black text-sm py-2.5">
                    {breakdown.marginRatePerLtr.toFixed(2)}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0 mt-3 border-t border-border pt-3">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          <Button onClick={onEdit} className="gap-1.5 bg-primary text-primary-foreground font-semibold">
            <Pencil className="h-3.5 w-3.5" /> Edit Rate Analysis
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ==============================================================================
// CONCRETE DESIGN MIX INGREDIENT RATE CONTRIBUTION MATRIX (EXACTLY AS IMAGE 2)
// ==============================================================================
interface ConcreteRateContributionMatrixModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  grade: string;
  volumeM3: number;
  rawRates?: Partial<ProductRawMaterialRates>;
  onApplyRate?: (rate: number) => void;
  isEditableFromForm?: boolean;
}

function ConcreteRateContributionMatrixModal({
  open,
  onOpenChange,
  grade = "M40",
  volumeM3 = 1.72,
  rawRates,
  onApplyRate,
  isEditableFromForm = false,
}: ConcreteRateContributionMatrixModalProps) {
  const [selectedGrade, setSelectedGrade] = useState(grade);

  useEffect(() => {
    setSelectedGrade(grade);
  }, [grade, open]);

  const matrixResult: ConcreteRateMatrixResult = useMemo(() => {
    return calculateConcreteRateMatrix(selectedGrade, rawRates, volumeM3);
  }, [selectedGrade, rawRates, volumeM3]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Droplets className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
              <span className="font-mono text-sm tracking-wider uppercase">
                INGREDIENT RATE CONTRIBUTION MATRIX (₹/M³)
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Label className="text-xs text-muted-foreground">Grade:</Label>
              <Select value={selectedGrade} onValueChange={setSelectedGrade}>
                <SelectTrigger className="h-7 w-24 text-xs font-bold bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["M30", "M35", "M40", "M45", "M50", "M60"].map((g) => (
                    <SelectItem key={g} value={g} className="text-xs font-medium">
                      {g}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 pt-1">
          {/* Engineering Reference Banner */}
          <div className="flex items-center justify-between px-3 py-2 bg-muted/40 rounded-lg border border-border text-xs">
            <span className="text-muted-foreground">
              IS Design Mix Proportions · Concrete Grade: <strong className="text-foreground">{selectedGrade}</strong>
            </span>
            <span className="text-muted-foreground">
              Batch Volume: <strong className="text-foreground">{volumeM3.toFixed(2)} m³</strong>
            </span>
          </div>

          {/* EXACT INGREDIENT RATE CONTRIBUTION TABLE AS SHOWN IN IMAGE 2 */}
          <div className="border border-border rounded-lg bg-card overflow-hidden shadow-sm">
            <Table className="border-collapse font-sans">
              <TableHeader>
                <TableRow className="bg-[#FFFDE7] dark:bg-yellow-950/40 border-b border-border">
                  <TableHead className="w-[38%] text-xs font-black text-amber-900 dark:text-amber-300 uppercase tracking-wider">
                    RAW MATERIAL ITEM
                  </TableHead>
                  <TableHead className="w-[12%] text-center text-xs font-black text-amber-900 dark:text-amber-300 uppercase tracking-wider">
                    UNIT
                  </TableHead>
                  <TableHead className="w-[25%] text-right text-xs font-black text-amber-900 dark:text-amber-300 uppercase tracking-wider">
                    UNIT RATE (₹)
                  </TableHead>
                  <TableHead className="w-[25%] text-right text-xs font-black text-amber-900 dark:text-amber-300 uppercase tracking-wider">
                    {selectedGrade} (₹/M³)
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="text-xs">
                {matrixResult.items.map((item, idx) => (
                  <TableRow key={idx} className="hover:bg-muted/30 border-b border-border/50">
                    <TableCell className="font-semibold text-foreground py-2.5">
                      {item.rawItem}
                    </TableCell>
                    <TableCell className="text-center font-medium text-muted-foreground py-2.5">
                      {item.unit}
                    </TableCell>
                    <TableCell className="text-right font-mono font-bold text-red-600 dark:text-red-400 py-2.5">
                      ₹{item.unitRate.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </TableCell>
                    <TableCell className="text-right font-mono py-2.5">
                      <div className="font-bold text-foreground">
                        ₹{item.costPerM3.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        ({item.consumptionPerM3} {item.unit})
                      </div>
                    </TableCell>
                  </TableRow>
                ))}

                {/* TOTAL CALCULATED CONCRETE RATE ROW (AS SHOWN IN IMAGE 2) */}
                <TableRow className="bg-[#F0F4F8] dark:bg-slate-900 font-black border-t-2 border-border text-foreground">
                  <TableCell colSpan={3} className="py-3 text-xs uppercase font-black tracking-wider">
                    TOTAL CALCULATED CONCRETE RATE (₹/M³)
                  </TableCell>
                  <TableCell className="text-right font-mono font-black text-sm text-foreground py-3 bg-[#FFFDE7] dark:bg-yellow-950/60">
                    ₹{matrixResult.totalRatePerM3.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>

          {/* Element Level Summary */}
          <div className="p-3 bg-muted/30 rounded-lg border border-border/70 flex items-center justify-between text-xs">
            <div>
              <span className="text-muted-foreground block text-[11px]">Total Element Concrete Cost:</span>
              <strong className="text-foreground text-sm font-mono">
                {volumeM3.toFixed(2)} m³ × ₹{matrixResult.totalRatePerM3.toFixed(2)} = {fmtINR(matrixResult.elementTotalConcreteCost)}
              </strong>
            </div>
            <Badge variant="outline" className="text-xs bg-background">
              IS 456 / IS 10262 Design Mix
            </Badge>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0 mt-3 border-t border-border pt-3">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          {onApplyRate && isEditableFromForm && (
            <Button
              onClick={() => onApplyRate(matrixResult.totalRatePerM3)}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold gap-1.5"
            >
              <Check className="h-4 w-4" /> Apply Rate (₹{matrixResult.totalRatePerM3.toFixed(2)}/m³) to Concrete
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default SalesProductLibraryPage;
