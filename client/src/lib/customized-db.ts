import type { Inputs } from "./engine";
import { getProductSteelKg } from "@/lib/steel-units";
import { supabase } from "@/integrations/supabase/client";
import { deleteRevitStandardProduct } from "./product-library";

export type CustomizedItem = {
  id: string;
  productKey: string; // "drain" | "wall" | "tank" | etc.
  name: string;
  drawingNo: string;
  fileName: string;
  fileType: "pdf" | "dwg" | "dxf" | "manual";
  createdAt: string;
  inputs: Inputs;
  customBBS?: string | undefined;
  metrics: {
    concrete: number; // m3
    steel: number; // kg
    weight: number; // t
    dimensions: string;
  };
  features: string[];
  isUserEdited?: boolean;
};

const DB_KEY = "precast:customized_items";

const DEFAULT_CUSTOMIZED_ITEMS: CustomizedItem[] = [
  {
    id: "cust-wall-col-pt-01",
    productKey: "wall",
    name: "Precast PT Column (VME-KALEESUWARI-PHASE-02_TYPE-01)",
    drawingNo: "TYPE-01_PT_COLUMN",
    fileName: "VME-KALEESUWARI-PHASE-02_TYPE-01_PT_COLUMN DRAWING.pdf",
    fileType: "pdf",
    createdAt: new Date().toISOString(),
    inputs: {
      width: 350,
      depth: 450,
      height: 3400,
      thickness: 450,
      grooveWidth: 150,
      grooveDepth: 115,
      socketEmbed: 1150,
      isPT: 1,
      grade: "M50",
      elementType: "column",
      drawingName: "Precast PT Column (VME-KALEESUWARI-PHASE-02_TYPE-01)",
      drawingNo: "TYPE-01_PT_COLUMN",
    },
    metrics: {
      concrete: 0.48,
      steel: 35.8,
      weight: 1.18,
      dimensions: "350 × 450 × 3400 mm",
    },
    features: [
      "350x450mm H-Grooved Precast PT Column Profile (TYPE-01)",
      "150mm Wide × 115mm Deep Continuous Side Grooves for Wall Slabs",
      "4+4 Nos 12.7mm/12.9mm High-Tensile Strands @ 70% UTS (130kN Load)",
      "50mm Edge Distance & 50mm Strand Spacings in Flanges",
      "8ø @ 150mm C/C Closed Rectangular Ties",
      "M50 High Strength Self-Compacting Precast Concrete",
    ],
  },
  {
    id: "cust-wall-col-02",
    productKey: "wall",
    name: "RCC Corner Column Drawing (KAL-02-COL-02)",
    drawingNo: "KAL-02-COL-02",
    fileName: "VME-KALESUWARI-MEDAVAKKAM-PHASE-02-RCC CORNER COLUMN DRAWING.pdf",
    fileType: "pdf",
    createdAt: new Date(Date.now() - 3600000).toISOString(),
    inputs: {
      width: 350,
      depth: 450,
      height: 3400,
      length: 350,
      spacing: 350,
      thickness: 450,
      grooveWidth: 150,
      grooveDepth: 115,
      socketEmbed: 1150,
      topSleeveDia: 75,
      grade: "M50",
      elementType: "column",
      drawingName: "RCC Corner Column Drawing (KAL-02-COL-02)",
      drawingNo: "KAL-02-COL-02",
    },
    metrics: {
      concrete: 0.48,
      steel: 78.4,
      weight: 1.18,
      dimensions: "350 × 450 × 3400 mm",
    },
    features: [
      "350x450mm H-Grooved Precast Corner Column Profile",
      "150mm Wide × 115mm Deep Continuous Side Grooves for HCS Wall Slabs",
      "75mm Top Sleeve Pocket Blockout (400mm depth, 3-holes @ 100mm C/C)",
      "1150mm Base Socket Embedment Zone with 3-ø60 Dowel Sleeves",
      "8-16ø Fe500 Main Rebar + 2-12ø Fe500 Web Longitudinal Bars",
      "8ø @ 150mm C/C Outer Closed Ties + Inner Links (100mm C/C at Socket/Top)",
      "M50 Grade High-Performance Concrete · 40mm Clear Cover",
    ],
  },
  {
    id: "cust-wall-footing-02",
    productKey: "wall",
    name: "Precast Stepped Pocket Footing (KALEESUWARI-PHASE-02)",
    drawingNo: "KAL-02-PF-01",
    fileName: "KALEESUWARI-PHASE-02- POCKET FOOTING.pdf",
    fileType: "pdf",
    createdAt: new Date(Date.now() - 3600000 * 2).toISOString(),
    inputs: {
      baseLength: 2500,
      baseWidth: 1250,
      baseThickness: 200,
      pocketLength: 500,
      pocketWidth: 400,
      pocketDepth: 500,
      pedestalWallT: 150,
      pedestalHeight: 500,
      toeOffset: 1700,
      width: 2500,
      depth: 1250,
      height: 700,
      thickness: 1250,
      grade: "M40",
      drawingName: "Precast Stepped Pocket Footing (KALEESUWARI-PHASE-02)",
      drawingNo: "KAL-02-PF-01",
    },
    metrics: {
      concrete: 0.88,
      steel: 112.5,
      weight: 2.11,
      dimensions: "2500 × 1250 × 700 mm",
    },
    features: [
      "Stepped L-Profile Foundation Pad (2500x1250x200mm base slab)",
      "1700mm Extended Cantilever Boundary Toe Slab",
      "500mm Raised Pedestal Walls (800x700mm footprint, 150mm thick)",
      "500x400x500mm Deep Drop-in Socket Cup for Column Post",
      "Y12 @ 100mm Transverse + Y10 @ 150mm Longitudinal Bottom Mesh",
      "Y12 (7-Nos) + Y10 (3-Nos) Vertical Pedestal U-Starters",
      "Y8 @ 100mm C/C Closed Rectangular Pedestal Links",
      "Concrete Grade M40 · 40mm Clear Cover",
    ],
  },
  {
    id: "cust-wall-rw-weep-01",
    productKey: "wall",
    name: "Precast Retaining Wall with Drainage Weepholes (VME-RW-3000)",
    drawingNo: "VME-KAL-02-RW-01",
    fileName: "VME-RW-3000-WEEPHOLES.pdf",
    fileType: "pdf",
    createdAt: new Date(Date.now() - 3600000 * 3).toISOString(),
    inputs: {
      width: 3000,
      length: 3000,
      spacing: 3000,
      height: 1200,
      thickness: 150,
      grade: "M40",
      isRetaining: 1,
      elementType: "retaining",
      drawingName: "Precast Retaining Wall with Drainage Weepholes (VME-RW-3000)",
      drawingNo: "VME-KAL-02-RW-01",
      customBBS: JSON.stringify([
        { mark: "RW-M1", dia: 12, shape: "M_00", count: 8, length: 2920, notes: "Main flexural rebar across 3m span" },
        { mark: "RW-V1", dia: 10, shape: "M_00", count: 16, length: 1120, notes: "Vertical shear distribution bars" },
        { mark: "RW-WP", dia: 8, shape: "M_T1", count: 6, length: 800, notes: "Weephole collar trim rebar" },
      ]),
    },
    metrics: {
      concrete: 0.54,
      steel: 42.6,
      weight: 1.35,
      dimensions: "3000 × 150 × 1200 mm",
    },
    features: [
      "3000x1200x150mm Precast Earth Retaining Wall Panel with Grooved Tongue Joint",
      "3-Nos Ø75mm Drainage Weepholes @ 1000mm C/C with Geotextile Sump Collar",
      "12ø @ 150mm C/C High-Yield Main Reinforcement (IS 1786 Fe500D)",
      "M40 Self-Compacting Precast Concrete with Waterproofing Admixture",
    ],
  },
  {
    id: "cust-wall-lrw-heavy-01",
    productKey: "wall",
    name: "Precast Heavy L-Shape Retaining Wall (VME-LRW-2400)",
    drawingNo: "VME-KAL-02-LRW-01",
    fileName: "VME-LRW-2400-HEAVY.pdf",
    fileType: "pdf",
    createdAt: new Date(Date.now() - 3600000 * 4).toISOString(),
    inputs: {
      width: 2400,
      length: 2400,
      spacing: 2400,
      height: 1600,
      thickness: 180,
      baseWidth: 800,
      grade: "M40",
      isRetaining: 1,
      elementType: "retaining",
      drawingName: "Precast Heavy L-Shape Retaining Wall (VME-LRW-2400)",
      drawingNo: "VME-KAL-02-LRW-01",
      customBBS: JSON.stringify([
        { mark: "LRW-M1", dia: 16, shape: "M_17A", count: 12, length: 2200, notes: "Main vertical stem cantilever bars with bend into base" },
        { mark: "LRW-B1", dia: 12, shape: "M_00", count: 8, length: 2320, notes: "Base heel/toe longitudinal steel" },
      ]),
    },
    metrics: {
      concrete: 0.86,
      steel: 68.2,
      weight: 2.15,
      dimensions: "2400 × 800 × 1600 mm",
    },
    features: [
      "Monolithic L-Shape Precast Cantilever Retaining Unit (1600mm height)",
      "Integrated 800mm Wide Toe/Heel Stability Footing Slab",
      "T16 Main Cantilever Flexural Bars @ 200mm C/C with L-Dowels",
      "Resists 1.6m Surcharged Earth Load (Rankine Active Soil Pressure)",
    ],
  },
  {
    id: "cust-wall-coping-drip-01",
    productKey: "wall",
    name: "Custom Precast Coping Cap with Drip Groove (VME-CW-6820)",
    drawingNo: "VME-CW-DRIP-01",
    fileName: "VME-CW-6820-DRIP.pdf",
    fileType: "pdf",
    createdAt: new Date(Date.now() - 3600000 * 5).toISOString(),
    inputs: {
      width: 6820,
      length: 6820,
      spacing: 6820,
      height: 150,
      thickness: 300,
      grade: "M30",
      elementType: "coping",
      drawingName: "Custom Precast Coping Cap with Drip Groove (VME-CW-6820)",
      drawingNo: "VME-CW-DRIP-01",
      customBBS: JSON.stringify([
        { mark: "CW-M1", dia: 10, shape: "M_00", count: 2, length: 6740, notes: "Continuous top longitudinal tying bars" },
        { mark: "CW-T1", dia: 8, shape: "M_17", count: 28, length: 420, notes: "Coping U-ties @ 250mm C/C" },
      ]),
    },
    metrics: {
      concrete: 0.31,
      steel: 18.5,
      weight: 0.77,
      dimensions: "6820 × 300 × 150 mm",
    },
    features: [
      "6820mm Precast Coping Cap Beam with Dual Underside 15×15mm Drip Grooves",
      "Sheds Facade Rainwater and Mechanically Locks Column Post Heads",
      "M30 Grade Precast Concrete with Chamfered Top Weather Profile",
    ],
  },
  {
    id: "cust-wall-hcw-socket-01",
    productKey: "wall",
    name: "Prestressed HCS Wall Panel with Lifting Sockets (VME-HCW-6820-L)",
    drawingNo: "VME-HCW-6820-L",
    fileName: "VME-HCW-6820-LIFTING.pdf",
    fileType: "pdf",
    createdAt: new Date(Date.now() - 3600000 * 5.5).toISOString(),
    inputs: {
      width: 6820,
      length: 6820,
      spacing: 6820,
      height: 1200,
      thickness: 120,
      grade: "M40",
      elementType: "panel",
      drawingName: "Prestressed HCS Wall Panel with Lifting Sockets (VME-HCW-6820-L)",
      drawingNo: "VME-HCW-6820-L",
      customBBS: JSON.stringify([
        { mark: "HCW-S1", dia: 10, shape: "M_00", count: 6, length: 6740, notes: "High-tensile prestressing strands @ 130kN" },
        { mark: "HCW-L1", dia: 12, shape: "M_17", count: 2, length: 1200, notes: "Factory lifting loops (2-Point)" },
      ]),
    },
    metrics: {
      concrete: 0.98,
      steel: 38.0,
      weight: 2.45,
      dimensions: "6820 × 120 × 1200 mm",
    },
    features: [
      "6820x1200x120mm Prestressed Hollowcore Wall Panel (VME Medavakkam Spec)",
      "2 Cast-in M24 Threaded Lifting Sockets with Safety Anchorage Ribs",
      "6 Nos 9.5mm High-Tensile Strands @ 130kN UTS (IS 14268 Class 2)",
      "M40 Self-Compacting Precast Concrete with 40mm Tongue-and-Groove Edge",
    ],
  },
  {
    id: "cust-drain-01",
    productKey: "drain",
    name: "Varama Drain 600x450 HD with Cover Slab (VME-PP-DR-030)",
    drawingNo: "VME-PP-DR-030",
    fileName: "Varama Drain 600 X 450 - HD.pdf",
    fileType: "pdf",
    createdAt: new Date(Date.now() - 3600000 * 6).toISOString(),
    inputs: {
      clearWidth: 600,
      clearDepth: 450,
      wallT: 100,
      baseT: 100,
      unitLength: 3000,
      coverT: 150,
      cover: "Yes",
      hasCover: 1,
      width: 800,
      depth: 550,
      height: 550,
      grade: "M40",
      drawingName: "Varama Drain 600x450 HD with Cover Slab (VME-PP-DR-030)",
      drawingNo: "VME-PP-DR-030",
    },
    metrics: {
      concrete: 0.83,
      steel: 68.5,
      weight: 2.0,
      dimensions: "800 × 550 × 3000 mm",
    },
    features: [
      "600x450mm Internal Clear Waterway (800x550mm Outer Envelope)",
      "100mm High Strength Monolithic Precast Walls & Base Slab",
      "3000mm Standard Casting Bed Modular Production Length",
      "150mm Heavy-Duty Wheel Load Precast Cover Slab (VDC)",
      "10 Cast-in Ø75mm Weep/Lifting Hole Matrix (2x5 array)",
      "8ø @ 150mm C/C Transverse U-Bars + 8 Longitudinal Distribution Bars",
      "12ø @ 100mm C/C Cover Slab Heavy Main Reinforcement",
      "M40 Grade Concrete · 30mm Clear Cover",
    ],
  },
  {
    id: "cust-drain-sump-01",
    productKey: "drain",
    name: "Drain Catchment Chamber with Drop Collection Pit",
    drawingNo: "DWG-SUMP-3000-01",
    fileName: "catchment-chamber-sump-pit.pdf",
    fileType: "pdf",
    createdAt: new Date(Date.now() - 3600000 * 12).toISOString(),
    inputs: {
      chamberWidth: 3000,
      chamberLength: 3000,
      chamberWallHeight: 1600,
      baseThickness: 200,
      wallT: 100,
      pitWidth: 850,
      pitLength: 2990,
      pitDepth: 450,
      pitWallT: 125,
      pitBaseT: 125,
      width: 3000,
      depth: 3000,
      height: 1800,
      grade: "M40",
      drawingName: "Drain Catchment Chamber with Drop Collection Pit",
      drawingNo: "DWG-SUMP-3000-01",
    },
    metrics: {
      concrete: 3.03,
      steel: 245.2,
      weight: 7.27,
      dimensions: "3000 × 3000 × 2250 mm",
    },
    features: [
      "3000x3000x1800mm Precast Catchment Chamber with 100mm Retaining Walls",
      "200mm Heavy Base Slab with 25mm Watertight End Joint Grooves",
      "850x2990x450mm Integrated Recessed Drop Collection Pit (600x2740mm clear)",
      "125mm Heavy Pit Walls & Invert Base Slab",
      "T8 @ 150mm C/C Double Wall Reinforcement Mesh",
      "T12 @ 150mm C/C Drop Pit U-Frames & Starter Dowels",
      "2 Top Wall Hooks + 4 Base Slab Surface Lifting Inserts",
      "Concrete Grade M40 · 30mm Clear Cover",
    ],
  },
  {
    id: "cust-drain-cover-01",
    productKey: "drain",
    name: "Heavy-Duty Precast Drain Cover Slab (VME-CS-800-HD)",
    drawingNo: "DWG-CS-800-HD",
    fileName: "vme-drain-cover-slab-800.pdf",
    fileType: "pdf",
    createdAt: new Date(Date.now() - 3600000 * 18).toISOString(),
    inputs: {
      clearWidth: 600,
      clearDepth: 150,
      width: 800,
      depth: 150,
      height: 150,
      thickness: 150,
      unitLength: 1000,
      coverT: 150,
      hasCover: 1,
      load: "Heavy Vehicle IRC Class AA",
      grade: "M40",
      elementType: "cover",
      drawingName: "Heavy-Duty Precast Drain Cover Slab (VME-CS-800-HD)",
      drawingNo: "DWG-CS-800-HD",
      customBBS: JSON.stringify([
        { mark: "CS-T1", dia: 12, shape: "M_00", count: 8, length: 740, notes: "Transverse main wheel flexural steel" },
        { mark: "CS-L1", dia: 10, shape: "M_00", count: 6, length: 940, notes: "Longitudinal distribution steel" },
        { mark: "CS-H1", dia: 8, shape: "M_17", count: 2, length: 450, notes: "Lifting loop inserts" },
      ]),
    },
    metrics: {
      concrete: 0.12,
      steel: 14.8,
      weight: 0.30,
      dimensions: "800 × 150 × 1000 mm",
    },
    features: [
      "800x150x1000mm Solid Precast High-Capacity Cover Slab",
      "Designed for IRC Class AA Tracked & Wheeled 70R Surcharge Loading",
      "2 Lift Pockets with Recessed Flush Grip Loops",
      "M40 Concrete Grade with Chamfered Edges",
    ],
  },
  {
    id: "cust-drain-culvert-01",
    productKey: "drain",
    name: "Monolithic Precast Box Culvert (VME-BC-1200x1200)",
    drawingNo: "DWG-BC-1200-01",
    fileName: "vme-precast-box-culvert-1200.pdf",
    fileType: "pdf",
    createdAt: new Date(Date.now() - 3600000 * 24).toISOString(),
    inputs: {
      clearWidth: 1200,
      clearDepth: 1200,
      wallT: 150,
      baseT: 175,
      coverT: 175,
      unitLength: 2000,
      width: 1500,
      depth: 1550,
      height: 1550,
      grade: "M45",
      elementType: "culvert",
      drawingName: "Monolithic Precast Box Culvert (VME-BC-1200x1200)",
      drawingNo: "DWG-BC-1200-01",
      customBBS: JSON.stringify([
        { mark: "BC-U1", dia: 16, shape: "M_17", count: 18, length: 4200, notes: "Outer box perimeter hoop reinforcement" },
        { mark: "BC-U2", dia: 12, shape: "M_17", count: 18, length: 3900, notes: "Inner box perimeter hoop reinforcement" },
        { mark: "BC-L1", dia: 10, shape: "M_00", count: 24, length: 1940, notes: "Longitudinal temperature steel" },
      ]),
    },
    metrics: {
      concrete: 1.84,
      steel: 185.0,
      weight: 4.42,
      dimensions: "1500 × 1550 × 2000 mm",
    },
    features: [
      "1200x1200mm Internal Waterway Monolithic 4-Sided Precast Culvert Cell",
      "150mm Sidewalls & 175mm Top/Invert Slabs with Internal Corner Haunches",
      "M45 High Strength Waterproof Concrete with Male-Female Shiplap Joints",
      "Highway Loading Tested to IRC:112 & IS:456 Requirements",
    ],
  },
];

export type WallElementType = "all" | "column" | "footing" | "retaining" | "hollow_core" | "coping";
export type DrainElementType = "all" | "channel" | "cover" | "pit" | "culvert";

export function getProductElementType(item: CustomizedItem): string {
  const name = (item.name || "").toLowerCase();
  const inputType = String(item.inputs?.["elementType"] || "").toLowerCase();
  const featuresText = (item.features || []).join(" ").toLowerCase();

  if (item.productKey === "wall") {
    if (inputType === "column" || name.includes("column") || name.includes(" col ") || name.includes("-col") || featuresText.includes("column profile")) {
      return "column";
    }
    if (inputType === "footing" || name.includes("footing") || name.includes("foundation") || name.includes("base pad") || name.includes("socket cup") || featuresText.includes("foundation")) {
      return "footing";
    }
    if (inputType === "retaining" || name.includes("retaining") || name.includes("hcrw") || name.includes("lrw") || featuresText.includes("retaining")) {
      return "retaining";
    }
    if (inputType === "coping" || name.includes("coping") || name.includes("cap beam") || featuresText.includes("coping")) {
      return "coping";
    }
    return "hollow_core";
  } else {
    // drain
    if (inputType === "cover" || name.includes("cover") || featuresText.includes("cover slab")) {
      return "cover";
    }
    if (inputType === "pit" || name.includes("pit") || name.includes("sump") || name.includes("chamber") || featuresText.includes("collection pit")) {
      return "pit";
    }
    if (inputType === "culvert" || name.includes("culvert") || featuresText.includes("culvert") || featuresText.includes("box culvert")) {
      return "culvert";
    }
    return "channel";
  }
}

export const INDEXED_DB_NAME = "SupabaseCloudDB";
export const INDEXED_DB_VERSION = 1;
export const INDEXED_DB_STORE = "standard_product_library";

// Backward-compatibility shims for legacy callers
export async function openCustomProductsDB(): Promise<any> {
  return null;
}
export async function idbGetAllCustomProducts(): Promise<CustomizedItem[]> {
  return getCustomizedItems();
}
export async function idbSaveCustomProduct(item: CustomizedItem): Promise<CustomizedItem> {
  return item;
}
export async function idbSaveAllCustomProducts(_items: CustomizedItem[]): Promise<void> {}
export async function idbDeleteCustomProduct(_id: string): Promise<void> {}

/**
 * Normalizes item structure WITHOUT ANY hardcoded dimension, grade, or rebar overrides.
 * Preserves 100% of the user's actual drawing specifications, BBS bars, and dimensions.
 */
function sanitizeItem(item: CustomizedItem): CustomizedItem {
  const inputs = item.inputs || {};
  const metrics = item.metrics || {
    concrete: 0,
    steel: 0,
    weight: 0,
    dimensions: "",
  };

  // Compute dynamic fallback metrics only if values are completely empty or missing
  const w = Number(inputs.width || inputs.baseLength || inputs.clearWidth || 0);
  const d = Number(inputs.depth || inputs.baseWidth || inputs.clearDepth || 0);
  const h = Number(inputs.height || inputs.pedestalHeight || inputs.unitLength || 0);

  const concrete =
    metrics.concrete > 0
      ? metrics.concrete
      : w > 0 && d > 0 && h > 0
      ? Math.round(((w * d * h) / 1e9) * 100) / 100
      : 0.5;

  const weight = metrics.weight > 0 ? metrics.weight : Math.round(concrete * 2.4 * 100) / 100;
  const steel = metrics.steel > 0 ? metrics.steel : Math.round(concrete * 80);

  const dimensions =
    metrics.dimensions && metrics.dimensions.trim() !== ""
      ? metrics.dimensions
      : w > 0 && d > 0 && h > 0
      ? String(w) + " × " + String(d) + " × " + String(h) + " mm"
      : "Custom Dimensions";

  return {
    ...item,
    name: item.name || "Customized Precast Element",
    drawingNo: item.drawingNo || "CUSTOM-DWG",
    fileName: item.fileName || "custom-spec.pdf",
    fileType: item.fileType || "pdf",
    inputs,
    metrics: {
      concrete,
      steel,
      weight,
      dimensions,
    },
    features: Array.isArray(item.features) ? item.features : [],
  };
}

/**
 * Backward compatibility helpers (no-ops since deletions happen directly in Supabase Cloud)
 */
export function getDeletedItemIds(): Set<string> {
  return new Set();
}
export function markItemIdDeleted(_id: string): void {}
export function unmarkItemIdDeleted(_id: string): void {}

// In-memory cache for fast, synchronous rendering in UI
let _inMemoryCustomizedItems: CustomizedItem[] | null = null;
let _fetchPromise: Promise<CustomizedItem[]> | null = null;

/**
 * Persists an item directly to Supabase cloud table standard_product_library
 * and sends to the server API endpoint /api/product-library as fallback.
 */
export async function syncToSupabase(item: CustomizedItem): Promise<void> {
  try {
    if (typeof window === "undefined") return;
    const isWall = item.productKey === "wall";
    const dwgUrl = item.inputs?.["drawing_file_url"]
      ? String(item.inputs["drawing_file_url"])
      : ((item as any).drawing_file_url || "");
    const dwgFileName = item.fileName || item.inputs?.["drawing_file_name"] || (item.name + ".pdf");

    const payload = {
      id: item.id,
      code: item.drawingNo || item.id,
      name: item.name,
      category: isWall ? "Compound Walls" : (item.productKey === "drain" ? "Drains" : "Custom"),
      sub_category: String(item.inputs?.elementType || item.inputs?.subCategory || (isWall ? "Wall Component" : "Drainage Unit")),
      price: isWall ? 4200 : 3800,
      unit: "unit",
      rate_type: "per_unit",
      dimensions: item.metrics?.dimensions || "-",
      concrete_grade: String(item.inputs?.grade || "M40"),
      volume: item.metrics?.concrete || 0,
      steel_weight: (item.metrics?.steel || 0) / 1000, // MT (product library unit); kg in steel_data.totalWeightKg
      weight: String(item.metrics?.weight || 0) + " Tons",
      specs: {
        dimensions: item.metrics?.dimensions,
        concreteGrade: item.inputs?.grade || "M40",
        volume: item.metrics?.concrete,
        steelWeight: (item.metrics?.steel || 0) / 1000, // MT
        steelWeightKg: item.metrics?.steel || 0,
        weight: String(item.metrics?.weight) + " Tons",
        rebarSummary: item.customBBS,
        features: (item.features || []).join(" · "),
        inputs: item.inputs,
        customBBS: item.customBBS,
        drawing_file_url: dwgUrl,
        drawing_file_name: dwgFileName,
        drawing_number: item.drawingNo,
        drawing_title: item.name,
        isUserEdited: true,
      },
      steel_data: {
        rows: typeof item.customBBS === "string" ? JSON.parse(item.customBBS || "[]") : (item.customBBS || []),
        totalWeightKg: item.metrics?.steel || 0,
      },
      created_at: item.createdAt || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    // 1. Direct Supabase cloud upsert
    try {
      await (supabase as any).from("standard_product_library").upsert(payload, { onConflict: "id" });
    } catch (e) {
      console.warn("[Precast DB] Supabase direct upsert note:", e);
    }

    // 2. Server API fallback endpoint so live and localhost stay 100% mirrored
    try {
      await fetch("/api/product-library", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch (e) {
      console.warn("[Precast DB] API endpoint sync note:", e);
    }
  } catch (err) {
    console.warn("[Precast DB] Supabase cloud sync note:", err);
  }
}

/**
 * Permanently deletes an item from Supabase Cloud table and server API endpoint
 */
export async function syncDeleteFromSupabase(id: string): Promise<void> {
  try {
    if (typeof window === "undefined") return;
    try {
      await (supabase as any).from("standard_product_library").delete().eq("id", id);
    } catch (e) {
      console.warn("[Precast DB] Supabase delete note:", e);
    }
    try {
      await fetch("/api/product-library?id=" + encodeURIComponent(id), {
        method: "DELETE",
      });
    } catch (e) {
      console.warn("[Precast DB] API delete note:", e);
    }
  } catch {
    // Graceful fallback
  }
}

/**
 * Fetches all standard products and customized elements from Supabase Cloud.
 * This is the SINGLE SOURCE OF TRUTH across Localhost and Live.
 */
export async function fetchCustomizedItemsFromSupabase(forceRefresh = false): Promise<CustomizedItem[]> {
  if (typeof window === "undefined") return DEFAULT_CUSTOMIZED_ITEMS;

  if (_inMemoryCustomizedItems && !forceRefresh) {
    return _inMemoryCustomizedItems;
  }

  if (_fetchPromise && !forceRefresh) {
    return _fetchPromise;
  }

  _fetchPromise = (async () => {
    let rows: any[] | null = null;

    // 1. Query Supabase cloud database directly
    try {
      const res = await (supabase as any)
        .from("standard_product_library")
        .select("*")
        .order("created_at", { ascending: false });

      if (!res.error && Array.isArray(res.data) && res.data.length > 0) {
        rows = res.data;
      }
    } catch (err) {
      console.warn("[Precast DB] Supabase direct query note:", err);
    }

    // 2. Fallback to /api/product-library server endpoint
    if (!rows || rows.length === 0) {
      try {
        const apiRes = await fetch("/api/product-library");
        if (apiRes.ok) {
          const apiJson = await apiRes.json();
          if (Array.isArray(apiJson) && apiJson.length > 0) {
            rows = apiJson;
          }
        }
      } catch (err) {
        console.warn("[Precast DB] API fallback query note:", err);
      }
    }

    const defaultMap = new Map(DEFAULT_CUSTOMIZED_ITEMS.map((d) => [d.id, d]));
    const resultMap = new Map<string, CustomizedItem>();

    // 1. Always seed all 11 official DEFAULT_CUSTOMIZED_ITEMS first with their canonical definitions
    for (const def of DEFAULT_CUSTOMIZED_ITEMS) {
      resultMap.set(def.id, def);
    }

    // 2. Overlay cloud rows from Supabase
    if (Array.isArray(rows)) {
      for (const row of rows) {
        if (!row || !row.id) continue;
        const cat = String(row.category || "").toLowerCase();
        const rowId = String(row.id || "").toLowerCase();
        const isWall = cat.includes("wall") || rowId.includes("wall");
        const isDrain = cat.includes("drain") || rowId.includes("drain");
        if (!isWall && !isDrain) continue;

        let specsObj = row.specs;
        if (typeof specsObj === "string") {
          try {
            specsObj = JSON.parse(specsObj);
          } catch {
            specsObj = {};
          }
        }
        specsObj = specsObj || {};

        let parsedInputs = specsObj.inputs;
        if (!parsedInputs || Object.keys(parsedInputs).length === 0) {
          const dimStr = String(row.dimensions || specsObj.dimensions || "");
          const nums = dimStr.match(/\d+(\.\d+)?/g);
          parsedInputs = {
            elementType: row.sub_category || specsObj.elementType || (isWall ? "hollow_core" : "channel"),
            grade: row.concrete_grade || specsObj.concreteGrade || "M40",
            drawingName: row.name,
            drawingNo: row.code || row.id,
            width: nums && nums[0] ? Number(nums[0]) : 350,
            depth: nums && nums[1] ? Number(nums[1]) : 450,
            height: nums && nums[2] ? Number(nums[2]) : 3400,
            length: nums && nums[0] ? Number(nums[0]) : 350,
            thickness: nums && nums[1] ? Number(nums[1]) : 450,
            customBBS: specsObj.customBBS || (typeof specsObj.rebarSummary === "string" ? specsObj.rebarSummary : "[]"),
            ...specsObj,
          };
        }

        const item: CustomizedItem = sanitizeItem({
          id: row.id,
          productKey: isWall ? "wall" : "drain",
          name: row.name,
          drawingNo: row.code || specsObj.drawing_number || row.id,
          fileName: specsObj.drawing_file_name || (row.name + ".pdf"),
          fileType: "pdf",
          createdAt: row.created_at || new Date().toISOString(),
          inputs: parsedInputs,
          customBBS: specsObj.customBBS || (typeof specsObj.rebarSummary === "string" ? specsObj.rebarSummary : undefined),
          metrics: {
            concrete: Number(row.volume || specsObj.volume || 0),
            steel: getProductSteelKg({ ...row, specs: specsObj }), // kg
            weight: parseFloat(String(row.weight || specsObj.weight || 0)) || 0,
            dimensions: row.dimensions || specsObj.dimensions || "-",
          },
          features: specsObj.features
            ? (typeof specsObj.features === "string" ? specsObj.features.split(" · ") : specsObj.features)
            : [],
          isUserEdited: true,
        });

        if (defaultMap.has(item.id)) {
          if (specsObj.isUserEdited || row.isUserEdited) {
            resultMap.set(item.id, item);
          } else {
            resultMap.set(item.id, defaultMap.get(item.id)!);
          }
        } else {
          resultMap.set(item.id, item);
        }
      }
    }

    const finalItems = Array.from(resultMap.values());
    _inMemoryCustomizedItems = finalItems;
    _fetchPromise = null;

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("precast:customized_updated"));
    }

    return finalItems;
  })();

  return _fetchPromise;
}

/**
 * Alias for fetchCustomizedItemsFromSupabase (for backward compatibility)
 */
export async function syncFromSupabase(): Promise<CustomizedItem[]> {
  return fetchCustomizedItemsFromSupabase(true);
}

/**
 * Initializes the database by fetching latest data from Supabase Cloud
 */
export async function initCustomProductsDatabase(): Promise<{
  dbName: string;
  storeName: string;
  status: string;
  count: number;
}> {
  const items = await fetchCustomizedItemsFromSupabase(true);
  return {
    dbName: "SupabaseCloudDB",
    storeName: "standard_product_library",
    status: "Active and Connected (Supabase Cloud Single Source of Truth)",
    count: items.length,
  };
}

export async function getCustomProductsDatabaseInfo(): Promise<{
  dbName: string;
  storeName: string;
  status: string;
  count: number;
  syncProvider: string;
}> {
  const items = await fetchCustomizedItemsFromSupabase(false);
  return {
    dbName: "SupabaseCloudDB",
    storeName: "standard_product_library",
    status: "Supabase Cloud Database",
    count: items.length,
    syncProvider: "Supabase Cloud Database (Single Source of Truth)",
  };
}

/**
 * Returns current in-memory customized items.
 * If cloud fetch has not finished yet, triggers fetch in background and returns canonical defaults.
 * NEVER reads from or writes to browser localStorage.
 */
export function getCustomizedItems(productKey?: string): CustomizedItem[] {
  if (typeof window === "undefined") {
    return productKey ? DEFAULT_CUSTOMIZED_ITEMS.filter((i) => i.productKey === productKey) : DEFAULT_CUSTOMIZED_ITEMS;
  }

  if (!_inMemoryCustomizedItems) {
    fetchCustomizedItemsFromSupabase().catch(() => {});
    return productKey ? DEFAULT_CUSTOMIZED_ITEMS.filter((i) => i.productKey === productKey) : DEFAULT_CUSTOMIZED_ITEMS;
  }

  return productKey ? _inMemoryCustomizedItems.filter((i) => i.productKey === productKey) : _inMemoryCustomizedItems;
}

/**
 * Saves a new customized item directly to Supabase Cloud and updates in-memory cache.
 * NEVER writes to browser localStorage or IndexedDB.
 */
export function saveCustomizedItem(
  item: Omit<CustomizedItem, "id" | "createdAt"> & { id?: string }
): CustomizedItem {
  const itemId = item.id || ("cust-" + Date.now() + "-" + Math.random().toString(36).substring(2, 7));

  const newItem: CustomizedItem = sanitizeItem({
    ...item,
    id: itemId,
    createdAt: (item as any).createdAt || new Date().toISOString(),
    isUserEdited: true,
  });

  const current = _inMemoryCustomizedItems || [...DEFAULT_CUSTOMIZED_ITEMS];
  _inMemoryCustomizedItems = [newItem, ...current.filter((i) => i.id !== itemId)];

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("precast:customized_updated", { detail: newItem }));
  }

  // Persist directly to Supabase Cloud Database (and server API fallback)
  syncToSupabase(newItem).catch((err) => {
    console.warn("[Precast DB] Supabase save error:", err);
  });

  return newItem;
}

/**
 * Deletes a customized item directly from Supabase Cloud.
 * NEVER touches browser localStorage or IndexedDB.
 */
export function deleteCustomizedItem(id: string): void {
  const current = _inMemoryCustomizedItems || [...DEFAULT_CUSTOMIZED_ITEMS];
  _inMemoryCustomizedItems = current.filter((i) => i.id !== id);

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("precast:customized_updated", { detail: { id } }));
    window.dispatchEvent(new CustomEvent("precast:customized_deleted", { detail: { id } }));
  }

  // Purge from standard product library & API & Supabase
  deleteRevitStandardProduct(id).catch(() => {});
  syncDeleteFromSupabase(id).catch((err) => {
    console.warn("[Precast DB] Supabase delete error:", err);
  });
}

export function getCustomizedItem(id: string): CustomizedItem | null {
  const current = getCustomizedItems();
  return current.find((i) => i.id === id) ?? null;
}

export function updateCustomizedItem(updatedItem: CustomizedItem): CustomizedItem {
  return saveCustomizedItem(updatedItem);
}

// Background automatic initialization on browser startup
if (typeof window !== "undefined") {
  // Purge any stale legacy localStorage caches so they never desync
  try {
    localStorage.removeItem("precast:customized_items");
    localStorage.removeItem("precast:customized_deleted_ids");
  } catch {}

  fetchCustomizedItemsFromSupabase().catch(() => {});
}
