import { supabase } from "@/integrations/supabase/client";
import { STANDARD_WALL_PRODUCTS } from "./products/wall-catalog";

export interface StandardProduct {
  id: string;
  code: string;
  name: string;
  category: "Tanks" | "Water Tanks" | "Drains" | "U-Drains" | "Ducts" | "Chambers" | "Compound Walls" | "Modular Rooms" | "Toilets" | "Modular Toilets" | "Custom" | string;
  subCategory?: string;
  price: number; // Unit selling price or base price in INR
  unit: string;  // e.g. "unit", "meter", "sqm", "Litres"
  rate_type?: "per_litre" | "per_unit" | "per_meter" | "per_sqm";
  capacity_litres?: number;
  dimensions?: string;
  concrete_grade?: string;
  volume?: number; // m3
  steel_weight?: number; // MT or kg
  weight?: string; // e.g. "4.2 Tons"
  surface_area?: number; // m2
  load_rating?: string;
  features?: string;
  hsn_sac?: string;
  default_description?: string;
  default_rate?: number; // e.g. 17 for ₹17/litre or 8500 for ₹8500/m
  drawing_file_name?: string;
  drawing_file_url?: string;
  drawing_number?: string;
  drawing_title?: string;
  drawings?: Array<{
    id: string;
    title: string;
    type: "tank_general" | "mould" | "steel" | "finished" | "other";
    fileName: string;
    fileUrl: string;
    fileSize?: string;
    uploadedAt: string;
    elementMark?: string;
  }>;
  specs: {
    dimensions: string;
    concreteGrade: string;
    volume: number; // m3
    steelWeight: number; // MT or kg
    weight: string; // e.g. "4.2 Tons"
    surfaceArea?: number; // m2
    loadRating?: string;
    features?: string;
    sourceProject?: string;
    sourceModel?: string;
    ifcGuid?: string;
    rebarSummary?: string;
    drawing_file_name?: string;
    drawing_file_url?: string;
    drawing_number?: string;
    drawing_title?: string;
    drawings?: Array<{
      id: string;
      title: string;
      type: "tank_general" | "mould" | "steel" | "finished" | "other";
      fileName: string;
      fileUrl: string;
      fileSize?: string;
      uploadedAt: string;
      elementMark?: string;
    }>;
    rate_analysis_data?: ProductRateAnalysisData;
    table_rate_breakdown?: ProductRateBreakdownTableData;
    element_payload?: any[];
    // Compound Wall specific attributes
    panelLength?: string;
    panelHeight?: string;
    panelThickness?: string;
    postHeight?: string;
    postSize?: string;
    // Drain specific attributes
    internalWidth?: string;
    internalDepth?: string;
    wallThickness?: string;
    length?: string;
    // Configurator custom tank metadata
    isConfiguratorCustomTank?: boolean;
    presetName?: string;
    client?: string;
    quoteRef?: string;
    createdAt?: string;
    capacityKL?: number;
    inputs?: Record<string, number | string>;
  };
  rate_analysis_data?: ProductRateAnalysisData;
  table_rate_breakdown?: ProductRateBreakdownTableData;
  element_payload?: any[];
  mould_data?: any;
  steel_data?: any;
  created_at?: string;
  updated_at?: string;
}

export interface ProductRateBreakdownTableData {
  concreteQty: number; // m³ (e.g. 2.42)
  concreteRate: number; // ₹/m³ (e.g. 5000.00)

  steelQty: number; // kg (e.g. 303.17)
  steelRate: number; // ₹/kg (e.g. 55.00)

  steelLabourQty: number; // kg (e.g. 303.17)
  steelLabourRate: number; // ₹/kg (e.g. 15.00)

  consumableQty: number; // m³ (e.g. 2.42)
  consumableRate: number; // ₹/m³ (e.g. 750.00)

  plantMachineryQty: number; // m³ (e.g. 2.42)
  plantMachineryRate: number; // ₹/m³ (e.g. 250.00)

  overheadsQty: number; // m³ (e.g. 2.42)
  overheadsRate: number; // ₹/m³ (e.g. 2000.00)

  mouldQty: number; // 1.00
  mouldRate: number; // ₹ (e.g. 3100.00)

  paintingQty: number; // 1.00
  paintingRate: number; // ₹ (e.g. 1000.00)

  manholeCoverQty: number; // 1.00
  manholeCoverRate: number; // ₹ (e.g. 1066.81)

  capacityOfTank: number; // e.g. 6000.00 (Litres or unit divisor)
  quoteBasicRate: number; // e.g. 15.00 (₹/Ltr or ₹/Unit)
}

export interface CalculatedRateBreakdownResult {
  rows: {
    item: string;
    qty: number;
    uom: string;
    rate: number;
    amount: number;
  }[];
  totalCost: number;
  capacityOfTank: number;
  capacityUom: string;
  productionRatePerLtr: number;
  quoteBasicRate: number;
  marginRatePerLtr: number;
}

export function calculateTableRateBreakdown(
  data?: Partial<ProductRateBreakdownTableData> | null,
  fallback?: { volume?: number; /** kg */ steelWeight?: number; capacity?: number; rate?: number; unit?: string }
): CalculatedRateBreakdownResult {
  const vol = fallback?.volume ?? 2.42;
  const stlKg = fallback?.steelWeight && fallback.steelWeight > 0 ? fallback.steelWeight : 303.17; // kg
  const cap = fallback?.capacity ?? 6000;
  const qRate = fallback?.rate ?? 15.0;

  const cQty = data?.concreteQty !== undefined ? Number(data.concreteQty) : vol;
  const cRate = data?.concreteRate !== undefined ? Number(data.concreteRate) : 4538.0;
  const cAmt = cQty * cRate;

  const sQty = data?.steelQty !== undefined ? Number(data.steelQty) : stlKg;
  const sRate = data?.steelRate !== undefined ? Number(data.steelRate) : 55.0;
  const sAmt = sQty * sRate;

  const slQty = data?.steelLabourQty !== undefined ? Number(data.steelLabourQty) : sQty;
  const slRate = data?.steelLabourRate !== undefined ? Number(data.steelLabourRate) : 15.0;
  const slAmt = slQty * slRate;

  const consQty = data?.consumableQty !== undefined ? Number(data.consumableQty) : cQty;
  const consRate = data?.consumableRate !== undefined ? Number(data.consumableRate) : 750.0;
  const consAmt = consQty * consRate;

  const pmQty = data?.plantMachineryQty !== undefined ? Number(data.plantMachineryQty) : cQty;
  const pmRate = data?.plantMachineryRate !== undefined ? Number(data.plantMachineryRate) : 250.0;
  const pmAmt = pmQty * pmRate;

  const ovhQty = data?.overheadsQty !== undefined ? Number(data.overheadsQty) : cQty;
  const ovhRate = data?.overheadsRate !== undefined ? Number(data.overheadsRate) : 2000.0;
  const ovhAmt = ovhQty * ovhRate;

  const mldQty = data?.mouldQty !== undefined ? Number(data.mouldQty) : 1.0;
  const mldRate = data?.mouldRate !== undefined ? Number(data.mouldRate) : 3100.0;
  const mldAmt = mldQty * mldRate;

  const pntQty = data?.paintingQty !== undefined ? Number(data.paintingQty) : 1.0;
  const pntRate = data?.paintingRate !== undefined ? Number(data.paintingRate) : 1000.0;
  const pntAmt = pntQty * pntRate;

  const mhQty = data?.manholeCoverQty !== undefined ? Number(data.manholeCoverQty) : 1.0;
  const mhRate = data?.manholeCoverRate !== undefined ? Number(data.manholeCoverRate) : 1066.81;
  const mhAmt = mhQty * mhRate;

  const totalCost = cAmt + sAmt + slAmt + consAmt + pmAmt + ovhAmt + mldAmt + pntAmt + mhAmt;
  const capacity = data?.capacityOfTank !== undefined && Number(data.capacityOfTank) > 0 ? Number(data.capacityOfTank) : cap;
  const productionRate = capacity > 0 ? totalCost / capacity : totalCost;
  const quoteRate = data?.quoteBasicRate !== undefined ? Number(data.quoteBasicRate) : qRate;
  const marginRate = quoteRate - productionRate;

  const uom = fallback?.unit === "unit" ? "unit" : "ltr";

  return {
    rows: [
      { item: "Concrete", qty: cQty, uom: "m³", rate: cRate, amount: cAmt },
      { item: "Steel", qty: sQty, uom: "kg", rate: sRate, amount: sAmt },
      { item: "Steel Labour", qty: slQty, uom: "kg", rate: slRate, amount: slAmt },
      { item: "Consumable", qty: consQty, uom: "m³", rate: consRate, amount: consAmt },
      { item: "Plant Machiners", qty: pmQty, uom: "m³", rate: pmRate, amount: pmAmt },
      { item: "Over Heads", qty: ovhQty, uom: "m³", rate: ovhRate, amount: ovhAmt },
      { item: "Mould", qty: mldQty, uom: "Nos", rate: mldRate, amount: mldAmt },
      { item: "Painting", qty: pntQty, uom: "Nos", rate: pntRate, amount: pntAmt },
      { item: "Manhole cover", qty: mhQty, uom: "Nos", rate: mhRate, amount: mhAmt },
    ],
    totalCost,
    capacityOfTank: capacity,
    capacityUom: uom,
    productionRatePerLtr: productionRate,
    quoteBasicRate: quoteRate,
    marginRatePerLtr: marginRate,
  };
}

export interface ProductRawMaterialRates {
  cementRatePerTn: number;       // e.g. 5650 ₹/Tn
  steelRatePerTn: number;        // e.g. 53000 ₹/Tn
  sandRatePerTn: number;         // e.g. 1250 ₹/Tn
  agg12_5RatePerTn: number;      // e.g. 1250 ₹/Tn
  agg20RatePerTn: number;        // e.g. 1250 ₹/Tn
  admixtureRatePerLtr: number;   // e.g. 130 ₹/Ltr
  flyashRatePerTn: number;       // e.g. 1000 ₹/Tn
}

export interface ProductLabourAndMachineryRates {
  mouldingLabourPerM3: number;   // e.g. 2200 ₹/m3
  rebarTyingLabourPerMT: number; // e.g. 4500 ₹/MT
  machineryCranePerM3: number;   // e.g. 750 ₹/m3
  consumablesPerM3: number;      // e.g. 500 ₹/m3
  waterproofingGasket: number;   // e.g. 3500 ₹/unit
}

export interface ProductSiteErectionRates {
  includeInQuotation?: boolean;
  includeInQuote?: boolean;
  earthExcavationJCB: number;      // e.g. 18000 ₹ (JCB/Poclain Excavator hire)
  sandBeddingPCC: number;          // e.g. 12000 ₹ (PCC base / Sand cushion)
  transportationFreight: number;   // e.g. 15000 ₹ (Heavy trailer freight)
  siteMobileCrane: number;         // e.g. 20000 ₹ (50T Mobile Crane / Hydra for offloading & placement)
  backfillingCompaction: number;   // e.g. 8000 ₹ (Soil backfilling & compaction)
  customSiteWorkCharges: number;   // e.g. 5000 ₹ (Dewatering, testing, civil work)
  siteNotes?: string;
  notes?: string;
}

export interface ProductDesignMixProportionItem {
  item: string;
  unit: string;
  grades: Record<string, number>;
}

export interface ProductRateAnalysisData {
  concreteGrade?: string;
  rawRates?: Partial<ProductRawMaterialRates>;
  labourMachinery?: Partial<ProductLabourAndMachineryRates>;
  siteErection?: Partial<ProductSiteErectionRates>;
  factoryOverheadPercent?: number; // e.g. 8%
  profitMarginPercent?: number;    // e.g. 20%
}

export const DEFAULT_PRODUCT_RAW_RATES: ProductRawMaterialRates = {
  cementRatePerTn: 5650.0,
  steelRatePerTn: 55000.0, // Aligned to ₹55.00 / kg to match Product Library rate analysis table
  sandRatePerTn: 1250.0,
  agg12_5RatePerTn: 1250.0,
  agg20RatePerTn: 1250.0,
  admixtureRatePerLtr: 130.0,
  flyashRatePerTn: 1000.0,
};

export const DEFAULT_PRODUCT_LABOUR_RATES: ProductLabourAndMachineryRates = {
  mouldingLabourPerM3: 2200.0,
  rebarTyingLabourPerMT: 4500.0,
  machineryCranePerM3: 750.0,
  consumablesPerM3: 500.0,
  waterproofingGasket: 3500.0,
};

export const DEFAULT_PRODUCT_SITE_RATES: ProductSiteErectionRates = {
  includeInQuotation: false,
  includeInQuote: false,
  earthExcavationJCB: 18000.0,
  sandBeddingPCC: 12000.0,
  transportationFreight: 15000.0,
  siteMobileCrane: 20000.0,
  backfillingCompaction: 8000.0,
  customSiteWorkCharges: 5000.0,
  siteNotes: "Includes 50T mobile crane positioning into excavated pit, 100mm compacted sand cushion bedding, JCB pit excavation and perimeter soil backfilling.",
  notes: "Includes 50T mobile crane positioning into excavated pit, 100mm compacted sand cushion bedding, JCB pit excavation and perimeter soil backfilling.",
};

export const DEFAULT_PRODUCT_DESIGN_MIX: ProductDesignMixProportionItem[] = [
  { item: "12.5mm Aggregate", unit: "Tn", grades: { M30: 0.45, M40: 0.45, M45: 0.46, M50: 0.48, M60: 0.85 } },
  { item: "20mm Aggregate", unit: "Tn", grades: { M30: 0.55, M40: 0.55, M45: 0.54, M50: 0.52, M60: 0 } },
  { item: "Admixture", unit: "Ltrs", grades: { M30: 2.0, M40: 2.0, M45: 2.8, M50: 3.0, M60: 4.0 } },
  { item: "Cement", unit: "Tn", grades: { M30: 0.35, M40: 0.35, M45: 0.39, M50: 0.40, M60: 0.45 } },
  { item: "Flyash", unit: "Tn", grades: { M30: 0.05, M40: 0.05, M45: 0.09, M50: 0.10, M60: 0.10 } },
  { item: "Metal Sand", unit: "Tn", grades: { M30: 0.80, M40: 0.80, M45: 0.82, M50: 0.82, M60: 0.85 } },
];

export interface ConcreteMixMatrixItem {
  rawItem: string;
  unit: string;
  unitRate: number;
  consumptionPerM3: number;
  costPerM3: number;
  elementTotalQty?: number;
  elementTotalCost?: number;
}

export interface ConcreteRateMatrixResult {
  grade: string;
  items: ConcreteMixMatrixItem[];
  totalRatePerM3: number;
  volumeM3: number;
  elementTotalConcreteCost: number;
}

export function calculateConcreteRateMatrix(
  grade: string = "M40",
  rawRates?: Partial<ProductRawMaterialRates>,
  volumeM3: number = 1.72,
  mixProps: ProductDesignMixProportionItem[] = DEFAULT_PRODUCT_DESIGN_MIX
): ConcreteRateMatrixResult {
  const normGrade = ["M30", "M35", "M40", "M45", "M50", "M60"].includes(grade) ? grade : "M40";
  const rates: ProductRawMaterialRates = {
    cementRatePerTn: rawRates?.cementRatePerTn ?? DEFAULT_PRODUCT_RAW_RATES.cementRatePerTn,
    steelRatePerTn: rawRates?.steelRatePerTn ?? DEFAULT_PRODUCT_RAW_RATES.steelRatePerTn,
    sandRatePerTn: rawRates?.sandRatePerTn ?? DEFAULT_PRODUCT_RAW_RATES.sandRatePerTn,
    agg12_5RatePerTn: rawRates?.agg12_5RatePerTn ?? DEFAULT_PRODUCT_RAW_RATES.agg12_5RatePerTn,
    agg20RatePerTn: rawRates?.agg20RatePerTn ?? DEFAULT_PRODUCT_RAW_RATES.agg20RatePerTn,
    admixtureRatePerLtr: rawRates?.admixtureRatePerLtr ?? DEFAULT_PRODUCT_RAW_RATES.admixtureRatePerLtr,
    flyashRatePerTn: rawRates?.flyashRatePerTn ?? DEFAULT_PRODUCT_RAW_RATES.flyashRatePerTn,
  };

  const getRateForItem = (name: string): number => {
    const low = name.toLowerCase();
    if (low.includes("12.5")) return rates.agg12_5RatePerTn;
    if (low.includes("20mm")) return rates.agg20RatePerTn;
    if (low.includes("admixture")) return rates.admixtureRatePerLtr;
    if (low.includes("flyash")) return rates.flyashRatePerTn;
    if (low.includes("cement")) return rates.cementRatePerTn;
    if (low.includes("sand")) return rates.sandRatePerTn;
    return 1250;
  };

  let totalRatePerM3 = 0;
  const items: ConcreteMixMatrixItem[] = mixProps.map((p) => {
    const qty = p.grades[normGrade] ?? p.grades["M40"] ?? 0.5;
    const rate = getRateForItem(p.item);
    const costPerM3 = qty * rate;
    totalRatePerM3 += costPerM3;

    return {
      rawItem: p.item,
      unit: p.unit,
      unitRate: rate,
      consumptionPerM3: qty,
      costPerM3,
      elementTotalQty: qty * volumeM3,
      elementTotalCost: costPerM3 * volumeM3,
    };
  });

  return {
    grade: normGrade,
    items,
    totalRatePerM3,
    volumeM3,
    elementTotalConcreteCost: totalRatePerM3 * volumeM3,
  };
}

export interface BOQCostItem {
  sno: number;
  item: string;
  category: "Material" | "Labour" | "Plant & Mach" | "Addon" | "Consumables" | "Site & Logistics";
  uom: string;
  qty: number;
  unitRate: number;
  amount: number;
  details?: string;
}

export type QuotationScopeType = "EX_FACTORY" | "SUPPLY_TO_SITE" | "INCLUDING_ERECTION";

export function getQuotationTypeLabel(type: QuotationScopeType): string {
  switch (type) {
    case "EX_FACTORY":
      return "Ex-Factory Cost (Supply at Plant)";
    case "SUPPLY_TO_SITE":
      return "Supply to Site (Delivered / FOR)";
    case "INCLUDING_ERECTION":
      return "Including Erection (Turnkey Installed)";
  }
}

export function getQuotationTypeDescription(type: QuotationScopeType): string {
  switch (type) {
    case "EX_FACTORY":
      return "Pure manufacturing supply loaded at VME factory gate. Client arranges trailer freight, crane offload, and site erection.";
    case "SUPPLY_TO_SITE":
      return "Ex-factory precast supply + heavy multi-axle trailer freight delivered to project site. Client arranges crane for offload.";
    case "INCLUDING_ERECTION":
      return "All-inclusive turnkey: Factory supply + Trailer freight + 50T Mobile crane hire + Sand bedding + Pit excavation + EPDM sealing + Backfill & Testing.";
  }
}

export function getDeliveryTermsForQuotationType(type: QuotationScopeType): string {
  switch (type) {
    case "EX_FACTORY":
      return "Ex-Works / Ex-Factory VME Sriperumbudur Plant (Transport & unloading in Client scope)";
    case "SUPPLY_TO_SITE":
      return "Delivered to Designated Project Site (Unloading & Cranage in Client scope)";
    case "INCLUDING_ERECTION":
      return "Delivered, Unloaded, Bedded, Erected & Hydro-Tested at Project Site (Turnkey)";
  }
}

export interface ProductRateAnalysisCalculation {
  concreteCostPerM3: number;
  totalConcreteCost: number;
  totalSteelCost: number;
  totalMouldingCost: number;
  totalRebarLabourCost: number;
  totalMachineryCost: number;
  totalConsumablesCost: number;
  waterproofingCost: number;
  rawMaterialsCost: number;       // Concrete + Steel materials
  directLabourCost: number;       // Moulding, Tying, Crane, Consumables, Gaskets
  steelRatePerKg: number;         // Steel rate per kg (e.g. ₹55.00/kg)
  steelRatePerTn: number;         // Steel rate per metric tonne (e.g. ₹55,000/MT)
  directFactoryCost: number;      // rawMaterialsCost + directLabourCost
  overheadPercent: number;
  overheadAmount: number;
  totalProductionCost: number;
  profitMarginPercent: number;
  profitMarginAmount: number;

  // 1) Scope 1: Ex-Factory Cost
  calculatedSellingPrice: number; // Ex-Factory Price (₹)
  derivedRate: number;            // Ex-Factory Rate (₹/Ltr or ₹/Rmt or ₹/Unit)
  derivedRateUnit: string;
  exFactoryPrice: number;         // Alias for calculatedSellingPrice
  exFactoryDerivedRate: number;   // Alias for derivedRate

  // 2) Scope 2: Supply to Site (Ex-Factory + Freight)
  transportFreightCost: number;   // Freight / Trailer haulage (₹)
  supplyToSitePrice: number;      // Ex-Factory + Freight (₹)
  supplyToSiteDerivedRate: number;// Rate per Litre/Unit including freight (₹/Ltr)

  // 3) Scope 3: Including Erection (Turnkey Installed)
  siteErectionCosts: ProductSiteErectionRates;
  siteErectionOnlyCost: number;   // Crane + Sand Bedding + Excavation + Backfill + Testing (excluding freight)
  totalSiteCivilCost: number;     // Total civil & site logistics cost (Freight + Erection)
  totalSiteErectionCost: number;  // Alias for totalSiteCivilCost
  turnkeyProjectPrice: number;    // Ex-Factory + Freight + Erection (Total Installed Value)
  turnkeyDerivedRate: number;     // Turnkey Rate per Litre/Unit (₹/Ltr)

  boqItems: BOQCostItem[];
  mixConsumption: {
    item: string;
    unit: string;
    qtyPerM3: number;
    totalQtyForProduct: number;
    rate: number;
    amountPerM3: number;
    totalAmount: number;
  }[];
  costComposition: {
    concretePercent: number;
    steelPercent: number;
    labourPercent: number;
    machineryConsumablesPercent: number;
    overheadPercent: number;
    marginPercent: number;
  };
}

export function calculateProductRateAnalysis(
  volumeM3: number,
  steelWeightMT: number,
  grade: string,
  capacityLitres: number | undefined,
  category: string,
  rawRates: ProductRawMaterialRates = DEFAULT_PRODUCT_RAW_RATES,
  labourRates: ProductLabourAndMachineryRates = DEFAULT_PRODUCT_LABOUR_RATES,
  overheadPct: number = 8,
  marginPct: number = 20,
  siteRates: ProductSiteErectionRates = DEFAULT_PRODUCT_SITE_RATES,
  mixProps: ProductDesignMixProportionItem[] = DEFAULT_PRODUCT_DESIGN_MIX
): ProductRateAnalysisCalculation {
  const normGrade = grade?.trim().toUpperCase() || "M40";
  const validGrade = ["M30", "M40", "M45", "M50", "M60"].includes(normGrade) ? normGrade : "M40";
  const safeVol = Math.max(0.01, volumeM3 || 1.72);
  const safeSteel = Math.max(0, steelWeightMT || 0.261);

  // 1. Calculate Concrete Cost per M3 from Design Mix
  const mixConsumption = mixProps.map((p) => {
    const qtyPerM3 = p.grades[validGrade] || p.grades["M40"] || 0;
    let rate = 0;
    if (p.item.includes("Cement")) rate = rawRates.cementRatePerTn;
    else if (p.item.includes("Flyash")) rate = rawRates.flyashRatePerTn;
    else if (p.item.includes("Sand")) rate = rawRates.sandRatePerTn;
    else if (p.item.includes("12.5mm")) rate = rawRates.agg12_5RatePerTn;
    else if (p.item.includes("20mm")) rate = rawRates.agg20RatePerTn;
    else if (p.item.includes("Admixture")) rate = rawRates.admixtureRatePerLtr;

    const amountPerM3 = qtyPerM3 * rate;
    const totalQtyForProduct = qtyPerM3 * safeVol;
    const totalAmount = totalQtyForProduct * rate;

    return {
      item: p.item,
      unit: p.unit,
      qtyPerM3,
      totalQtyForProduct: Math.round(totalQtyForProduct * 1000) / 1000,
      rate,
      amountPerM3: Math.round(amountPerM3 * 100) / 100,
      totalAmount: Math.round(totalAmount),
    };
  });

  const concreteCostPerM3 = mixConsumption.reduce((acc, it) => acc + it.amountPerM3, 0);
  const totalConcreteCost = concreteCostPerM3 * safeVol;

  // 2. Calculate Steel Rebar Cost
  const steelRatePerTn = rawRates?.steelRatePerTn || 55000.0;
  const totalSteelCost = safeSteel * steelRatePerTn;
  const steelRatePerKg = steelRatePerTn / 1000.0;

  // 3. Calculate Labour, Machinery, Consumables
  const totalMouldingCost = safeVol * labourRates.mouldingLabourPerM3;
  const totalRebarLabourCost = safeSteel * labourRates.rebarTyingLabourPerMT;
  const totalMachineryCost = safeVol * labourRates.machineryCranePerM3;
  const totalConsumablesCost = safeVol * labourRates.consumablesPerM3;
  const isTank = category === "Tanks";
  const waterproofingCost = isTank ? labourRates.waterproofingGasket : (labourRates.waterproofingGasket > 0 ? labourRates.waterproofingGasket * 0.5 : 0);

  // 4. Direct Factory Cost Subtotals (Transparent Rollup)
  const rawMaterialsCost = totalConcreteCost + totalSteelCost;
  const directLabourCost =
    totalMouldingCost +
    totalRebarLabourCost +
    totalMachineryCost +
    totalConsumablesCost +
    waterproofingCost;

  const directFactoryCost = rawMaterialsCost + directLabourCost;

  // 5. Overheads & Production Cost
  const overheadAmount = (directFactoryCost * overheadPct) / 100;
  const totalProductionCost = directFactoryCost + overheadAmount;

  // 6. Profit Margin & Selling Price (1: EX-FACTORY COST)
  const profitMarginAmount = (totalProductionCost * marginPct) / 100;
  const calculatedSellingPrice = Math.round(totalProductionCost + profitMarginAmount);

  // 7. Derived Rate calculation for Ex-Factory
  let derivedRate = calculatedSellingPrice;
  let derivedRateUnit = "/ Unit";

  if (isTank && capacityLitres && capacityLitres > 0) {
    derivedRate = Math.round((calculatedSellingPrice / capacityLitres) * 100) / 100;
    derivedRateUnit = "/ Litre";
  } else if (category === "Drains" || category === "Compound Walls") {
    derivedRate = Math.round((calculatedSellingPrice / 2) * 100) / 100;
    derivedRateUnit = "/ Rmt";
  }

  // 8. Scope 2: SUPPLY TO SITE (Ex-Factory + Freight)
  const transportFreightCost = siteRates.transportationFreight || 0;
  const supplyToSitePrice = calculatedSellingPrice + transportFreightCost;
  let supplyToSiteDerivedRate = supplyToSitePrice;
  if (isTank && capacityLitres && capacityLitres > 0) {
    supplyToSiteDerivedRate = Math.round((supplyToSitePrice / capacityLitres) * 100) / 100;
  } else if (category === "Drains" || category === "Compound Walls") {
    supplyToSiteDerivedRate = Math.round((supplyToSitePrice / 2) * 100) / 100;
  }

  // 9. Scope 3: INCLUDING ERECTION (Turnkey: Ex-Factory + Freight + Crane + Civil Works)
  const siteErectionOnlyCost =
    (siteRates.earthExcavationJCB || 0) +
    (siteRates.sandBeddingPCC || 0) +
    (siteRates.siteMobileCrane || 0) +
    (siteRates.backfillingCompaction || 0) +
    (siteRates.customSiteWorkCharges || 0);

  const totalSiteCivilCost = transportFreightCost + siteErectionOnlyCost;
  const turnkeyProjectPrice = calculatedSellingPrice + totalSiteCivilCost;

  let turnkeyDerivedRate = turnkeyProjectPrice;
  if (isTank && capacityLitres && capacityLitres > 0) {
    turnkeyDerivedRate = Math.round((turnkeyProjectPrice / capacityLitres) * 100) / 100;
  } else if (category === "Drains" || category === "Compound Walls") {
    turnkeyDerivedRate = Math.round((turnkeyProjectPrice / 2) * 100) / 100;
  }

  // 9. BOQ Table
  const boqItems: BOQCostItem[] = [
    {
      sno: 1,
      item: `High Durability Watertight Concrete (${validGrade} Grade)`,
      category: "Material",
      uom: "m³",
      qty: Math.round(safeVol * 100) / 100,
      unitRate: Math.round(concreteCostPerM3),
      amount: Math.round(totalConcreteCost),
      details: `${mixConsumption.map((c) => `${c.qtyPerM3}${c.unit} ${c.item.split(" ")[0]}`).join(", ")}`,
    },
    {
      sno: 2,
      item: "Thermo-Mechanically Treated Rebar Steel (Fe500D / Fe550)",
      category: "Material",
      uom: "MT",
      qty: Math.round(safeSteel * 1000) / 1000,
      unitRate: rawRates.steelRatePerTn,
      amount: Math.round(totalSteelCost),
      details: `${Math.round(safeSteel * 1000)} kg high-tensile reinforcement cage`,
    },
    {
      sno: 3,
      item: "Precast Moulding, Shuttering, Casting & Demoulding Labour",
      category: "Labour",
      uom: "m³",
      qty: Math.round(safeVol * 100) / 100,
      unitRate: labourRates.mouldingLabourPerM3,
      amount: Math.round(totalMouldingCost),
      details: "Precision steel mould setting, high frequency vibration & de-shuttering",
    },
    {
      sno: 4,
      item: "Rebar Cutting, Bending, Mesh & Cage Fabrication Labour",
      category: "Labour",
      uom: "MT",
      qty: Math.round(safeSteel * 1000) / 1000,
      unitRate: labourRates.rebarTyingLabourPerMT,
      amount: Math.round(totalRebarLabourCost),
      details: "CNC stirrup cutting/bending & anti-corrosive binding wire tying",
    },
    {
      sno: 5,
      item: "Plant Gantry Crane, Batching Plant & Heavy Handling Machinery",
      category: "Plant & Mach",
      uom: "m³",
      qty: Math.round(safeVol * 100) / 100,
      unitRate: labourRates.machineryCranePerM3,
      amount: Math.round(totalMachineryCost),
      details: "EOT crane yard handling & internal trailer shunting",
    },
    {
      sno: 6,
      item: "Watertight Hydrophobic Admixture & EPDM Gasket Sealant Joint",
      category: "Addon",
      uom: "Unit",
      qty: 1,
      unitRate: waterproofingCost,
      amount: Math.round(waterproofingCost),
      details: "Crystalline capillary waterproofing & swellable EPDM bar",
    },
    {
      sno: 7,
      item: "Steam Curing, Mould Release Oil, Lifting Anchors & Consumables",
      category: "Consumables",
      uom: "m³",
      qty: Math.round(safeVol * 100) / 100,
      unitRate: labourRates.consumablesPerM3,
      amount: Math.round(totalConsumablesCost),
      details: "2-Ton forged lifting anchors & bio-degradable shutter oil",
    },
  ];

  // 10. Cost Composition Percentages
  const grossTotal = calculatedSellingPrice || 1;
  const costComposition = {
    concretePercent: Math.max(1, Math.round((totalConcreteCost / grossTotal) * 100)),
    steelPercent: Math.max(1, Math.round((totalSteelCost / grossTotal) * 100)),
    labourPercent: Math.max(1, Math.round(((totalMouldingCost + totalRebarLabourCost) / grossTotal) * 100)),
    machineryConsumablesPercent: Math.max(1, Math.round(((totalMachineryCost + totalConsumablesCost + waterproofingCost) / grossTotal) * 100)),
    overheadPercent: Math.max(1, Math.round((overheadAmount / grossTotal) * 100)),
    marginPercent: Math.max(1, Math.round((profitMarginAmount / grossTotal) * 100)),
  };

  return {
    concreteCostPerM3: Math.round(concreteCostPerM3),
    totalConcreteCost: Math.round(totalConcreteCost),
    totalSteelCost: Math.round(totalSteelCost),
    totalMouldingCost: Math.round(totalMouldingCost),
    totalRebarLabourCost: Math.round(totalRebarLabourCost),
    totalMachineryCost: Math.round(totalMachineryCost),
    totalConsumablesCost: Math.round(totalConsumablesCost),
    waterproofingCost: Math.round(waterproofingCost),
    rawMaterialsCost: Math.round(rawMaterialsCost),
    directLabourCost: Math.round(directLabourCost),
    steelRatePerKg,
    steelRatePerTn,
    directFactoryCost: Math.round(directFactoryCost),
    overheadPercent: overheadPct,
    overheadAmount: Math.round(overheadAmount),
    totalProductionCost: Math.round(totalProductionCost),
    profitMarginPercent: marginPct,
    profitMarginAmount: Math.round(profitMarginAmount),

    // 1) Scope 1: Ex-Factory Cost
    calculatedSellingPrice,
    derivedRate,
    derivedRateUnit,
    exFactoryPrice: calculatedSellingPrice,
    exFactoryDerivedRate: derivedRate,

    // 2) Scope 2: Supply to Site (Ex-Factory + Freight)
    transportFreightCost: Math.round(transportFreightCost),
    supplyToSitePrice: Math.round(supplyToSitePrice),
    supplyToSiteDerivedRate,

    // 3) Scope 3: Including Erection (Turnkey)
    siteErectionCosts: siteRates,
    siteErectionOnlyCost: Math.round(siteErectionOnlyCost),
    totalSiteCivilCost: Math.round(totalSiteCivilCost),
    totalSiteErectionCost: Math.round(totalSiteCivilCost),
    turnkeyProjectPrice: Math.round(turnkeyProjectPrice),
    turnkeyDerivedRate,

    boqItems,
    mixConsumption,
    costComposition,
  };
}

export interface StandardTankOption {
  capacityLabel: string;
  capacityLitres: number;
  dimensions: string;
  lengthM: number;
  widthM: number;
  heightM: number;
  dutyType: string;
  defaultDescription: string;
  hsnSac: string;
}

export const STANDARD_TANK_OPTIONS: StandardTankOption[] = [
  {
    capacityLabel: "6 KL",
    capacityLitres: 6000,
    dimensions: "2.0m x 1.5m x 2.0m (Inner)",
    lengthM: 2.0,
    widthM: 1.5,
    heightM: 2.0,
    dutyType: "Heavy & Medium",
    defaultDescription: "6000 Ltrs/Water Tank/Rectangular/Heavy & Medium Duty/With Cover\n6 KL Tank size LX W X H = 2.0 m X 1.5 m X 2.0 m ( Inner size )",
    hsnSac: "68109100",
  },
  {
    capacityLabel: "10.5 KL",
    capacityLitres: 10500,
    dimensions: "3.0m x 1.8m x 2.0m (Inner)",
    lengthM: 3.0,
    widthM: 1.8,
    heightM: 2.0,
    dutyType: "Heavy & Medium",
    defaultDescription: "10500 Ltrs/Water Tank/Rectangular/Heavy & Medium Duty/With Cover\n10.5 KL Tank size LX W X H = 3.0 m X 1.8 m X 2.0 m ( Inner size )",
    hsnSac: "68109100",
  },
  {
    capacityLabel: "12.5 KL",
    capacityLitres: 12500,
    dimensions: "3.0m x 1.8m x 2.4m (Inner)",
    lengthM: 3.0,
    widthM: 1.8,
    heightM: 2.4,
    dutyType: "Heavy & Medium",
    defaultDescription: "12500 Ltrs/Water Tank/Rectangular/Heavy & Medium Duty/With Cover\n12.5 KL Tank size LX W X H = 3.0 m X 1.8 m X 2.4 m ( Inner size )",
    hsnSac: "68109100",
  },
  {
    capacityLabel: "15 KL",
    capacityLitres: 15000,
    dimensions: "3.0m x 2.5m x 2.0m (Inner)",
    lengthM: 3.0,
    widthM: 2.5,
    heightM: 2.0,
    dutyType: "Heavy",
    defaultDescription: "15000 Ltrs/Water Tank/Rectangular/Heavy Duty/With Cover\n15 KL Tank size LX W X H = 3.0 m X 2.5 m X 2.0 m ( Inner size )",
    hsnSac: "68109100",
  },
  {
    capacityLabel: "21 KL",
    capacityLitres: 21000,
    dimensions: "3.5m x 2.5m x 2.5m (Inner)",
    lengthM: 3.5,
    widthM: 2.5,
    heightM: 2.5,
    dutyType: "Heavy",
    defaultDescription: "21000 Ltrs/Water Tank/Rectangular/Heavy Duty/With Cover\n21 KL Tank size LX W X H = 3.5 m X 2.5 m X 2.5 m ( Inner size )",
    hsnSac: "68109100",
  },
  {
    capacityLabel: "25 KL",
    capacityLitres: 25000,
    dimensions: "3.5m x 2.5m x 3.0m (Inner)",
    lengthM: 3.5,
    widthM: 2.5,
    heightM: 3.0,
    dutyType: "Heavy",
    defaultDescription: "25000 Ltrs/Water Tank/Rectangular/Heavy Duty/With Cover\n25 KL Tank size LX W X H = 3.5 m X 2.5 m X 3.0 m ( Inner size )",
    hsnSac: "68109100",
  },
  {
    capacityLabel: "30 KL",
    capacityLitres: 30000,
    dimensions: "4.0m x 2.5m x 3.0m (Inner)",
    lengthM: 4.0,
    widthM: 2.5,
    heightM: 3.0,
    dutyType: "Heavy",
    defaultDescription: "30000 Ltrs/Water Tank/Rectangular/Heavy Duty/With Cover\n30 KL Tank size LX W X H = 4.0 m X 2.5 m X 3.0 m ( Inner size )",
    hsnSac: "68109100",
  },
  {
    capacityLabel: "45 KL",
    capacityLitres: 45000,
    dimensions: "6.0m x 2.5m x 3.0m (Inner)",
    lengthM: 6.0,
    widthM: 2.5,
    heightM: 3.0,
    dutyType: "Heavy",
    defaultDescription: "45000 Ltrs/Water Tank/Rectangular/Heavy Duty/With Cover\n45 KL Tank size LX W X H = 6.0 m X 2.5 m X 3.0 m ( Inner size )",
    hsnSac: "68109100",
  },
  {
    capacityLabel: "50 KL",
    capacityLitres: 50000,
    dimensions: "6.7m x 2.5m x 3.0m (Inner)",
    lengthM: 6.7,
    widthM: 2.5,
    heightM: 3.0,
    dutyType: "Heavy",
    defaultDescription: "50000 Ltrs/Water Tank/Rectangular/Heavy Duty/With Cover\n50 KL Tank size LX W X H = 6.7 m X 2.5 m X 3.0 m ( Inner size )",
    hsnSac: "68109100",
  },
  {
    capacityLabel: "Custom Tank",
    capacityLitres: 10000,
    dimensions: "Custom Dimensions",
    lengthM: 3.0,
    widthM: 2.0,
    heightM: 2.0,
    dutyType: "Custom Duty",
    defaultDescription: "Custom Capacity Water Tank/Rectangular/Heavy Duty/With Cover",
    hsnSac: "68109100",
  },
];

export function getStandardTankDetails(nameOrCap: string | number) {
  const str = String(nameOrCap || "").trim().toLowerCase();
  if (str.includes("6000") || str.includes("6 kl") || str === "6") {
    return {
      name: "6 KL",
      dimensions: "2.0m x 1.5m x 2.0m",
      capacityLitres: 6000,
      lengthM: 2.0,
      widthM: 1.5,
      heightM: 2.0,
      dutyType: "Heavy & Medium",
      volume: 2.42,
      steelWeight: 0.303,
      weight: "5.8 Tons",
    };
  }
  if (str.includes("10500") || str.includes("10.5 kl") || str.includes("10.5")) {
    return {
      name: "10.5 KL",
      dimensions: "3.0m x 1.8m x 2.0m",
      capacityLitres: 10500,
      lengthM: 3.0,
      widthM: 1.8,
      heightM: 2.0,
      dutyType: "Heavy & Medium",
      volume: 3.85,
      steelWeight: 0.450,
      weight: "9.2 Tons",
    };
  }
  if (str.includes("12500") || str.includes("12.5 kl") || str.includes("12.5")) {
    return {
      name: "12.5 KL",
      dimensions: "3.0m x 1.8m x 2.4m",
      capacityLitres: 12500,
      lengthM: 3.0,
      widthM: 1.8,
      heightM: 2.4,
      dutyType: "Heavy & Medium",
      volume: 4.35,
      steelWeight: 0.520,
      weight: "10.4 Tons",
    };
  }
  if (str.includes("15000") || str.includes("15 kl") || str === "15") {
    return {
      name: "15 KL",
      dimensions: "3.0m x 2.5m x 2.0m",
      capacityLitres: 15000,
      lengthM: 3.0,
      widthM: 2.5,
      heightM: 2.0,
      dutyType: "Heavy",
      volume: 5.10,
      steelWeight: 0.610,
      weight: "12.2 Tons",
    };
  }
  if (str.includes("21000") || str.includes("21 kl") || str === "21") {
    return {
      name: "21 KL",
      dimensions: "3.5m x 2.5m x 2.5m",
      capacityLitres: 21000,
      lengthM: 3.5,
      widthM: 2.5,
      heightM: 2.5,
      dutyType: "Heavy",
      volume: 6.40,
      steelWeight: 0.780,
      weight: "15.4 Tons",
    };
  }
  if (str.includes("25000") || str.includes("25 kl") || str === "25") {
    return {
      name: "25 KL",
      dimensions: "3.5m x 2.5m x 3.0m",
      capacityLitres: 25000,
      lengthM: 3.5,
      widthM: 2.5,
      heightM: 3.0,
      dutyType: "Heavy",
      volume: 7.35,
      steelWeight: 0.920,
      weight: "17.6 Tons",
    };
  }
  if (str.includes("30000") || str.includes("30 kl") || str === "30") {
    return {
      name: "30 KL",
      dimensions: "4.0m x 2.5m x 3.0m",
      capacityLitres: 30000,
      lengthM: 4.0,
      widthM: 2.5,
      heightM: 3.0,
      dutyType: "Heavy",
      volume: 8.20,
      steelWeight: 1.050,
      weight: "19.7 Tons",
    };
  }
  if (str.includes("45000") || str.includes("45 kl") || str === "45") {
    return {
      name: "45 KL",
      dimensions: "6.0m x 2.5m x 3.0m",
      capacityLitres: 45000,
      lengthM: 6.0,
      widthM: 2.5,
      heightM: 3.0,
      dutyType: "Heavy",
      volume: 11.50,
      steelWeight: 1.520,
      weight: "27.6 Tons",
    };
  }
  if (str.includes("50000") || str.includes("50 kl") || str === "50") {
    return {
      name: "50 KL",
      dimensions: "6.7m x 2.5m x 3.0m",
      capacityLitres: 50000,
      lengthM: 6.7,
      widthM: 2.5,
      heightM: 3.0,
      dutyType: "Heavy",
      volume: 12.60,
      steelWeight: 1.680,
      weight: "30.2 Tons",
    };
  }
  return null;
}

export function normalizeProductSpecs(product: StandardProduct): StandardProduct {
  if (!product) return product;
  const isTank =
    product.category === "Tanks" ||
    (product.name && product.name.toLowerCase().includes("tank")) ||
    (product.subCategory && product.subCategory.toLowerCase().includes("tank"));

  if (isTank && !isRevitBimProduct(product)) {
    const std = getStandardTankDetails(product.name || product.capacity_litres || "");
    if (std) {
      const needsDimUpdate =
        !product.dimensions ||
        product.dimensions === "3.0m x 2.0m x 1.5m" ||
        product.dimensions.includes("3.0m x 2.0m x 1.5m") ||
        product.dimensions === "3 m X 2 m X 1.5 m";
      const currentDims = (needsDimUpdate ? std.dimensions : product.dimensions) || std.dimensions;
      return {
        ...product,
        dimensions: currentDims,
        capacity_litres: product.capacity_litres || std.capacityLitres,
        load_rating: product.load_rating || std.dutyType,
        specs: {
          ...(product.specs || {}),
          dimensions: currentDims,
          concreteGrade: product.specs?.concreteGrade || product.concrete_grade || "M40",
          loadRating: product.specs?.loadRating || std.dutyType,
          volume: product.specs?.volume || product.volume || std.volume,
          steelWeight: product.specs?.steelWeight || product.steel_weight || std.steelWeight,
          weight: product.specs?.weight || product.weight || std.weight,
        },
      };
    }
  }
  return product;
}

export function parseProductWeightTonnes(
  weightStr?: string | number,
  volumeM3?: number,
  capacityLitres?: number,
  fallback: number = 12.0
): number {
  if (typeof weightStr === "number" && weightStr > 0) return weightStr;
  if (typeof weightStr === "string" && weightStr.trim()) {
    const match = weightStr.match(/([0-9]+(\.[0-9]+)?)/);
    if (match) {
      const val = parseFloat(match[1]);
      if (!isNaN(val) && val > 0) return val;
    }
  }
  if (volumeM3 && volumeM3 > 0) {
    return Math.round(volumeM3 * 2.45 * 10) / 10;
  }
  if (capacityLitres && capacityLitres > 0) {
    return Math.round((capacityLitres / 1000) * 1.14 * 10) / 10;
  }
  return fallback;
}

export function getRecommendedCraneSpecs(singlePieceWeightTonnes: number): {
  craneLabel: string;
  recommendedTonnage: number;
  estimatedHireCost: number;
  safetyMarginNote: string;
} {
  if (singlePieceWeightTonnes <= 4) {
    return {
      craneLabel: "15T - 25T Hydra / Mobile Crane",
      recommendedTonnage: 25,
      estimatedHireCost: 12000,
      safetyMarginNote: "Suitable for light drain / chamber elements up to 4 MT at 8m radius",
    };
  }
  if (singlePieceWeightTonnes <= 14) {
    return {
      craneLabel: "50T Telescopic Mobile Crane",
      recommendedTonnage: 50,
      estimatedHireCost: 20000,
      safetyMarginNote: "Standard 50T telescopic mobile crane with certified 4-point lifting slings",
    };
  }
  if (singlePieceWeightTonnes <= 25) {
    return {
      craneLabel: "70T - 80T Heavy Mobile Crane",
      recommendedTonnage: 80,
      estimatedHireCost: 35000,
      safetyMarginNote: "Heavy 70T/80T crane with outrigger steel mats for deep pit placement",
    };
  }
  return {
    craneLabel: "100T - 150T Super Heavy Crane",
    recommendedTonnage: 100,
    estimatedHireCost: 55000,
    safetyMarginNote: "Heavy duty tandem/all-terrain crane required for >25 MT monolithic tanks",
  };
}

export function numberToIndianWords(num: number): string {
  if (!num || isNaN(num) || num <= 0) return "Zero";

  const a = [
    "", "One ", "Two ", "Three ", "Four ", "Five ", "Six ", "Seven ", "Eight ", "Nine ", "Ten ",
    "Eleven ", "Twelve ", "Thirteen ", "Fourteen ", "Fifteen ", "Sixteen ", "Seventeen ", "Eighteen ", "Nineteen "
  ];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  const roundNum = Math.round(num);
  const str = ("000000000" + roundNum).substr(-9);
  const crore = parseInt(str.substr(0, 2), 10);
  const lakh = parseInt(str.substr(2, 2), 10);
  const thousand = parseInt(str.substr(4, 2), 10);
  const hundred = parseInt(str.substr(6, 1), 10);
  const n = parseInt(str.substr(7, 2), 10);

  let words = "";

  if (crore > 0) {
    words += (crore < 20 ? a[crore] : b[Math.floor(crore / 10)] + " " + a[crore % 10]) + "Crore ";
  }
  if (lakh > 0) {
    words += (lakh < 20 ? a[lakh] : b[Math.floor(lakh / 10)] + " " + a[lakh % 10]) + "Lakh ";
  }
  if (thousand > 0) {
    words += (thousand < 20 ? a[thousand] : b[Math.floor(thousand / 10)] + " " + a[thousand % 10]) + "Thousand ";
  }
  if (hundred > 0) {
    words += a[hundred] + "Hundred ";
  }
  if (n > 0) {
    words += (words !== "" ? "" : "") + (n < 20 ? a[n] : b[Math.floor(n / 10)] + " " + a[n % 10]);
  }

  return words.trim();
}

export interface ScopeOfWorkItem {
  id?: string;
  item: string;
  inclusion: boolean;
  exclusion: boolean;
}

export function getScopeOfWorkForQuotationType(type: QuotationScopeType = "EX_FACTORY"): ScopeOfWorkItem[] {
  switch (type) {
    case "EX_FACTORY":
      return [
        { item: "Design of all standard products, which are in the list of VME Products Brochure", inclusion: true, exclusion: false },
        { item: "Manufacturing with high durability watertight concrete & IS standard rebar cage", inclusion: true, exclusion: false },
        { item: "Factory yard heavy handling & loading onto client's trailer", inclusion: true, exclusion: false },
        { item: "Transportation from VME factory to the designated site", inclusion: false, exclusion: true },
        { item: "Erection of the Tank at site – supervisor", inclusion: false, exclusion: true },
        { item: "Required crane, tools and tackles for unloading the Tank at site", inclusion: false, exclusion: true },
        { item: "Choice of trailer that can move inside the site to be chosen by the client", inclusion: false, exclusion: true },
        { item: "Necessary safety harness for unloading the Tank at site.", inclusion: false, exclusion: true },
        { item: "Power supply for using power tools, necessary lighting arrangements or for any other purpose while erection of the Tank", inclusion: false, exclusion: true },
        { item: "Excavation of the pits, sand cushion bedding & dewatering", inclusion: false, exclusion: true }
      ];
    case "SUPPLY_TO_SITE":
      return [
        { item: "Design of all standard products, which are in the list of VME Products Brochure", inclusion: true, exclusion: false },
        { item: "Manufacturing with high durability watertight concrete & IS standard rebar cage", inclusion: true, exclusion: false },
        { item: "Factory yard loading & heavy multi-axle trailer freight haulage to project site", inclusion: true, exclusion: false },
        { item: "Transportation from VME factory to the designated site", inclusion: true, exclusion: false },
        { item: "Erection of the Tank at site – supervisor", inclusion: false, exclusion: true },
        { item: "Required crane, tools and tackles for unloading the Tank at site", inclusion: false, exclusion: true },
        { item: "Road clearance & site access for heavy trailer movement (provided by client)", inclusion: true, exclusion: false },
        { item: "Necessary safety harness for unloading the Tank at site.", inclusion: false, exclusion: true },
        { item: "Power supply for using power tools or site lighting", inclusion: false, exclusion: true },
        { item: "Excavation of pits, sand cushion bedding, backfilling & dewatering", inclusion: false, exclusion: true }
      ];
    case "INCLUDING_ERECTION":
      return [
        { item: "Design of all standard products, which are in the list of VME Products Brochure", inclusion: true, exclusion: false },
        { item: "Manufacturing with high durability watertight concrete & IS standard rebar cage", inclusion: true, exclusion: false },
        { item: "Transportation from VME factory to the designated site (Heavy Trailer)", inclusion: true, exclusion: false },
        { item: "Erection of the Tank at site – VME Certified Site Supervisor", inclusion: true, exclusion: false },
        { item: "Required 50T crane, tools, wire slings and tackles for unloading & pit positioning", inclusion: true, exclusion: false },
        { item: "Necessary safety harness, rigging PPE & certified lifting gear", inclusion: true, exclusion: false },
        { item: "Sand cushion bedding & PCC levelling base preparation", inclusion: true, exclusion: false },
        { item: "Excavation of pit, perimeter backfilling & mechanical compaction", inclusion: true, exclusion: false },
        { item: "Watertight EPDM joint sealing & 24-hr hydrostatic leak testing", inclusion: true, exclusion: false },
        { item: "Power supply, testing water supply & site access clearance (provided by client)", inclusion: false, exclusion: true }
      ];
  }
}

export const DEFAULT_SCOPE_OF_WORK: ScopeOfWorkItem[] = getScopeOfWorkForQuotationType("EX_FACTORY");

export interface ProductEnquiry {
  id: string;
  enquiry_no: string; // e.g. ENQ-2026-001
  quote_no?: string; // e.g. QUO/26-27/00229/1
  enquiry_date: string; // YYYY-MM-DD
  enquiry_type?: "Product" | "Project";
  product_category?: SalesProductCategory | string;
  product_type?: string;
  quotation_type?: QuotationScopeType; // "EX_FACTORY" | "SUPPLY_TO_SITE" | "INCLUDING_ERECTION"
  customer_name: string;
  address_line1: string;
  address_line2: string;
  city: string;
  pincode: string;
  state: string;
  contact_salutation: "Mr." | "Ms." | "Mrs." | "Dr." | "Er.";
  contact_person: string;
  mobile: string;
  email: string;
  landline: string;
  project_name: string;
  site_location: string;
  product_categories: string[];
  items_requested: {
    product_id?: string;
    product_name: string;
    category: string;
    tank_capacity?: string;
    capacity_litres?: number;
    description?: string;
    hsn_sac?: string;
    qty: number;
    unit: string;
    dimensions?: string;
    rate_per_unit?: number; // e.g. 15 for ₹15/litre
    taxable_amount?: number; // e.g. 157500
    target_rate?: number;
    spec_notes?: string;
  }[];
  sub_total?: number;
  transport_charges?: number;
  transport_km_range?: number;
  transport_vehicle_count?: number;
  transport_rate_per_km?: number;
  erection_crane_cost?: number;
  erection_manpower_cost?: number;
  erection_other_cost?: number;
  erection_charges?: number;
  gst_amount?: number;
  grand_total?: number;
  estimated_value: number;
  target_delivery_date: string;
  source?: "Direct Client" | "Architect" | "Tender / RFQ" | "Existing Client" | "Website" | "Referral" | string;
  priority?: "High" | "Medium" | "Low";
  status: string;
  terms_validity?: string;
  terms_delivery?: string;
  scope_of_work?: ScopeOfWorkItem[];
  material_concrete_grade?: string;
  material_steel_grade?: string;
  payment_terms_advance?: string;
  payment_terms_balance?: string;
  gst_no?: string;
  validity?: string;
  delivery_terms?: string;
  concrete_grade?: string;
  steel_grade?: string;
  payment_advance?: string;
  payment_balance?: string;
  assigned_to?: string;
  notes?: string;
  created_at?: string;
  updated_at?: string;
}

export interface CustomerQuotation {
  id: string;
  quote_no: string; // e.g. QT-2026-001
  enquiry_id?: string;
  enquiry_no?: string;
  enquiry_type?: "Product" | "Project";
  product_category?: SalesProductCategory | string;
  quotation_type?: QuotationScopeType;
  client_name: string;
  customer_address?: {
    address_line1: string;
    address_line2: string;
    city: string;
    pincode: string;
    state: string;
  };
  contact_info?: {
    salutation: string;
    contact_person: string;
    mobile: string;
    email: string;
    landline: string;
  };
  project_title: string;
  site_location: string;
  quote_date: string;
  valid_until: string;
  margin_percent: number;
  ex_factory_amount?: number;
  transport_km_range?: number;
  transport_vehicle_count?: number;
  transport_rate_per_km?: number;
  transport_cost: number;
  erection_crane_cost?: number;
  erection_manpower_cost?: number;
  erection_other_cost?: number;
  erection_cost: number;
  status: "Draft" | "Sent" | "Client Approved" | "Converted to Work Order" | "Rejected";
  converted_work_order_id?: string;
  converted_project_code?: string;
  items: {
    product_id: string;
    product_name: string;
    category: string;
    qty: number;
    unit_rate: number;
    total_amount: number;
    specs: any;
  }[];
  total_taxable: number;
  gst_amount: number;
  grand_total: number;
  terms?: string;
  delivery_terms?: string;
  scope_of_work?: ScopeOfWorkItem[];
  created_at?: string;
}

export interface ProductWorkOrder {
  id: string;
  work_order_no: string; // e.g. PWO-2026-001
  quotation_id: string;
  quotation_no: string;
  enquiry_no?: string;
  customer_name: string;
  customer_po_no: string; // Client's Official Purchase Order reference
  customer_po_date: string;
  project_name: string;
  site_location: string;
  delivery_deadline: string;
  customer_address: {
    address_line1: string;
    address_line2: string;
    city: string;
    pincode: string;
    state: string;
  };
  contact_info: {
    salutation: string;
    contact_person: string;
    mobile: string;
    email: string;
    landline: string;
  };
  contract_value: number;
  advance_amount: number;
  advance_status: "Pending" | "Partially Received" | "Received" | "Fully Received";
  status: "Work Order Received" | "Drawings In Progress" | "Approved for Production" | "In Production" | "Dispatched" | "Completed";
  erp_project_code?: string;
  items: {
    product_id: string;
    product_name: string;
    category: string;
    qty: number;
    unit_rate: number;
    total_amount: number;
    specs: any;
  }[];
  scope_of_work?: string;
  payment_milestones?: string;
  special_instructions?: string;
  created_at?: string;
}

const LOCAL_PRODUCTS_KEY = "precast_product_library_items";
const LOCAL_ENQUIRIES_KEY = "precast_product_enquiries_list";
const LOCAL_QUOTES_KEY = "precast_customer_quotations";
const LOCAL_WORK_ORDERS_KEY = "precast_product_work_orders_list";

export const SALES_PRODUCT_CATEGORIES = [
  "Water Tank",
  "Drain",
  "Compound Wall",
  "Modular Units",
  "Toilets",
] as const;

export type SalesProductCategory = (typeof SALES_PRODUCT_CATEGORIES)[number];

export function mapSalesCategoryToLibraryCategory(cat: string): StandardProduct["category"] {
  const c = (cat || "").toLowerCase();
  if (c.includes("tank") || c.includes("water")) return "Tanks";
  if (c.includes("drain") || c.includes("culvert") || c.includes("duct")) return "Drains";
  if (c.includes("compound") || c.includes("wall")) return "Compound Walls";
  if (c.includes("modular") || c.includes("room") || c.includes("unit") || c.includes("cabin")) return "Modular Rooms";
  if (c.includes("toilet") || c.includes("pod") || c.includes("sanitat")) return "Toilets";
  return "Custom";
}

export function mapLibraryCategoryToSalesCategory(cat: string): SalesProductCategory {
  if (cat === "Tanks" || cat === "Water Tanks") return "Water Tank";
  if (cat === "Drains" || cat === "U-Drains" || cat === "Ducts" || cat === "Chambers") return "Drain";
  if (cat === "Compound Walls") return "Compound Wall";
  if (cat === "Modular Rooms") return "Modular Units";
  if (cat === "Toilets" || cat === "Modular Toilets") return "Toilets";
  return "Water Tank";
}

export const INITIAL_STANDARD_PRODUCTS: StandardProduct[] = [];

// ==========================================
// 1. STANDARD PRODUCT LIBRARY FUNCTIONS (3-TIER SYNC)
// ==========================================
export function formatProductForSupabase(prod: any) {
  const specs = prod.specs || {};
  const drawingFileName = prod.drawing_file_name || specs.drawing_file_name || "";
  const drawingFileUrl = prod.drawing_file_url || specs.drawing_file_url || "";
  const drawingNumber = prod.drawing_number || specs.drawing_number || "";
  const drawingTitle = prod.drawing_title || specs.drawing_title || "";
  const drawings = prod.drawings || specs.drawings || [];

  return {
    id: prod.id,
    code: prod.code,
    name: prod.name,
    category: prod.category,
    sub_category: prod.sub_category || prod.subCategory || "",
    price: Number(prod.price || prod.default_rate || 0),
    unit: prod.unit || "unit",
    rate_type: prod.rate_type || "per_unit",
    capacity_litres: prod.capacity_litres ? Number(prod.capacity_litres) : null,
    dimensions: prod.dimensions || specs.dimensions || "",
    concrete_grade: prod.concrete_grade || specs.concreteGrade || "M40",
    volume: prod.volume !== undefined ? Number(prod.volume) : (specs.volume ? Number(specs.volume) : null),
    steel_weight: prod.steel_weight !== undefined ? Number(prod.steel_weight) : (specs.steelWeight ? Number(specs.steelWeight) : null),
    weight: prod.weight || specs.weight || "",
    surface_area: prod.surface_area !== undefined ? Number(prod.surface_area) : (specs.surfaceArea ? Number(specs.surfaceArea) : null),
    load_rating: prod.load_rating || specs.loadRating || "Heavy Duty",
    features: prod.features || specs.features || "",
    hsn_sac: prod.hsn_sac || "68109100",
    default_description: prod.default_description || "",
    specs: {
      ...specs,
      drawing_file_name: drawingFileName,
      drawing_file_url: drawingFileUrl,
      drawing_number: drawingNumber,
      drawing_title: drawingTitle,
      drawings: drawings,
      rate_analysis_data: prod.rate_analysis_data || specs.rate_analysis_data,
      table_rate_breakdown: prod.table_rate_breakdown || specs.table_rate_breakdown,
      element_payload: prod.element_payload || specs.element_payload || [],
    },
    mould_data: prod.mould_data || {},
    steel_data: prod.steel_data || {},
    created_at: prod.created_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: any;
  const timeoutPromise = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  return Promise.race([
    promise.then((res) => {
      clearTimeout(timer);
      return res;
    }).catch(() => {
      clearTimeout(timer);
      return fallback;
    }),
    timeoutPromise,
  ]);
}

const MOCK_PRODUCT_PREFIXES = ["prod-tk-", "prod-dr-", "prod-cw-", "prod-mod-", "prod-tlt-"];
const isMockProductId = (id?: string) => !id || MOCK_PRODUCT_PREFIXES.some((prefix) => id.startsWith(prefix));

export const isRevitBimProduct = (p: any) => {
  if (!p) return false;
  if (p.code && p.code.startsWith("BIM-")) return true;
  if (p.id && (p.id.startsWith("bim-prod-") || p.id.startsWith("prod-bim-") || p.id.startsWith("bim-"))) return true;
  if (p.specs?.sourceModel?.toLowerCase().includes(".rvt") || p.specs?.sourceProject?.toLowerCase().includes("revit")) return true;
  return false;
};

export const INITIAL_REVIT_STANDARD_PRODUCTS: StandardProduct[] = [];

export interface TankAssemblyPieceSpec {
  pieceCode: string;
  name: string;
  type: string;
  dimensions: string;
  sharePercent: number;
  rate: number;
}

export interface ConfiguratorTankSpec {
  id: string;
  code: string;
  name: string;
  kl: number;
  pieceCount: 2 | 6;
  capacityLitres: number;
  dimensions: string;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  wallThicknessMm: number;
  baseThicknessMm: number;
  roofThicknessMm: number;
  defaultRatePerLitre: number;
  totalEstimatedRate: number;
  bodyRatePercent: number; // e.g. 80
  coverRatePercent: number; // e.g. 20
  bodyName: string;
  bodyDimensions: string;
  coverName: string;
  coverDimensions: string;
}

export const CONFIGURATOR_STANDARD_TANKS: ConfiguratorTankSpec[] = [
  {
    id: "tank-cfg-6kl",
    code: "TNK-06KL",
    name: "Precast Water Tank - 6 KL (2-Piece Assembly)",
    kl: 6,
    pieceCount: 2,
    capacityLitres: 6000,
    dimensions: "2.0m x 1.5m x 2.0m",
    lengthMm: 2000,
    widthMm: 1500,
    heightMm: 2000,
    wallThicknessMm: 100,
    baseThicknessMm: 150,
    roofThicknessMm: 120,
    defaultRatePerLitre: 15,
    totalEstimatedRate: 90000,
    bodyRatePercent: 80,
    coverRatePercent: 20,
    bodyName: "Precast Tank Base - 6 KL",
    bodyDimensions: "2.20m x 1.70m x 2.15m (100mm wall, 150mm base)",
    coverName: "Precast Tank Coverslab - 6 KL (with Manhole Opening)",
    coverDimensions: "2.20m x 1.70m x 120mm (600mm opening)",
  },
  {
    id: "tank-cfg-10-5kl",
    code: "TNK-10.5KL",
    name: "Precast Water Tank - 10.5 KL (2-Piece Assembly)",
    kl: 10.5,
    pieceCount: 2,
    capacityLitres: 10500,
    dimensions: "3.0m x 1.8m x 2.0m",
    lengthMm: 3000,
    widthMm: 1800,
    heightMm: 2000,
    wallThicknessMm: 100,
    baseThicknessMm: 150,
    roofThicknessMm: 120,
    defaultRatePerLitre: 14,
    totalEstimatedRate: 147000,
    bodyRatePercent: 80,
    coverRatePercent: 20,
    bodyName: "Precast Tank Base - 10.5 KL",
    bodyDimensions: "3.20m x 2.00m x 2.15m (100mm wall, 150mm base)",
    coverName: "Precast Tank Coverslab - 10.5 KL (with Manhole Opening)",
    coverDimensions: "3.20m x 2.00m x 120mm (600mm opening)",
  },
  {
    id: "tank-cfg-12-5kl",
    code: "TNK-12.5KL",
    name: "Precast Water Tank - 12.5 KL (2-Piece Assembly)",
    kl: 12.5,
    pieceCount: 2,
    capacityLitres: 12500,
    dimensions: "3.0m x 1.8m x 2.4m",
    lengthMm: 3000,
    widthMm: 1800,
    heightMm: 2400,
    wallThicknessMm: 100,
    baseThicknessMm: 150,
    roofThicknessMm: 120,
    defaultRatePerLitre: 13.5,
    totalEstimatedRate: 168750,
    bodyRatePercent: 80,
    coverRatePercent: 20,
    bodyName: "Precast Tank Base - 12.5 KL",
    bodyDimensions: "3.20m x 2.00m x 2.55m (100mm wall, 150mm base)",
    coverName: "Precast Tank Coverslab - 12.5 KL (with Manhole Opening)",
    coverDimensions: "3.20m x 2.00m x 120mm (600mm opening)",
  },
  {
    id: "tank-cfg-15kl",
    code: "TNK-15KL",
    name: "Precast Water Tank - 15 KL (6-Piece Assembly)",
    kl: 15,
    pieceCount: 6,
    capacityLitres: 15000,
    dimensions: "3.0m x 2.5m x 2.0m",
    lengthMm: 3000,
    widthMm: 2500,
    heightMm: 2000,
    wallThicknessMm: 150,
    baseThicknessMm: 200,
    roofThicknessMm: 150,
    defaultRatePerLitre: 13,
    totalEstimatedRate: 195000,
    bodyRatePercent: 0,
    coverRatePercent: 0,
    bodyName: "Precast Tank Base Slab - 15 KL",
    bodyDimensions: "3.60m x 3.10m x 200mm (Raft Base Slab)",
    coverName: "Precast Tank Coverslab SS-02 - 15 KL (with Manhole Opening)",
    coverDimensions: "3.30m x 2.80m x 150mm (600mm opening)",
  },
  {
    id: "tank-cfg-20kl",
    code: "TNK-20KL",
    name: "Precast Water Tank - 20 KL (6-Piece Assembly)",
    kl: 20,
    pieceCount: 6,
    capacityLitres: 20000,
    dimensions: "3.5m x 2.5m x 2.3m",
    lengthMm: 3500,
    widthMm: 2500,
    heightMm: 2300,
    wallThicknessMm: 150,
    baseThicknessMm: 200,
    roofThicknessMm: 150,
    defaultRatePerLitre: 12.5,
    totalEstimatedRate: 250000,
    bodyRatePercent: 0,
    coverRatePercent: 0,
    bodyName: "Precast Tank Base Slab - 20 KL",
    bodyDimensions: "4.10m x 3.10m x 200mm (Raft Base Slab)",
    coverName: "Precast Tank Coverslab SS-02 - 20 KL (with Manhole Opening)",
    coverDimensions: "3.80m x 2.80m x 150mm (600mm opening)",
  },
  {
    id: "tank-cfg-21kl",
    code: "TNK-21KL",
    name: "Precast Water Tank - 21 KL (6-Piece Assembly)",
    kl: 21,
    pieceCount: 6,
    capacityLitres: 21000,
    dimensions: "3.5m x 2.5m x 2.5m",
    lengthMm: 3500,
    widthMm: 2500,
    heightMm: 2500,
    wallThicknessMm: 175,
    baseThicknessMm: 200,
    roofThicknessMm: 150,
    defaultRatePerLitre: 12.25,
    totalEstimatedRate: 257250,
    bodyRatePercent: 0,
    coverRatePercent: 0,
    bodyName: "Precast Tank Base Slab - 21 KL",
    bodyDimensions: "4.15m x 3.15m x 200mm (Raft Base Slab)",
    coverName: "Precast Tank Coverslab SS-02 - 21 KL (with Manhole Opening)",
    coverDimensions: "3.85m x 2.85m x 150mm (600mm opening)",
  },
  {
    id: "tank-cfg-25kl",
    code: "TNK-25KL",
    name: "Precast Water Tank - 25 KL (6-Piece Assembly)",
    kl: 25,
    pieceCount: 6,
    capacityLitres: 25000,
    dimensions: "3.5m x 2.5m x 3.0m",
    lengthMm: 3500,
    widthMm: 2500,
    heightMm: 3000,
    wallThicknessMm: 175,
    baseThicknessMm: 200,
    roofThicknessMm: 150,
    defaultRatePerLitre: 12,
    totalEstimatedRate: 300000,
    bodyRatePercent: 80,
    coverRatePercent: 20,
    bodyName: "Precast Tank Base Slab - 25 KL",
    bodyDimensions: "4.15m x 3.15m x 200mm (Raft Base Slab)",
    coverName: "Precast Tank Coverslab SS-02 - 25 KL (with Manhole Opening)",
    coverDimensions: "3.85m x 2.85m x 150mm (600mm opening)",
  },
  {
    id: "tank-cfg-30kl",
    code: "TNK-30KL",
    name: "Precast Water Tank - 30 KL (6-Piece Assembly)",
    kl: 30,
    pieceCount: 6,
    capacityLitres: 30000,
    dimensions: "4.0m x 2.5m x 3.0m",
    lengthMm: 4000,
    widthMm: 2500,
    heightMm: 3000,
    wallThicknessMm: 175,
    baseThicknessMm: 200,
    roofThicknessMm: 150,
    defaultRatePerLitre: 11.5,
    totalEstimatedRate: 345000,
    bodyRatePercent: 80,
    coverRatePercent: 20,
    bodyName: "Precast Tank Base Slab - 30 KL",
    bodyDimensions: "4.65m x 3.15m x 200mm (Raft Base Slab)",
    coverName: "Precast Tank Coverslab SS-02 - 30 KL (with Manhole Opening)",
    coverDimensions: "4.35m x 2.85m x 150mm (600mm opening)",
  },
  {
    id: "tank-cfg-45kl",
    code: "TNK-45KL",
    name: "Precast Water Tank - 45 KL (6-Piece Assembly)",
    kl: 45,
    pieceCount: 6,
    capacityLitres: 45000,
    dimensions: "6.0m x 2.5m x 3.0m",
    lengthMm: 6000,
    widthMm: 2500,
    heightMm: 3000,
    wallThicknessMm: 175,
    baseThicknessMm: 200,
    roofThicknessMm: 150,
    defaultRatePerLitre: 11,
    totalEstimatedRate: 495000,
    bodyRatePercent: 80,
    coverRatePercent: 20,
    bodyName: "Precast Tank Base Slab - 45 KL",
    bodyDimensions: "6.65m x 3.15m x 200mm (Raft Base Slab)",
    coverName: "Precast Tank Coverslab SS-02 - 45 KL (with Manhole Opening)",
    coverDimensions: "6.35m x 2.85m x 150mm (600mm opening)",
  },
  {
    id: "tank-cfg-50kl",
    code: "TNK-50KL",
    name: "Precast Water Tank - 50 KL (6-Piece Assembly)",
    kl: 50,
    pieceCount: 6,
    capacityLitres: 50000,
    dimensions: "6.7m x 2.5m x 3.0m",
    lengthMm: 6700,
    widthMm: 2500,
    heightMm: 3000,
    wallThicknessMm: 175,
    baseThicknessMm: 200,
    roofThicknessMm: 150,
    defaultRatePerLitre: 10.5,
    totalEstimatedRate: 525000,
    bodyRatePercent: 80,
    coverRatePercent: 20,
    bodyName: "Precast Tank Base Slab - 50 KL",
    bodyDimensions: "7.35m x 3.15m x 200mm (Raft Base Slab)",
    coverName: "Precast Tank Coverslab SS-02 - 50 KL (with Manhole Opening)",
    coverDimensions: "7.05m x 2.85m x 150mm (600mm opening)",
  },
];

/**
 * Builds standard Configurator tank piece breakup:
 * - Capacity < 15 KL (< 15,000 L): 2-Piece Assembly (Tank Base + Cover Slab)
 * - Capacity >= 15 KL (>= 15,000 L): 6-Piece Assembly (Raft Base Slab + PW-01, PW-02, PW-03, PW-04 Pinwheel Walls + Cover Slab SS-02)
 */
export function buildTankAssemblyPieces(
  capacityLitres: number,
  _totalRate: number,
  tankSpec?: Partial<ConfiguratorTankSpec> | null
): TankAssemblyPieceSpec[] {
  const cap = Number(capacityLitres) || 6000;
  const matchedSpec =
    tankSpec && tankSpec.lengthMm
      ? tankSpec
      : CONFIGURATOR_STANDARD_TANKS.find((t) => Math.abs(t.capacityLitres - cap) <= 500) || null;
  const klVal = Number((cap / 1000).toFixed(cap % 1000 === 0 ? 0 : 1));
  const klLabel = `${klVal} KL`;
  const isSixPiece = cap >= 15000 || matchedSpec?.pieceCount === 6;

  if (!isSixPiece) {
    return [
      {
        pieceCode: "BASE",
        name: matchedSpec?.bodyName || `Precast Tank Base - ${klLabel}`,
        type: "Tank Base",
        dimensions: matchedSpec?.bodyDimensions || matchedSpec?.dimensions || "Watertight Monolithic Casting",
        sharePercent: 0,
        rate: 0,
      },
      {
        pieceCode: "COVER",
        name: matchedSpec?.coverName || `Precast Tank Coverslab - ${klLabel} (with Manhole Opening)`,
        type: "Cover Slab",
        dimensions: matchedSpec?.coverDimensions || "Top Slab with 600mm Manhole Opening",
        sharePercent: 0,
        rate: 0,
      },
    ];
  }

  const L = Number(matchedSpec?.lengthMm) || Math.round(Math.max(3500, klVal * 135));
  const W = Number(matchedSpec?.widthMm) || 2500;
  const H = Number(matchedSpec?.heightMm) || 3000;
  const wt = Number(matchedSpec?.wallThicknessMm) || 175;
  const bt = Number(matchedSpec?.baseThicknessMm) || 200;
  const rt = Number(matchedSpec?.roofThicknessMm) || 150;

  const baseL = ((L + 2 * (wt + 150)) / 1000).toFixed(2);
  const baseW = ((W + 2 * (wt + 150)) / 1000).toFixed(2);
  const shortLen = ((W + 2 * wt) / 1000).toFixed(2);
  const longLen = ((L + wt) / 1000).toFixed(2);
  const wallH = ((H + bt) / 1000).toFixed(2);
  const roofL = ((L + 2 * wt) / 1000).toFixed(2);
  const roofW = ((W + 2 * wt) / 1000).toFixed(2);

  return [
    {
      pieceCode: "BASE",
      name: `Precast Tank Raft Base Slab - ${klLabel}`,
      type: "Tank Base",
      dimensions: matchedSpec?.bodyDimensions || `${baseL}m x ${baseW}m x ${bt}mm`,
      sharePercent: 0,
      rate: 0,
    },
    {
      pieceCode: "PW-01",
      name: `Short Wall Panel PW-01 - ${klLabel}`,
      type: "Tank Wall",
      dimensions: `${shortLen}m x ${wt}mm x ${wallH}m`,
      sharePercent: 0,
      rate: 0,
    },
    {
      pieceCode: "PW-02",
      name: `Long Wall Panel PW-02 - ${klLabel}`,
      type: "Tank Wall",
      dimensions: `${longLen}m x ${wt}mm x ${wallH}m`,
      sharePercent: 0,
      rate: 0,
    },
    {
      pieceCode: "PW-03",
      name: `Short Wall Panel PW-03 - ${klLabel}`,
      type: "Tank Wall",
      dimensions: `${shortLen}m x ${wt}mm x ${wallH}m`,
      sharePercent: 0,
      rate: 0,
    },
    {
      pieceCode: "PW-04",
      name: `Long Wall Panel PW-04 - ${klLabel}`,
      type: "Tank Wall",
      dimensions: `${longLen}m x ${wt}mm x ${wallH}m`,
      sharePercent: 0,
      rate: 0,
    },
    {
      pieceCode: "SS-02",
      name: matchedSpec?.coverName || `Precast Tank Coverslab SS-02 - ${klLabel} (with Manhole Opening)`,
      type: "Cover Slab",
      dimensions: matchedSpec?.coverDimensions || `${roofL}m x ${roofW}m x ${rt}mm (600mm opening)`,
      sharePercent: 0,
      rate: 0,
    },
  ];
}

export function getConfiguratorTankProducts(): StandardProduct[] {
  const list: StandardProduct[] = [];

  // 1. Standard Configurator Tanks (< 15 KL: 2-Piece Assembly; >= 15 KL: 6-Piece Assembly)
  CONFIGURATOR_STANDARD_TANKS.forEach(t => {
    const isSixPiece = t.pieceCount === 6 || t.capacityLitres >= 15000;
    const pieces = buildTankAssemblyPieces(t.capacityLitres, t.totalEstimatedRate, t);
    const totalVol = Number(((t.lengthMm * t.widthMm * t.heightMm) / 1e9).toFixed(2));
    const pieceCount = pieces.length || 1;
    const elementPayload = pieces.map((pc) => {
      const ratio = (pc.sharePercent || 100 / pieceCount) / 100;
      const vol = Number((totalVol * ratio).toFixed(2));
      return {
        piece: pc.pieceCode.toLowerCase(),
        pieceCode: pc.pieceCode,
        name: pc.name,
        type: pc.type,
        sub_type: pc.type,
        dimensions: pc.dimensions,
        length: t.lengthMm,
        width: t.widthMm,
        height: pc.pieceCode === "SS-02" || pc.pieceCode === "COVER" ? t.roofThicknessMm : t.heightMm,
        volume: vol,
        weight: Number((vol * 2.4).toFixed(2)),
        sharePercent: pc.sharePercent,
        defaultRate: pc.rate,
      };
    });

    list.push({
      id: t.id,
      code: t.code,
      name: t.name,
      category: "Tanks",
      subCategory: isSixPiece ? "6-Piece Assembly" : "2-Piece Assembly",
      price: t.defaultRatePerLitre,
      unit: "Nos",
      rate_type: "per_litre",
      capacity_litres: t.capacityLitres,
      dimensions: t.dimensions,
      concrete_grade: "M40",
      default_rate: t.defaultRatePerLitre,
      default_description: isSixPiece
        ? `${t.name} (Base Slab + PW-01..PW-04 Pinwheel Walls + Coverslab SS-02, ${t.dimensions}, Concrete M40)`
        : `${t.name} (Base + Coverslab, ${t.dimensions}, Concrete M40)`,
      specs: {
        dimensions: t.dimensions,
        concreteGrade: "M40",
        volume: totalVol,
        steelWeight: Number(((t.capacityLitres * 0.05) / 1000).toFixed(2)),
        weight: `${Math.round(((t.lengthMm * t.widthMm * t.heightMm) / 1e9) * 2.4 * 10) / 10} Tons`,
      },
      element_payload: elementPayload,
    });
  });

  return list;
}

export function getAllConfiguratorProducts(): StandardProduct[] {
  const list: StandardProduct[] = [];

  // 1. Water Tanks strictly from Configurator (Standard ascending 6 KL -> 50 KL + Custom)
  const tankProducts = getConfiguratorTankProducts();
  tankProducts.forEach((tp) => {
    list.push({
      ...tp,
      category: "Water Tanks",
    });
  });

  // 2. Compound Wall products from Configurator (from STANDARD_WALL_PRODUCTS)
  STANDARD_WALL_PRODUCTS.forEach((wp) => {
    const vol = Number(((wp.length * wp.height * wp.thickness) / 1e9).toFixed(3));
    const elType =
      wp.category === "panel" || wp.category === "retaining"
        ? "Wall Panel"
        : wp.category === "post"
        ? "Column / Post"
        : wp.category === "footing"
        ? "Isolated Footing"
        : "Wall Coping";
    list.push({
      id: `wall-cfg-${wp.id}`,
      code: wp.code,
      name: wp.name,
      category: "Compound Walls",
      subCategory: "Boundary Wall System",
      price: Math.round(wp.weightTonnes * 18000),
      unit: "Nos",
      rate_type: "per_unit",
      dimensions: `${(wp.length / 1000).toFixed(2)}m × ${(wp.height / 1000).toFixed(2)}m × ${wp.thickness}mm`,
      concrete_grade: wp.grade || "M40",
      default_rate: Math.round(wp.weightTonnes * 18000),
      default_description: wp.description,
      volume: vol,
      weight: `${wp.weightTonnes} Tons`,
      specs: {
        dimensions: `${(wp.length / 1000).toFixed(2)}m × ${(wp.height / 1000).toFixed(2)}m × ${wp.thickness}mm`,
        concreteGrade: wp.grade || "M40",
        volume: vol,
        steelWeight: 0.08,
        weight: `${wp.weightTonnes} Tons`,
      },
      element_payload: [
        {
          piece: wp.category,
          name: wp.name,
          type: elType,
          sub_type: elType,
          dimensions: `${wp.length} × ${wp.height} × ${wp.thickness} mm`,
          length: wp.length,
          width: wp.thickness,
          height: wp.height,
          volume: vol,
          weight: wp.weightTonnes,
          grade: wp.grade || "M40",
          sharePercent: 100,
          defaultRate: Math.round(wp.weightTonnes * 18000),
        },
      ],
    });
  });

  // 3. U-Drain products from Configurator
  const drainSizes = [
    { id: "drain-cfg-0606-md", code: "USD-0606-MD", name: "Precast U-Drain - 0.6m × 0.6m (Medium Duty)", w: 600, d: 600, wt: 75, bt: 100, ct: 100, duty: "Medium Duty", grade: "M35" },
    { id: "drain-cfg-0606-hd", code: "USD-0606-HD", name: "Precast U-Drain - 0.6m × 0.6m (Heavy Duty)", w: 600, d: 600, wt: 100, bt: 125, ct: 150, duty: "Heavy Duty", grade: "M40" },
    { id: "drain-cfg-0909-md", code: "USD-0909-MD", name: "Precast U-Drain - 0.9m × 0.9m (Medium Duty)", w: 900, d: 900, wt: 100, bt: 125, ct: 125, duty: "Medium Duty", grade: "M35" },
    { id: "drain-cfg-0909-hd", code: "USD-0909-HD", name: "Precast U-Drain - 0.9m × 0.9m (Heavy Duty)", w: 900, d: 900, wt: 125, bt: 150, ct: 150, duty: "Heavy Duty", grade: "M40" },
    { id: "drain-cfg-1212-hd", code: "USD-1212-HD", name: "Precast U-Drain - 1.2m × 1.2m (Heavy Duty)", w: 1200, d: 1200, wt: 150, bt: 175, ct: 175, duty: "Heavy Duty", grade: "M40" },
  ];
  drainSizes.forEach((ds) => {
    const l = 1500;
    const troughVol = Number((((l * (ds.w + 2 * ds.wt) * (ds.d + ds.bt) - l * ds.w * ds.d) / 1e9)).toFixed(3));
    const coverVol = Number(((l * (ds.w + 2 * ds.wt) * ds.ct) / 1e9).toFixed(3));
    const totalVol = Number((troughVol + coverVol).toFixed(3));
    const totalWeight = Number((totalVol * 2.4).toFixed(2));
    list.push({
      id: ds.id,
      code: ds.code,
      name: ds.name,
      category: "U-Drains",
      subCategory: `${ds.duty} Precast Drainage Channel`,
      price: Math.round(totalWeight * 22000),
      unit: "Nos",
      rate_type: "per_unit",
      dimensions: `${(ds.w / 1000).toFixed(1)}m × ${(ds.d / 1000).toFixed(1)}m × 1.5m`,
      concrete_grade: ds.grade,
      default_rate: Math.round(totalWeight * 22000),
      default_description: `${ds.name} (1.5m Unit with Cover Slab, ${ds.grade})`,
      volume: totalVol,
      weight: `${totalWeight} Tons`,
      specs: {
        dimensions: `${(ds.w / 1000).toFixed(1)}m × ${(ds.d / 1000).toFixed(1)}m × 1.5m`,
        concreteGrade: ds.grade,
        volume: totalVol,
        steelWeight: 0.05,
        weight: `${totalWeight} Tons`,
      },
      element_payload: [
        {
          piece: "channel",
          name: "Drain Trough Unit",
          type: "Drain Trough",
          sub_type: "Drain Trough",
          dimensions: `1500 × ${ds.w + 2 * ds.wt} × ${ds.d + ds.bt} mm`,
          length: 1500,
          width: ds.w + 2 * ds.wt,
          height: ds.d + ds.bt,
          volume: troughVol,
          weight: Number((troughVol * 2.4).toFixed(2)),
          grade: ds.grade,
          sharePercent: 70,
          defaultRate: Math.round(totalWeight * 22000 * 0.7),
        },
        {
          piece: "cover",
          name: "Drain Cover Slab Unit",
          type: "Cover Slab",
          sub_type: "Cover Slab",
          dimensions: `1500 × ${ds.w + 2 * ds.wt} × ${ds.ct} mm`,
          length: 1500,
          width: ds.w + 2 * ds.wt,
          height: ds.ct,
          volume: coverVol,
          weight: Number((coverVol * 2.4).toFixed(2)),
          grade: ds.grade,
          sharePercent: 30,
          defaultRate: Math.round(totalWeight * 22000 * 0.3),
        },
      ],
    });
  });

  // 4. Modular Toilet products from Configurator
  const toiletSizes = [
    { id: "toilet-cfg-single", code: "MPT-S01", name: "Modular Precast Toilet Unit (Single)", dim: "1.2m × 1.2m × 2.4m", vol: 1.85, wt: 4.44 },
    { id: "toilet-cfg-double", code: "MPT-D02", name: "Modular Precast Toilet Unit (Double)", dim: "2.4m × 1.2m × 2.4m", vol: 3.20, wt: 7.68 },
  ];
  toiletSizes.forEach((ts) => {
    list.push({
      id: ts.id,
      code: ts.code,
      name: ts.name,
      category: "Modular Toilets",
      subCategory: "Sanitary Precast Pod",
      price: Math.round(ts.wt * 25000),
      unit: "Nos",
      rate_type: "per_unit",
      dimensions: ts.dim,
      concrete_grade: "M35",
      default_rate: Math.round(ts.wt * 25000),
      default_description: `${ts.name} (Monolithic Pod + Roof Slab)`,
      volume: ts.vol,
      weight: `${ts.wt} Tons`,
      specs: {
        dimensions: ts.dim,
        concreteGrade: "M35",
        volume: ts.vol,
        steelWeight: 0.12,
        weight: `${ts.wt} Tons`,
      },
      element_payload: [
        {
          piece: "pod",
          name: "Toilet Monolithic Pod",
          type: "Toilet Pod",
          sub_type: "Toilet Pod",
          dimensions: ts.dim,
          volume: Number((ts.vol * 0.85).toFixed(2)),
          weight: Number((ts.wt * 0.85).toFixed(2)),
          grade: "M35",
          sharePercent: 85,
          defaultRate: Math.round(ts.wt * 25000 * 0.85),
        },
        {
          piece: "roof",
          name: "Toilet Roof Slab",
          type: "Cover Slab",
          sub_type: "Cover Slab",
          dimensions: `${ts.dim.split("×")[0].trim()} × ${ts.dim.split("×")[1].trim()} × 100 mm`,
          volume: Number((ts.vol * 0.15).toFixed(2)),
          weight: Number((ts.wt * 0.15).toFixed(2)),
          grade: "M35",
          sharePercent: 15,
          defaultRate: Math.round(ts.wt * 25000 * 0.15),
        },
      ],
    });
  });

  return list;
}



let _productLibraryCache: StandardProduct[] | null = null;
let _revitStandardProductsCache: StandardProduct[] | null = null;

if (typeof window !== "undefined") {
  try {
    localStorage.removeItem("precast_product_library_items");
    localStorage.removeItem("revit_sync_standard_products_catalog");
  } catch {}
}

export async function fetchProductLibrary(): Promise<StandardProduct[]> {
  // Read in-memory cache
  let localData: StandardProduct[] = _productLibraryCache || [];

  // 2. Fetch Server API Endpoint with timeout
  const apiPromise = fetch("/api/product-library")
    .then(async (res) => {
      if (res.ok) {
        const data = await res.json();
        return Array.isArray(data) ? (data as StandardProduct[]).filter((p) => !isMockProductId(p.id) && !isRevitBimProduct(p)) : [];
      }
      return [];
    })
    .catch(() => []);

  // 3. Fetch Supabase with timeout
  let supabaseFetched = false;
  const supabasePromise = (async () => {
    try {
      const { data, error } = await (supabase as any)
        .from("standard_product_library")
        .select("*")
        .order("created_at", { ascending: false });

      if (!error && Array.isArray(data)) {
        supabaseFetched = true;
        return data
          .map((d: any) => ({
            ...d,
            subCategory: d.sub_category || d.subCategory,
            default_rate: d.price || d.default_rate,
            drawing_file_name: d.specs?.drawing_file_name || d.drawing_file_name,
            drawing_file_url: d.specs?.drawing_file_url || d.drawing_file_url,
            drawing_number: d.specs?.drawing_number || d.drawing_number,
            drawing_title: d.specs?.drawing_title || d.drawing_title,
            drawings: d.specs?.drawings || d.drawings || [],
            rate_analysis_data: d.specs?.rate_analysis_data || d.rate_analysis_data,
            table_rate_breakdown: d.table_rate_breakdown || d.specs?.table_rate_breakdown,
          }))
          .filter((p: any) => !isMockProductId(p.id) && !isRevitBimProduct(p)) as StandardProduct[];
      }
    } catch { }
    return [];
  })();

  const [apiRows, supabaseRows] = await Promise.all([
    withTimeout(apiPromise, 1000, []),
    withTimeout(supabasePromise, 1500, []),
  ]);

  let finalProducts: StandardProduct[] = [];

  // If Supabase responded, it is the authoritative source. Deleted items won't be resurrected.
  if (supabaseFetched && supabaseRows.length > 0) {
    finalProducts = supabaseRows.map(normalizeProductSpecs);
  } else if (apiRows.length > 0) {
    finalProducts = apiRows.map(normalizeProductSpecs);
  } else if (localData.length > 0) {
    finalProducts = localData.map(normalizeProductSpecs);
  }

  // Always merge Configurator Tank Products (Standard capacities 6KL-50KL, custom presets, and live drafts)
  const configTanks = getConfiguratorTankProducts();
  for (const ct of configTanks) {
    const existingIndex = finalProducts.findIndex(p => p.id === ct.id || (p.code && p.code === ct.code));
    if (existingIndex >= 0) {
      finalProducts[existingIndex] = {
        ...ct,
        ...finalProducts[existingIndex],
        name: ct.name,
        subCategory: ct.subCategory,
        default_description: ct.default_description,
        element_payload: ct.element_payload,
        capacity_litres: finalProducts[existingIndex].capacity_litres || ct.capacity_litres,
        specs: {
          ...ct.specs,
          ...finalProducts[existingIndex].specs,
        }
      };
    } else {
      finalProducts.push(ct);
    }
  }

  _productLibraryCache = finalProducts;
  return finalProducts;
}

export async function saveProductToLibrary(product: Partial<StandardProduct>): Promise<StandardProduct> {
  const newProduct: StandardProduct = {
    id: product.id || `prod-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    code: product.code || `PRD-${Math.floor(1000 + Math.random() * 9000)}`,
    name: product.name || "Unnamed Precast Product",
    category: product.category || "Custom",
    subCategory: product.subCategory || "Precast Element",
    price: Number(product.price || product.default_rate || 50000),
    unit: product.unit || (product.category === "Tanks" ? "unit" : product.category === "Drains" || product.category === "Compound Walls" ? "meter" : "unit"),
    rate_type: product.rate_type || (product.category === "Tanks" ? "per_litre" : product.category === "Drains" || product.category === "Compound Walls" ? "per_meter" : "per_unit"),
    capacity_litres: product.capacity_litres,
    dimensions: product.dimensions || product.specs?.dimensions || "3.0m x 2.0m x 1.5m",
    concrete_grade: product.concrete_grade || product.specs?.concreteGrade || "M40",
    volume: Number(product.volume ?? product.specs?.volume ?? 1.72),
    steel_weight: Number(product.steel_weight ?? product.specs?.steelWeight ?? 0.261),
    weight: product.weight || product.specs?.weight || `${Math.round((Number(product.volume ?? product.specs?.volume ?? 1.72) * 2.4) * 100) / 100} Tons`,
    surface_area: Number(product.surface_area ?? product.specs?.surfaceArea ?? 25.0),
    load_rating: product.load_rating || product.specs?.loadRating || "Standard Duty",
    features: product.features || product.specs?.features || "Precast engineering specification element",
    hsn_sac: product.hsn_sac || "68109100",
    default_description: product.default_description || `${product.name} (Precast Specification Element)`,
    default_rate: Number(product.default_rate || product.price || 15),
    drawing_file_name: product.drawing_file_name || product.specs?.drawing_file_name,
    drawing_file_url: product.drawing_file_url || product.specs?.drawing_file_url,
    drawing_number: product.drawing_number || product.specs?.drawing_number,
    drawing_title: product.drawing_title || product.specs?.drawing_title,
    drawings: product.drawings || product.specs?.drawings || [],
    table_rate_breakdown: product.table_rate_breakdown || product.specs?.table_rate_breakdown,
    rate_analysis_data: product.rate_analysis_data || product.specs?.rate_analysis_data,
    specs: {
      ...(product.specs || {}),
      dimensions: product.specs?.dimensions || product.dimensions || "3.0m x 2.0m x 1.5m",
      concreteGrade: product.specs?.concreteGrade || product.concrete_grade || "M40",
      volume: Number(product.specs?.volume ?? product.volume ?? 1.72),
      steelWeight: Number(product.specs?.steelWeight ?? product.steel_weight ?? 0.261),
      weight: product.specs?.weight || product.weight || `${Math.round((Number(product.specs?.volume ?? product.volume ?? 1.72) * 2.4) * 100) / 100} Tons`,
      surfaceArea: Number(product.specs?.surfaceArea ?? product.surface_area ?? 25.0),
      loadRating: product.specs?.loadRating || product.load_rating || "Standard Duty",
      features: product.specs?.features || product.features || "Precast engineering specification element",
      sourceProject: product.specs?.sourceProject,
      sourceModel: product.specs?.sourceModel,
      ifcGuid: product.specs?.ifcGuid,
      rebarSummary: product.specs?.rebarSummary,
      drawing_file_name: product.drawing_file_name || product.specs?.drawing_file_name,
      drawing_file_url: product.drawing_file_url || product.specs?.drawing_file_url,
      drawing_number: product.drawing_number || product.specs?.drawing_number,
      drawing_title: product.drawing_title || product.specs?.drawing_title,
      drawings: product.drawings || product.specs?.drawings || [],
      table_rate_breakdown: product.table_rate_breakdown || product.specs?.table_rate_breakdown,
      rate_analysis_data: product.rate_analysis_data || product.specs?.rate_analysis_data,
    },
    mould_data: product.mould_data,
    steel_data: product.steel_data,
    created_at: product.created_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  // 1. Update in-memory cache
  const current = _productLibraryCache || [];
  const existingIdx = current.findIndex((p) => p.id === newProduct.id);
  if (existingIdx >= 0) {
    current[existingIdx] = newProduct;
  } else {
    current.unshift(newProduct);
  }
  _productLibraryCache = [...current];

  // 2. Save to Server API Endpoint (.data file)
  try {
    await fetch("/api/product-library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newProduct),
    });
  } catch (e) { }

  // 3. Save to Supabase Cloud Table
  try {
    const sanitized = formatProductForSupabase(newProduct);
    await (supabase as any).from("standard_product_library").upsert([sanitized], { onConflict: "id" });
  } catch (e) { }

  return newProduct;
}

export async function deleteProductFromLibrary(id: string): Promise<void> {
  // 1. Update in-memory cache
  if (_productLibraryCache) {
    _productLibraryCache = _productLibraryCache.filter((p) => p.id !== id);
  }

  // 2. Delete from Server API
  try {
    await fetch(`/api/product-library?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  } catch (e) { }

  // 3. Delete from Supabase
  try {
    await (supabase as any).from("standard_product_library").delete().eq("id", id);
  } catch (e) { }
}

export const REVIT_STANDARD_PRODUCTS_KEY = "revit_sync_standard_products_catalog";

export async function fetchRevitStandardProducts(): Promise<StandardProduct[]> {
  // Read in-memory cache
  let localData: StandardProduct[] = _revitStandardProductsCache || [];

  // 2. Fetch Server API Endpoint with timeout
  const apiPromise = fetch("/api/product-library")
    .then(async (res) => {
      if (res.ok) {
        const data = await res.json();
        return Array.isArray(data)
          ? (data as StandardProduct[])
            .map((d: any) => ({
              ...d,
              drawing_file_name: d.specs?.drawing_file_name || d.drawing_file_name,
              drawing_file_url: d.specs?.drawing_file_url || d.drawing_file_url,
              drawing_number: d.specs?.drawing_number || d.drawing_number,
              drawing_title: d.specs?.drawing_title || d.drawing_title,
              drawings: d.specs?.drawings || d.drawings || [],
              element_payload: d.specs?.element_payload || d.element_payload || [],
            }))
            .filter(isRevitBimProduct)
          : [];
      }
      return [];
    })
    .catch(() => []);

  // 3. Fetch Supabase Cloud Table with timeout
  const supabasePromise = (async () => {
    try {
      const { data, error } = await (supabase as any)
        .from("standard_product_library")
        .select("*")
        .order("created_at", { ascending: false });

      if (!error && data && data.length > 0) {
        return data
          .map((d: any) => {
            let specsObj = d.specs;
            if (typeof specsObj === "string") {
              try {
                specsObj = JSON.parse(specsObj);
              } catch {
                specsObj = {};
              }
            }
            specsObj = specsObj || {};

            return {
              ...d,
              specs: specsObj,
              subCategory: d.sub_category || d.subCategory || specsObj.subCategory,
              default_rate: d.price || d.default_rate,
              drawing_file_name: specsObj?.drawing_file_name || d.drawing_file_name,
              drawing_file_url: specsObj?.drawing_file_url || d.drawing_file_url,
              drawing_number: specsObj?.drawing_number || d.drawing_number,
              drawing_title: specsObj?.drawing_title || d.drawing_title,
              drawings: specsObj?.drawings || d.drawings || [],
              element_payload: specsObj?.element_payload || d.element_payload || [],
              rate_analysis_data: specsObj?.rate_analysis_data || d.rate_analysis_data,
              table_rate_breakdown: d.table_rate_breakdown || specsObj?.table_rate_breakdown,
            };
          })
          .filter(isRevitBimProduct) as StandardProduct[];
      }
    } catch (err) {
      console.warn("[fetchRevitStandardProducts] Supabase fetch error:", err);
    }
    return [];
  })();

  const [apiRows, supabaseRows] = await Promise.all([
    withTimeout(apiPromise, 2000, []),
    withTimeout(supabasePromise, 5000, []),
  ]);

  // 4. Merge all sources
  const mergedMap = new Map<string, StandardProduct>();

  localData.forEach((p) => {
    if (p && p.id && isRevitBimProduct(p)) mergedMap.set(p.id, p);
  });
  apiRows.forEach((p) => {
    if (p && p.id && isRevitBimProduct(p)) mergedMap.set(p.id, p);
  });
  supabaseRows.forEach((p) => {
    if (p && p.id && isRevitBimProduct(p)) mergedMap.set(p.id, p);
  });

  const finalProducts = Array.from(mergedMap.values());
  _revitStandardProductsCache = finalProducts;
  return finalProducts;
}

export async function saveRevitStandardProduct(product: Partial<StandardProduct>): Promise<StandardProduct> {
  const elements = product.element_payload || product.specs?.element_payload || [];
  const drawingFileName = product.drawing_file_name || product.specs?.drawing_file_name || "";
  const drawingFileUrl = product.drawing_file_url || product.specs?.drawing_file_url || "";
  const drawingNumber = product.drawing_number || product.specs?.drawing_number || "";
  const drawingTitle = product.drawing_title || product.specs?.drawing_title || "";
  const drawings = product.drawings || product.specs?.drawings || [];

  const newProd: StandardProduct = {
    id: product.id || `bim-prod-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    code: product.code || `BIM-${Math.floor(1000 + Math.random() * 9000)}`,
    name: product.name || "Revit Standard Element",
    category: product.category || "Custom",
    subCategory: product.subCategory || "Precast Wall",
    price: Number(product.price || 185000),
    unit: product.unit || "unit",
    rate_type: product.rate_type || "per_unit",
    dimensions: product.dimensions || product.specs?.dimensions || "3680 x 300 x 2980 mm",
    concrete_grade: product.concrete_grade || product.specs?.concreteGrade || "M40",
    volume: Number(product.volume ?? product.specs?.volume ?? 1.72),
    steel_weight: Number(product.steel_weight ?? product.specs?.steelWeight ?? 0.261),
    weight: product.weight || product.specs?.weight || "4.13 Tons",
    surface_area: Number(product.surface_area ?? product.specs?.surfaceArea ?? 25.0),
    drawing_file_name: drawingFileName,
    drawing_file_url: drawingFileUrl,
    drawing_number: drawingNumber,
    drawing_title: drawingTitle,
    drawings: drawings,
    element_payload: elements,
    specs: {
      dimensions: product.specs?.dimensions || product.dimensions || "3680 x 300 x 2980 mm",
      concreteGrade: product.specs?.concreteGrade || product.concrete_grade || "M40",
      volume: Number(product.specs?.volume ?? product.volume ?? 1.72),
      steelWeight: Number(product.specs?.steelWeight ?? product.steel_weight ?? 0.261),
      weight: product.specs?.weight || product.weight || "4.13 Tons",
      surfaceArea: Number(product.specs?.surfaceArea ?? product.surface_area ?? 25.0),
      sourceModel: product.specs?.sourceModel || product.name,
      sourceProject: product.specs?.sourceProject || "Revit Import",
      rebarSummary: product.specs?.rebarSummary || "8mm-61.00 kg, 16mm-200.60 kg",
      drawing_file_name: drawingFileName,
      drawing_file_url: drawingFileUrl,
      drawing_number: drawingNumber,
      drawing_title: drawingTitle,
      drawings: drawings,
      element_payload: elements,
    },
    created_at: product.created_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  // 1. Update in-memory cache
  const current = _revitStandardProductsCache || [];
  const idx = current.findIndex((p) => p.id === newProd.id);
  if (idx >= 0) current[idx] = newProd;
  else current.unshift(newProd);
  _revitStandardProductsCache = [...current];
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("revit-sync-updated"));
  }

  // 2. Save to Server API Endpoint
  try {
    await fetch("/api/product-library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(formatProductForSupabase(newProd)),
    });
  } catch (e) { }

  // 3. Save to Supabase Cloud Table
  try {
    const sanitized = formatProductForSupabase(newProd);
    const { error } = await (supabase as any).from("standard_product_library").upsert([sanitized], { onConflict: "id" });
    if (error) {
      console.warn("[saveRevitStandardProduct] Supabase upsert error:", error);
    }
  } catch (e) {
    console.warn("[saveRevitStandardProduct] Supabase exception:", e);
  }

  return newProd;
}

export async function deleteRevitStandardProduct(id: string): Promise<void> {
  // 1. Update in-memory cache
  if (_revitStandardProductsCache) {
    _revitStandardProductsCache = _revitStandardProductsCache.filter((p) => p.id !== id);
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("revit-sync-updated"));
  }

  // 2. Delete from Server API
  try {
    await fetch(`/api/product-library?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  } catch (e) { }

  // 3. Delete from Supabase
  try {
    await (supabase as any).from("standard_product_library").delete().eq("id", id);
  } catch (e) { }
}

// ==========================================
// 1C. CONFIGURATOR CUSTOM TANKS (SUPABASE PERSISTENT)
// ==========================================
export interface CustomConfiguratorTankPreset {
  id: string;
  name: string;
  client?: string;
  quoteRef?: string;
  createdAt: string;
  capacityKL: number;
  inputs: Record<string, number | string>;
}

let _customTankPresetsCache: CustomConfiguratorTankPreset[] | null = null;
const _deletedCustomTankIds = new Set<string>();

function isConfiguratorCustomTankRow(row: any): boolean {
  if (!row || typeof row !== "object") return false;
  const id = String(row.id || "");
  let specs = row.specs;
  if (typeof specs === "string") {
    try {
      specs = JSON.parse(specs);
    } catch {
      specs = {};
    }
  }
  return id.startsWith("tank_preset_") || specs?.isConfiguratorCustomTank === true;
}

function parseRowSpecs(rawSpecs: any): Record<string, any> {
  if (!rawSpecs) return {};
  if (typeof rawSpecs === "string") {
    try {
      const parsed = JSON.parse(rawSpecs);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof rawSpecs === "object" ? rawSpecs : {};
}

export function customTankPresetToStandardProduct(preset: CustomConfiguratorTankPreset): StandardProduct {
  const inp = preset.inputs || {};
  const lengthMm = Math.round(Number(inp.length) || 3500);
  const widthMm = Math.round(Number(inp.width) || 2000);
  const heightMm = Math.round(Number(inp.height) || 2000);
  const wallThicknessMm = Math.round(Number(inp.wallT) || 125);
  const baseThicknessMm = Math.round(Number(inp.baseT) || 130);
  const roofThicknessMm = Math.round(Number(inp.roofT) || 150);
  const gradeStr = String(inp.grade || "M35");

  const computedKl = (lengthMm * widthMm * heightMm) / 1e6;
  const rawKl = Number(preset.capacityKL) > 0 ? Number(preset.capacityKL) : computedKl;
  const capacityKL = Math.round(rawKl * 10) / 10;
  const capacityLitres = Math.max(1000, Math.round(capacityKL * 1000));
  const isSixPiece = capacityLitres >= 15000;
  const assemblyLabel = isSixPiece ? "6-Piece Assembly" : "2-Piece Assembly";

  const pieces = buildTankAssemblyPieces(capacityLitres, 0, {
    lengthMm,
    widthMm,
    heightMm,
    wallThicknessMm,
    baseThicknessMm,
    roofThicknessMm,
    pieceCount: isSixPiece ? 6 : 2,
  });

  const totalVol = Number(((lengthMm * widthMm * heightMm) / 1e9).toFixed(2));
  const pieceCount = pieces.length || 1;
  const elementPayload = pieces.map((pc) => {
    const ratio = (pc.sharePercent || 100 / pieceCount) / 100;
    const vol = Number((totalVol * ratio).toFixed(2));
    return {
      piece: pc.pieceCode.toLowerCase(),
      pieceCode: pc.pieceCode,
      name: pc.name,
      type: pc.type,
      sub_type: pc.type,
      dimensions: pc.dimensions,
      length: lengthMm,
      width: widthMm,
      height: pc.pieceCode === "SS-02" || pc.pieceCode === "COVER" ? roofThicknessMm : heightMm,
      volume: vol,
      weight: Number((vol * 2.4).toFixed(2)),
      sharePercent: pc.sharePercent,
      defaultRate: pc.rate,
    };
  });

  const klDisplay = Number.isInteger(capacityKL) ? `${capacityKL}` : `${capacityKL}`;
  const trimmedName = String(preset.name || `${klDisplay} KL Custom Tank`).trim();
  const hasKlMention = new RegExp(`\\b${klDisplay.replace(".", "\\.")}\\s*kl\\b`, "i").test(trimmedName);
  const displayName = trimmedName.toLowerCase().startsWith("precast water tank")
    ? (trimmedName.toLowerCase().includes("piece assembly") ? trimmedName : `${trimmedName} (${assemblyLabel})`)
    : `Precast Water Tank - ${trimmedName}${hasKlMention ? "" : ` (${klDisplay} KL)`} (${assemblyLabel})`;

  const dimensions = `${lengthMm} x ${widthMm} x ${heightMm} mm`;

  return {
    id: preset.id,
    code: `TANK-CUST-${klDisplay}KL`,
    name: displayName,
    category: "Water Tanks",
    subCategory: assemblyLabel,
    price: 0,
    unit: "Nos",
    rate_type: "per_litre",
    capacity_litres: capacityLitres,
    dimensions,
    concrete_grade: gradeStr,
    default_rate: 0,
    default_description: isSixPiece
      ? `${trimmedName} — ${klDisplay} KL (Base Slab + PW-01..PW-04 Pinwheel Walls + Coverslab SS-02, ${dimensions}, ${gradeStr})`
      : `${trimmedName} — ${klDisplay} KL (Base + Coverslab, ${dimensions}, ${gradeStr})`,
    specs: {
      dimensions,
      concreteGrade: gradeStr,
      volume: totalVol,
      steelWeight: Number(((capacityLitres * 0.05) / 1000).toFixed(2)),
      weight: `${Math.round(totalVol * 2.4 * 10) / 10} Tons`,
      isConfiguratorCustomTank: true,
      presetName: trimmedName,
      client: preset.client || "",
      quoteRef: preset.quoteRef || "",
      createdAt: preset.createdAt,
      capacityKL,
      inputs: preset.inputs,
      element_payload: elementPayload,
    },
    element_payload: elementPayload,
    created_at: preset.createdAt,
    updated_at: new Date().toISOString(),
  };
}

function rowToCustomTankPreset(row: any): CustomConfiguratorTankPreset | null {
  if (!row || !isConfiguratorCustomTankRow(row)) return null;
  const specs = parseRowSpecs(row.specs);
  const inputs: Record<string, number | string> =
    specs.inputs && typeof specs.inputs === "object" ? specs.inputs : {};
  const capKl =
    Number(specs.capacityKL) > 0
      ? Number(specs.capacityKL)
      : Number(row.capacity_litres) > 0
      ? Number(row.capacity_litres) / 1000
      : 0;
  const rawName = String(specs.presetName || row.name || "Custom Tank")
    .replace(/^Precast Water Tank\s*-\s*/i, "")
    .replace(/\s*\((?:2|6)-Piece Assembly\)\s*$/i, "")
    .trim();

  return {
    id: String(row.id),
    name: rawName,
    client: specs.client ? String(specs.client) : undefined,
    quoteRef: specs.quoteRef ? String(specs.quoteRef) : undefined,
    createdAt: String(specs.createdAt || row.created_at || new Date().toISOString()),
    capacityKL: Math.round(capKl * 10) / 10,
    inputs,
  };
}

export function getCachedConfiguratorTankPresets(): CustomConfiguratorTankPreset[] {
  return (_customTankPresetsCache || []).filter((p) => !_deletedCustomTankIds.has(p.id));
}

async function fetchStoredCustomTankPresets(): Promise<CustomConfiguratorTankPreset[]> {
  let supabaseResponded = false;

  const apiPromise = fetch("/api/product-library")
    .then(async (res) => {
      if (!res.ok) return [];
      const data = await res.json();
      if (!Array.isArray(data)) return [];
      return data
        .map(rowToCustomTankPreset)
        .filter((p): p is CustomConfiguratorTankPreset => p !== null && !_deletedCustomTankIds.has(p.id));
    })
    .catch(() => [] as CustomConfiguratorTankPreset[]);

  const supabasePromise = (async (): Promise<CustomConfiguratorTankPreset[]> => {
    try {
      const { data, error } = await (supabase as any)
        .from("standard_product_library")
        .select("*")
        .order("created_at", { ascending: false });

      if (!error && Array.isArray(data)) {
        supabaseResponded = true;
        return data
          .map(rowToCustomTankPreset)
          .filter((p): p is CustomConfiguratorTankPreset => p !== null && !_deletedCustomTankIds.has(p.id));
      }
    } catch (err) {
      console.warn("[fetchConfiguratorTankPresets] Supabase error:", err);
    }
    return [];
  })();

  const [apiRows, supabaseRows] = await Promise.all([
    withTimeout(apiPromise, 2000, [] as CustomConfiguratorTankPreset[]),
    withTimeout(supabasePromise, 5000, [] as CustomConfiguratorTankPreset[]),
  ]);

  const mergedMap = new Map<string, CustomConfiguratorTankPreset>();
  if (supabaseResponded) {
    // Supabase is authoritative for saved presets so deletions stick
    supabaseRows.forEach((p) => mergedMap.set(p.id, p));
    apiRows.forEach((p) => {
      if (!mergedMap.has(p.id) && _customTankPresetsCache?.some((c) => c.id === p.id)) {
        mergedMap.set(p.id, p);
      }
    });
  } else {
    (_customTankPresetsCache || []).forEach((p) => {
      if (!_deletedCustomTankIds.has(p.id)) mergedMap.set(p.id, p);
    });
    apiRows.forEach((p) => mergedMap.set(p.id, p));
  }

  const finalList = Array.from(mergedMap.values());
  _customTankPresetsCache = finalList;
  return finalList;
}

export async function fetchConfiguratorTankPresets(): Promise<CustomConfiguratorTankPreset[]> {
  return fetchStoredCustomTankPresets();
}

export async function saveConfiguratorCustomTankToSupabase(
  preset: CustomConfiguratorTankPreset,
): Promise<StandardProduct> {
  _deletedCustomTankIds.delete(preset.id);
  const current = _customTankPresetsCache || [];
  const existingIdx = current.findIndex((p) => p.id === preset.id);
  if (existingIdx >= 0) {
    const next = [...current];
    next[existingIdx] = preset;
    _customTankPresetsCache = next;
  } else {
    _customTankPresetsCache = [preset, ...current];
  }

  const prod = customTankPresetToStandardProduct(preset);
  const sanitized = formatProductForSupabase(prod);

  try {
    await fetch("/api/product-library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sanitized),
    });
  } catch {
    // ignore local API fallback failure
  }

  try {
    const { error } = await (supabase as any)
      .from("standard_product_library")
      .upsert([sanitized], { onConflict: "id" });
    if (error) {
      console.warn("[saveConfiguratorCustomTankToSupabase] Supabase upsert error:", error);
    }
  } catch (err) {
    console.warn("[saveConfiguratorCustomTankToSupabase] Supabase exception:", err);
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("configurator-custom-tanks-updated"));
  }

  return prod;
}

export async function deleteConfiguratorCustomTankFromSupabase(id: string): Promise<void> {
  _deletedCustomTankIds.add(id);
  if (_customTankPresetsCache) {
    _customTankPresetsCache = _customTankPresetsCache.filter((p) => p.id !== id);
  }

  try {
    await fetch(`/api/product-library?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  } catch {
    // ignore
  }

  try {
    await (supabase as any).from("standard_product_library").delete().eq("id", id);
  } catch {
    // ignore
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("configurator-custom-tanks-updated"));
  }
}

export async function fetchConfiguratorCustomTanks(): Promise<StandardProduct[]> {
  const presetsPromise = fetchStoredCustomTankPresets();

  const savedConfigsPromise = (async (): Promise<StandardProduct[]> => {
    try {
      const { data, error } = await (supabase as any)
        .from("configurations")
        .select("id, name, product, inputs, updated_at, created_at")
        .eq("product", "tank")
        .order("updated_at", { ascending: false });

      if (error || !Array.isArray(data)) return [];
      return data
        .filter((row: any) => {
          const inp = row?.inputs;
          return inp && typeof inp === "object" && (Number(inp.length) > 0 || Number(inp.width) > 0);
        })
        .map((row: any) => {
          const inp = row.inputs || {};
          const rawL = Number(inp.length) || 3500;
          const rawW = Number(inp.width) || 2000;
          const rawH = Number(inp.height) || 2000;
          const klNum = Math.round(((rawL * rawW * rawH) / 1e6) * 10) / 10;
          return customTankPresetToStandardProduct({
            id: `tank_cfg_saved_${row.id}`,
            name: String(row.name || `${klNum} KL Saved Design`).trim(),
            createdAt: String(row.updated_at || row.created_at || new Date().toISOString()),
            capacityKL: klNum,
            inputs: inp,
          });
        });
    } catch {
      return [];
    }
  })();

  const [presets, configTanks] = await Promise.all([
    presetsPromise,
    withTimeout(savedConfigsPromise, 4000, [] as StandardProduct[]),
  ]);

  const byKey = new Map<string, StandardProduct>();
  const seenNames = new Set<string>();

  presets.forEach((p) => {
    const prod = customTankPresetToStandardProduct(p);
    byKey.set(prod.id, prod);
    seenNames.add(String(p.name || "").trim().toLowerCase());
  });

  configTanks.forEach((prod) => {
    const keyName = String(prod.specs?.presetName || prod.name).trim().toLowerCase();
    if (!seenNames.has(keyName) && !byKey.has(prod.id)) {
      byKey.set(prod.id, prod);
      seenNames.add(keyName);
    }
  });

  return Array.from(byKey.values()).sort(
    (a, b) => Number(a.capacity_litres || 0) - Number(b.capacity_litres || 0),
  );
}




// ==========================================
// 2. ENQUIRIES FUNCTIONS & SEED DATA
// ==========================================
export const INITIAL_PRODUCT_ENQUIRIES: ProductEnquiry[] = [
  {
    id: "enq-grt-tambaram",
    enquiry_no: "ENQ-2026-666",
    quote_no: "QUO/26-27/229/1",
    enquiry_date: "2026-09-11",
    quotation_type: "SUPPLY_TO_SITE",
    customer_name: "GRT",
    address_line1: "Tambaram",
    address_line2: "",
    city: "Chennai",
    pincode: "600064",
    state: "Tamil Nadu",
    contact_salutation: "Mr.",
    contact_person: "Ashwin",
    mobile: "7845859654",
    email: "aswin@097.com",
    landline: "",
    project_name: "Precast Requirement",
    site_location: "Tambaram",
    product_categories: ["Tanks"],
    items_requested: [
      {
        product_id: "prod-1789122542683-969",
        product_name: "Precast Element",
        category: "Tanks",
        tank_capacity: "10.5 KL",
        capacity_litres: 10500,
        description: "10500 Ltrs Precast Water Tank with partition Wall",
        hsn_sac: "68109100",
        qty: 1,
        unit: "Litres",
        dimensions: "3.0m x 2.0m x 1.5m",
        rate_per_unit: 10.67,
        taxable_amount: 112035,
        target_rate: 10.67,
      },
    ],
    sub_total: 112035,
    transport_charges: 0,
    gst_amount: 20166,
    grand_total: 132201,
    estimated_value: 132201,
    target_delivery_date: "2026-10-11",
    source: "Direct Client",
    priority: "Medium",
    status: "New",
    assigned_to: "Sales Team",
    notes: "",
    gst_no: "33AATFV6546M1ZB",
    validity: "21 Working Days",
    delivery_terms: "25 Working Days from the release of work order along with advance",
    concrete_grade: "Concrete – M40 to M60 Grade (High durability watertight mix)",
    steel_grade: "Steel – Fe500 / Fe550 Grade thermo-mechanically treated rebar",
    payment_advance: "a. 75% advance along with work order.",
    payment_balance: "b. Balance 25% amount to be released on the readiness of goods.",
    created_at: "2026-09-11T10:35:00.000Z",
    updated_at: "2026-09-11T10:35:00.000Z",
  },
  {
    id: "enq-1788867670296-646",
    enquiry_no: "ENQ-2026-211",
    quote_no: "QUO/26-27/211/1",
    enquiry_date: "2026-09-08",
    quotation_type: "EX_FACTORY",
    customer_name: "Thivagar",
    address_line1: "7928 Texas Ave",
    address_line2: "",
    city: "Miami",
    pincode: "35094",
    state: "Florida",
    contact_salutation: "Mr.",
    contact_person: "THIVAGAR",
    mobile: "7373132093",
    email: "thivagar151999@gmail.com",
    landline: "",
    project_name: "Easzz",
    site_location: "Chennai",
    product_categories: ["Tanks"],
    items_requested: [
      {
        product_id: "prod-1789122542683-969",
        product_name: "10500 Ltrs Precast Water Tank (10.5 KL)",
        category: "Tanks",
        tank_capacity: "10.5 KL",
        capacity_litres: 10500,
        description: "10500 Ltrs/Water Tank/Rectangular/Heavy Duty/With Cover\n10.5 KL Tank size LX W X H = 3 m X 1.8 m X 2 m ( Inner size )",
        hsn_sac: "68109100",
        qty: 1,
        unit: "Litres",
        dimensions: "3 m X 1.8 m X 2 m ( Inner size )",
        rate_per_unit: 17,
        taxable_amount: 178500,
        target_rate: 17,
      },
      {
        product_name: "15000 Ltrs Precast Water Tank (15 KL)",
        category: "Tanks",
        tank_capacity: "15 KL",
        capacity_litres: 15000,
        description: "15000 Ltrs/Water Tank/Rectangular/Heavy Duty/With Cover\n15 KL Tank size LX W X H = 3 m X 2.5 m X 2 m ( Inner size )",
        hsn_sac: "68109100",
        qty: 1,
        unit: "Litres",
        dimensions: "3 m X 2.5 m X 2 m ( Inner size )",
        rate_per_unit: 15,
        taxable_amount: 225000,
        target_rate: 15,
      },
    ],
    sub_total: 403500,
    transport_charges: 0,
    gst_amount: 72630,
    grand_total: 476130,
    estimated_value: 476130,
    target_delivery_date: "2026-10-08",
    source: "Direct Client",
    priority: "Medium",
    status: "Approved",
    assigned_to: "Sales Team",
    notes: "",
    gst_no: "33AATFV6546M1ZB",
    validity: "21 Working Days",
    delivery_terms: "25 Working Days from the release of work order along with advance",
    concrete_grade: "Concrete – M40 to M60 Grade (High durability watertight mix)",
    steel_grade: "Steel – Fe500 / Fe550 Grade thermo-mechanically treated rebar",
    payment_advance: "a. 75% advance along with work order.",
    payment_balance: "b. Balance 25% amount to be released on the readiness of goods.",
    created_at: "2026-09-08T06:58:56.000Z",
    updated_at: "2026-09-08T06:58:56.000Z",
  },
  {
    id: "enq-in9plus-sample",
    enquiry_no: "ENQ-2026-485",
    quote_no: "QUO/26-27/485/1",
    enquiry_date: "2026-09-08",
    quotation_type: "EX_FACTORY",
    customer_name: "In9Plus",
    address_line1: "Adambakkam",
    address_line2: "",
    city: "Chennai",
    pincode: "600054",
    state: "Tamil Nadu",
    contact_salutation: "Mr.",
    contact_person: "Davis",
    mobile: "7871854533",
    email: "thivagar151999@gmail.com",
    landline: "",
    project_name: "Sample Project",
    site_location: "Adambakkam",
    product_categories: ["Tanks"],
    items_requested: [
      {
        product_id: "prod-1789122542683-969",
        product_name: "10500 Ltrs Precast Water Tank (10.5 KL)",
        category: "Tanks",
        tank_capacity: "10.5 KL",
        capacity_litres: 10500,
        description: "10500 Ltrs/Water Tank/Rectangular/Heavy Duty/With Cover\n10.5 KL Tank size LX W X H = 3 m X 1.8 m X 2 m ( Inner size )",
        hsn_sac: "68109100",
        qty: 1,
        unit: "Litres",
        dimensions: "3 m X 1.8 m X 2 m ( Inner size )",
        rate_per_unit: 17,
        taxable_amount: 178500,
        target_rate: 17,
      },
    ],
    sub_total: 178500,
    transport_charges: 0,
    gst_amount: 32130,
    grand_total: 210630,
    estimated_value: 210630,
    target_delivery_date: "2026-10-08",
    source: "Direct Client",
    priority: "Medium",
    status: "Quoted",
    assigned_to: "Sales Team",
    notes: "",
    gst_no: "33AATFV6546M1ZB",
    validity: "21 Working Days",
    delivery_terms: "25 Working Days from the release of work order along with advance",
    concrete_grade: "Concrete – M40 to M60 Grade (High durability watertight mix)",
    steel_grade: "Steel – Fe500 / Fe550 Grade thermo-mechanically treated rebar",
    payment_advance: "a. 75% advance along with work order.",
    payment_balance: "b. Balance 25% amount to be released on the readiness of goods.",
    created_at: "2026-09-08T08:00:00.000Z",
    updated_at: "2026-09-08T08:00:00.000Z",
  },
];

export function formatEnquiryForSupabase(enq: any) {
  return {
    id: enq.id,
    enquiry_no: enq.enquiry_no,
    quote_no: enq.quote_no || null,
    enquiry_date: enq.enquiry_date || new Date().toISOString().split("T")[0],
    customer_name: enq.customer_name || "",
    address_line1: enq.address_line1 || "",
    address_line2: enq.address_line2 || "",
    city: enq.city || "",
    pincode: enq.pincode || "",
    state: enq.state || "Tamil Nadu",
    contact_salutation: enq.contact_salutation || "Mr.",
    contact_person: enq.contact_person || "",
    mobile: enq.mobile || "",
    email: enq.email || "",
    landline: enq.landline || "",
    project_name: enq.project_name || "",
    site_location: enq.site_location || "",
    product_categories: enq.product_categories || [],
    items_requested: enq.items_requested || [],
    sub_total: Number(enq.sub_total || 0),
    transport_charges: Number(enq.transport_charges || 0),
    gst_amount: Number(enq.gst_amount || 0),
    estimated_value: Number(enq.estimated_value || enq.grand_total || 0),
    target_delivery_date: enq.target_delivery_date || "",
    source: enq.source || "Direct Client",
    priority: enq.priority || "Medium",
    status: enq.status || "New",
    assigned_to: enq.assigned_to || "Sales Team",
    notes: enq.notes || "",
    gst_no: enq.gst_no || "33AATFV6546M1ZB",
    validity: enq.validity || enq.terms_validity || "21 Working Days",
    delivery_terms: enq.delivery_terms || enq.terms_delivery || "25 Working Days from the release of work order along with advance",
    concrete_grade: enq.concrete_grade || enq.material_concrete_grade || "Concrete – M40 to M60 Grade (High durability watertight mix)",
    steel_grade: enq.steel_grade || enq.material_steel_grade || "Steel – Fe500 / Fe550 Grade thermo-mechanically treated rebar",
    payment_advance: enq.payment_advance || enq.payment_terms_advance || "a. 75% advance along with work order.",
    payment_balance: enq.payment_balance || enq.payment_terms_balance || "b. Balance 25% amount to be released on the readiness of goods.",
    scope_of_work: enq.scope_of_work || DEFAULT_SCOPE_OF_WORK,
    created_at: enq.created_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

export async function fetchEnquiries(): Promise<ProductEnquiry[]> {
  // 1. Fetch Server API Endpoint with fast timeout
  const apiPromise = fetch("/api/product-enquiries")
    .then(async (res) => {
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          return data.map((r: any) => ({
            ...r,
            grand_total: Number(r.grand_total || r.estimated_value || 0),
          })) as ProductEnquiry[];
        }
      }
      return [];
    })
    .catch(() => []);

  // 2. Fetch live rows from Supabase Cloud Database
  const supabasePromise = (async () => {
    try {
      const { data, error } = await (supabase as any)
        .from("product_enquiries")
        .select("*")
        .order("created_at", { ascending: false });

      if (!error && data && Array.isArray(data) && data.length > 0) {
        return data.map((row: any) => ({
          ...row,
          grand_total: Number(row.grand_total || row.estimated_value || 0),
        })) as ProductEnquiry[];
      }
    } catch { }
    return [];
  })();

  const [apiRows, supabaseRows] = await Promise.all([
    withTimeout(apiPromise, 800, []),
    withTimeout(supabasePromise, 1000, []),
  ]);

  // 3. Merge DB and API sources
  const mergedMap = new Map<string, ProductEnquiry>();

  if (supabaseRows.length > 0 || apiRows.length > 0) {
    apiRows.forEach((row) => {
      if (row && row.id && row.customer_name !== "Nexus") {
        mergedMap.set(row.id, row);
      }
    });
    supabaseRows.forEach((row) => {
      if (row && row.id && row.customer_name !== "Nexus") {
        mergedMap.set(row.id, row);
      }
    });
  } else {
    INITIAL_PRODUCT_ENQUIRIES.forEach((item) => {
      if (item && item.id) mergedMap.set(item.id, item);
    });
  }

  const finalEnquiries = Array.from(mergedMap.values()).sort((a, b) => {
    const timeA = new Date(a.created_at || 0).getTime();
    const timeB = new Date(b.created_at || 0).getTime();
    return timeB - timeA;
  });

  // If Supabase has rows, auto-seed any missing items in the background
  if (supabaseRows.length > 0 && finalEnquiries.length > supabaseRows.length) {
    try {
      const sanitized = finalEnquiries.map(formatEnquiryForSupabase);
      (supabase as any).from("product_enquiries").upsert(sanitized, { onConflict: "id" }).then(() => { });
    } catch { }
  }

  return finalEnquiries;
}

/**
 * Force sync all local enquiries to Supabase Cloud Database
 */
export async function syncLocalEnquiriesToCloud(): Promise<{ success: boolean; count: number; error?: string }> {
  let localItems: ProductEnquiry[] = INITIAL_PRODUCT_ENQUIRIES;

  try {
    const sanitized = localItems.map(formatEnquiryForSupabase);
    const { error } = await (supabase as any).from("product_enquiries").upsert(sanitized, { onConflict: "id" });
    if (error) throw error;

    // Also sync Standard Products to cloud library if available
    try {
      const libItems: StandardProduct[] = INITIAL_STANDARD_PRODUCTS;
      if (libItems && libItems.length > 0) {
        const sanitizedLib = libItems.map(formatProductForSupabase);
        await (supabase as any).from("standard_product_library").upsert(sanitizedLib, { onConflict: "id" });
      }
    } catch (libErr) {
      console.warn("[Supabase] Standard products sync note:", libErr);
    }

    return { success: true, count: localItems.length };
  } catch (err: any) {
    console.error("[Supabase] sync error:", err);
    return { success: false, count: 0, error: err.message || "Unknown Supabase sync error" };
  }
}

export async function saveEnquiry(enquiry: Partial<ProductEnquiry>): Promise<ProductEnquiry> {
  const newEnquiry: ProductEnquiry = {
    id: enquiry.id || `enq-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    enquiry_no: enquiry.enquiry_no || `ENQ-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
    quote_no: enquiry.quote_no,
    enquiry_date: enquiry.enquiry_date || new Date().toISOString().split("T")[0],
    quotation_type: enquiry.quotation_type || "EX_FACTORY",
    customer_name: enquiry.customer_name || "Direct Client",
    address_line1: enquiry.address_line1 || "",
    address_line2: enquiry.address_line2 || "",
    city: enquiry.city || "",
    pincode: enquiry.pincode || "",
    state: enquiry.state || "Tamil Nadu",
    contact_salutation: enquiry.contact_salutation || "Mr.",
    contact_person: enquiry.contact_person || enquiry.customer_name || "Client Contact",
    mobile: enquiry.mobile || "",
    email: enquiry.email || "",
    landline: enquiry.landline || "",
    project_name: enquiry.project_name || "",
    site_location: enquiry.site_location || "",
    product_categories: enquiry.product_categories || [],
    items_requested: enquiry.items_requested || [],
    sub_total: Number(enquiry.sub_total || 0),
    transport_charges: Number(enquiry.transport_charges || 0),
    gst_amount: Number(enquiry.gst_amount || 0),
    grand_total: Number(enquiry.grand_total || enquiry.estimated_value || 0),
    estimated_value: Number(enquiry.estimated_value || enquiry.grand_total || 0),
    target_delivery_date: enquiry.target_delivery_date || new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().split("T")[0],
    source: enquiry.source || "Direct Client",
    priority: enquiry.priority || "Medium",
    status: enquiry.status || "New",
    assigned_to: enquiry.assigned_to || "Sales Team",
    notes: enquiry.notes || "",
    gst_no: enquiry.gst_no || "33AATFV6546M1ZB",
    validity: enquiry.validity || "21 Working Days",
    delivery_terms: enquiry.delivery_terms || "25 Working Days from the release of work order along with advance",
    concrete_grade: enquiry.concrete_grade || "Concrete – M40 to M60 Grade (High durability watertight mix)",
    steel_grade: enquiry.steel_grade || "Steel – Fe500 / Fe550 Grade thermo-mechanically treated rebar",
    payment_advance: enquiry.payment_advance || "a. 75% advance along with work order.",
    payment_balance: enquiry.payment_balance || "b. Balance 25% amount to be released on the readiness of goods.",
    scope_of_work: enquiry.scope_of_work || DEFAULT_SCOPE_OF_WORK,
    created_at: enquiry.created_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  // 1. Save to Supabase Cloud Table
  try {
    const sanitized = formatEnquiryForSupabase(newEnquiry);
    const { error } = await (supabase as any).from("product_enquiries").upsert([sanitized], { onConflict: "id" });
    if (error) {
      console.warn("[Supabase] Notice saving enquiry to cloud table:", error.message || error);
    } else {
      console.info("[Supabase] Enquiry synced to cloud table:", newEnquiry.enquiry_no);
    }
  } catch (e: any) {
    console.warn("[Supabase] Error during saveEnquiry:", e.message || e);
  }

  // 2. Save to Server API (if server is available)
  try {
    await fetch("/api/product-enquiries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newEnquiry),
    });
  } catch (e) { }

  return newEnquiry;
}

export async function deleteEnquiry(id: string): Promise<void> {
  // 1. Delete from Supabase
  try {
    await (supabase as any).from("product_enquiries").delete().eq("id", id);
  } catch (e) { }

  // 2. Delete from Server API
  try {
    await fetch(`/api/product-enquiries?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  } catch (e) { }
}

export function createQuotationFromLibraryProduct(
  product: StandardProduct,
  options?: {
    quotationType?: QuotationScopeType;
    customRate?: number;
    qty?: number;
    customerName?: string;
    contactPerson?: string;
    mobile?: string;
    email?: string;
    projectName?: string;
    siteLocation?: string;
  }
): ProductEnquiry {
  const isTank = product.category === "Tanks";
  const type = options?.quotationType || "EX_FACTORY";
  const qty = options?.qty || 1;
  const capacityLitres = product.capacity_litres || (isTank ? 10500 : undefined);

  const rateAnalysis = calculateProductRateAnalysis(
    product.volume ?? product.specs?.volume ?? 1.72,
    product.steel_weight ?? product.specs?.steelWeight ?? 0.261,
    product.concrete_grade || product.specs?.concreteGrade || "M40",
    capacityLitres,
    product.category,
    product.rate_analysis_data?.rawRates as any,
    product.rate_analysis_data?.labourMachinery as any,
    product.rate_analysis_data?.factoryOverheadPercent,
    product.rate_analysis_data?.profitMarginPercent,
    product.rate_analysis_data?.siteErection as any
  );

  let effectiveRate = options?.customRate || product.default_rate || product.price || 15;
  if (!options?.customRate) {
    if (type === "EX_FACTORY") {
      effectiveRate = rateAnalysis.derivedRate;
    } else if (type === "SUPPLY_TO_SITE") {
      effectiveRate = rateAnalysis.supplyToSiteDerivedRate;
    } else if (type === "INCLUDING_ERECTION") {
      effectiveRate = rateAnalysis.turnkeyDerivedRate;
    }
  }

  let taxableAmount = 0;
  if (isTank && capacityLitres && capacityLitres > 0) {
    taxableAmount = qty * capacityLitres * effectiveRate;
  } else {
    taxableAmount = qty * effectiveRate;
  }

  const transportCharges = type === "SUPPLY_TO_SITE" && (!isTank || Boolean(options?.customRate))
    ? (rateAnalysis.transportFreightCost || 0)
    : 0;

  const subTotal = taxableAmount;
  const totalTaxable = subTotal + transportCharges;
  const gstAmount = Math.round(totalTaxable * 0.18);
  const grandTotal = totalTaxable + gstAmount;

  return {
    id: `enq-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    enquiry_no: `ENQ-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
    quote_no: `QUO/26-27/${Math.floor(100 + Math.random() * 900)}/1`,
    enquiry_date: new Date().toISOString().split("T")[0],
    quotation_type: type,
    customer_name: options?.customerName || "CASAGRAND BUILDER PRIVATE LIMITED",
    address_line1: "N-1, 5th Floor, Block B, Olympia Technology Park",
    address_line2: "Guindy",
    city: options?.siteLocation || "Chennai",
    pincode: "600032",
    state: "Tamil Nadu",
    contact_salutation: "Mr.",
    contact_person: options?.contactPerson || "Sathish Kumar",
    mobile: options?.mobile || "98401 23456",
    email: options?.email || "purchase@casagrand.co.in",
    landline: "",
    project_name: options?.projectName || `${product.name} Project`,
    site_location: options?.siteLocation || "Chennai",
    product_categories: [product.category],
    items_requested: [
      {
        product_id: product.id,
        product_name: product.name,
        category: product.category,
        tank_capacity: isTank ? (product.subCategory || "10.5 KL") : undefined,
        capacity_litres: capacityLitres,
        description: product.default_description || `${product.name}\n${product.dimensions || ""}`,
        hsn_sac: product.hsn_sac || "68109100",
        qty: qty,
        unit: isTank ? "Litres" : product.unit || "unit",
        dimensions: product.dimensions || product.specs?.dimensions || "",
        rate_per_unit: effectiveRate,
        taxable_amount: taxableAmount,
        target_rate: effectiveRate,
      }
    ],
    sub_total: subTotal,
    transport_charges: transportCharges,
    gst_amount: gstAmount,
    grand_total: grandTotal,
    estimated_value: grandTotal,
    target_delivery_date: new Date(Date.now() + 25 * 24 * 3600 * 1000).toISOString().split("T")[0],
    source: "Direct Client",
    priority: "High",
    status: "Quotation Prepared",
    terms_validity: "21 Working Days",
    terms_delivery: getDeliveryTermsForQuotationType(type),
    scope_of_work: getScopeOfWorkForQuotationType(type),
    material_concrete_grade: product.concrete_grade || "Concrete – M40 to M60 Grade (High durability watertight mix)",
    material_steel_grade: "Steel – Fe500 / Fe550 Grade thermo-mechanically treated rebar",
    payment_terms_advance: "a. 75% advance along with work order.",
    payment_terms_balance: "b. Balance 25% amount to be released on the readiness of goods.",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

// Convert Enquiry to Quotation Proposal
export async function convertEnquiryToQuotation(enquiryId: string): Promise<CustomerQuotation> {
  const enquiries = await fetchEnquiries();
  const enq = enquiries.find(e => e.id === enquiryId);
  if (!enq) throw new Error("Enquiry not found");

  const products = await fetchProductLibrary();

  // Map requested items to standard products if available
  const quoteItems = (enq.items_requested || []).map(it => {
    const matchedProd = it.product_id ? products.find(p => p.id === it.product_id) : undefined;
    const unitRate = it.target_rate || matchedProd?.price || 50000;
    const totalAmount = (it.qty || 1) * unitRate;

    return {
      product_id: matchedProd?.id || it.product_id || `item-${Date.now()}`,
      product_name: it.product_name || matchedProd?.name || "Precast Element",
      category: it.category || matchedProd?.category || "Custom",
      qty: it.qty || 1,
      unit_rate: unitRate,
      total_amount: totalAmount,
      specs: matchedProd?.specs || {
        dimensions: it.dimensions || "Standard Precast Spec",
        concreteGrade: "M40",
        volume: 1.5,
        steelWeight: 0.2,
        weight: "3.6 Tons",
        unit: it.unit || "unit"
      }
    };
  });

  const subtotal = quoteItems.reduce((acc, it) => acc + it.total_amount, 0);
  const marginPercent = 15;
  const marginAmt = (subtotal * marginPercent) / 100;
  const transportCost = 15000;
  const erectionCost = 25000;
  const taxable = subtotal + marginAmt + transportCost + erectionCost;
  const gst = taxable * 0.18;
  const grandTotal = taxable + gst;

  const quote: Partial<CustomerQuotation> = {
    enquiry_id: enq.id,
    enquiry_no: enq.enquiry_no,
    client_name: enq.customer_name,
    customer_address: {
      address_line1: enq.address_line1,
      address_line2: enq.address_line2,
      city: enq.city,
      pincode: enq.pincode,
      state: enq.state,
    },
    contact_info: {
      salutation: enq.contact_salutation,
      contact_person: enq.contact_person,
      mobile: enq.mobile,
      email: enq.email,
      landline: enq.landline,
    },
    project_title: enq.project_name || `${enq.customer_name} Precast Supply`,
    site_location: enq.site_location || `${enq.city}, ${enq.state}`,
    quote_date: new Date().toISOString().split("T")[0],
    valid_until: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().split("T")[0],
    margin_percent: marginPercent,
    transport_cost: transportCost,
    erection_cost: erectionCost,
    status: "Draft",
    items: quoteItems,
    total_taxable: Math.round(taxable),
    gst_amount: Math.round(gst),
    grand_total: Math.round(grandTotal),
    terms: "1. 50% advance along with Purchase Order.\n2. 40% against factory inspection before dispatch.\n3. 10% post site erection & handover."
  };

  const savedQuote = await saveQuotation(quote);

  // Update Enquiry status
  enq.status = "Quotation Prepared";
  await saveEnquiry(enq);

  return savedQuote;
}

// ==========================================
// 3. QUOTATIONS FUNCTIONS (STEP 2)
// ==========================================
export async function fetchQuotations(): Promise<CustomerQuotation[]> {
  const supabasePromise = (async () => {
    try {
      const { data, error } = await (supabase as any)
        .from("customer_quotations")
        .select("*")
        .order("quote_date", { ascending: false });

      if (!error && data && data.length > 0) {
        return data as CustomerQuotation[];
      }
    } catch (e) {
      console.warn("Using local customer quotations fallback:", e);
    }
    return [];
  })();

  const data = await withTimeout(supabasePromise, 1000, []);
  if (data && data.length > 0) return data;
  return [];
}

export async function saveQuotation(quote: Partial<CustomerQuotation>): Promise<CustomerQuotation> {
  const newQuote: CustomerQuotation = {
    id: quote.id || `quote-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    quote_no: quote.quote_no || `QT-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
    enquiry_id: quote.enquiry_id,
    enquiry_no: quote.enquiry_no,
    client_name: quote.client_name || "",
    customer_address: quote.customer_address,
    contact_info: quote.contact_info,
    project_title: quote.project_title || "Precast Supply Project",
    site_location: quote.site_location || "",
    quote_date: quote.quote_date || new Date().toISOString().split("T")[0],
    valid_until: quote.valid_until || new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().split("T")[0],
    margin_percent: quote.margin_percent ?? 15,
    transport_cost: quote.transport_cost ?? 15000,
    erection_cost: quote.erection_cost ?? 25000,
    status: quote.status || "Draft",
    converted_work_order_id: quote.converted_work_order_id,
    converted_project_code: quote.converted_project_code,
    items: quote.items || [],
    total_taxable: quote.total_taxable || 0,
    gst_amount: quote.gst_amount || 0,
    grand_total: quote.grand_total || 0,
    terms: quote.terms || "1. 50% advance along with PO. 2. 40% against dispatch inspection. 3. 10% post erection.",
    created_at: quote.created_at || new Date().toISOString(),
  };

  try {
    await (supabase as any).from("customer_quotations").upsert([newQuote]);
  } catch (e) {
    console.warn("Supabase save quote fallback:", e);
  }

  return newQuote;
}

export async function deleteQuotation(id: string): Promise<void> {
  try {
    await (supabase as any).from("customer_quotations").delete().eq("id", id);
  } catch (e) {
    console.warn("Supabase delete quote fallback:", e);
  }
}

// Convert Quotation to Client Approved Work Order (STEP 3)
export async function convertQuotationToWorkOrder(
  quoteId: string,
  poData: {
    customer_po_no: string;
    customer_po_date?: string;
    advance_amount?: number;
    advance_status?: ProductWorkOrder["advance_status"];
    delivery_deadline?: string;
    scope_of_work?: string;
    special_instructions?: string;
  }
): Promise<ProductWorkOrder> {
  const quotes = await fetchQuotations();
  const quote = quotes.find(q => q.id === quoteId);
  if (!quote) throw new Error("Quotation not found");

  const newWorkOrder: ProductWorkOrder = {
    id: `pwo-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    work_order_no: `PWO-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
    quotation_id: quote.id,
    quotation_no: quote.quote_no,
    enquiry_no: quote.enquiry_no,
    customer_name: quote.client_name,
    customer_po_no: poData.customer_po_no || `PO-${Math.floor(1000 + Math.random() * 9000)}`,
    customer_po_date: poData.customer_po_date || new Date().toISOString().split("T")[0],
    project_name: quote.project_title,
    site_location: quote.site_location,
    delivery_deadline: poData.delivery_deadline || new Date(Date.now() + 45 * 24 * 3600 * 1000).toISOString().split("T")[0],
    customer_address: quote.customer_address || {
      address_line1: "",
      address_line2: "",
      city: "",
      pincode: "",
      state: "Tamil Nadu",
    },
    contact_info: quote.contact_info || {
      salutation: "Mr.",
      contact_person: "",
      mobile: "",
      email: "",
      landline: "",
    },
    contract_value: quote.grand_total,
    advance_amount: poData.advance_amount || Math.round(quote.grand_total * 0.5),
    advance_status: poData.advance_status || "Received",
    status: "Work Order Received",
    items: quote.items,
    scope_of_work: poData.scope_of_work || "Supply, transportation, Crane erection & alignment of precast elements as per approved drawings.",
    payment_milestones: quote.terms || "50% Advance with PO, 40% Against Dispatch Inspection, 10% Post Erection.",
    special_instructions: poData.special_instructions || "Fabricate strictly as per approved BIM structural shop drawings.",
    created_at: new Date().toISOString(),
  };

  const savedWO = await saveProductWorkOrder(newWorkOrder);

  // Update Quotation Status
  quote.status = "Converted to Work Order";
  quote.converted_work_order_id = savedWO.id;
  await saveQuotation(quote);

  // If enquiry linked, update enquiry too
  if (quote.enquiry_id) {
    const enquiries = await fetchEnquiries();
    const enq = enquiries.find(e => e.id === quote.enquiry_id);
    if (enq) {
      enq.status = "Converted to Work Order";
      await saveEnquiry(enq);
    }
  }

  return savedWO;
}

// ==========================================
// 4. PRODUCT WORK ORDERS FUNCTIONS (STEP 3)
// ==========================================
export async function fetchProductWorkOrders(): Promise<ProductWorkOrder[]> {
  const supabasePromise = (async () => {
    try {
      const { data, error } = await (supabase as any)
        .from("product_work_orders")
        .select("*")
        .order("created_at", { ascending: false });

      if (!error && data && data.length > 0) {
        return data as ProductWorkOrder[];
      }
    } catch (e) {
      console.warn("Using local product work orders fallback:", e);
    }
    return [];
  })();

  const data = await withTimeout(supabasePromise, 1000, []);
  if (data && data.length > 0) return data;
  return [];
}

export async function saveProductWorkOrder(wo: Partial<ProductWorkOrder>): Promise<ProductWorkOrder> {
  const newWO: ProductWorkOrder = {
    id: wo.id || `pwo-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    work_order_no: wo.work_order_no || `PWO-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
    quotation_id: wo.quotation_id || "",
    quotation_no: wo.quotation_no || "",
    enquiry_no: wo.enquiry_no,
    customer_name: wo.customer_name || "",
    customer_po_no: wo.customer_po_no || `PO-${Math.floor(1000 + Math.random() * 9000)}`,
    customer_po_date: wo.customer_po_date || new Date().toISOString().split("T")[0],
    project_name: wo.project_name || "",
    site_location: wo.site_location || "",
    delivery_deadline: wo.delivery_deadline || new Date(Date.now() + 45 * 24 * 3600 * 1000).toISOString().split("T")[0],
    customer_address: wo.customer_address || {
      address_line1: "",
      address_line2: "",
      city: "",
      pincode: "",
      state: "Tamil Nadu",
    },
    contact_info: wo.contact_info || {
      salutation: "Mr.",
      contact_person: "",
      mobile: "",
      email: "",
      landline: "",
    },
    contract_value: wo.contract_value || 0,
    advance_amount: wo.advance_amount || 0,
    advance_status: wo.advance_status || "Received",
    status: wo.status || "Work Order Received",
    erp_project_code: wo.erp_project_code,
    items: wo.items || [],
    scope_of_work: wo.scope_of_work || "Precast concrete manufacturing, quality testing, and delivery.",
    payment_milestones: wo.payment_milestones || "As per agreed terms.",
    special_instructions: wo.special_instructions || "",
    created_at: wo.created_at || new Date().toISOString(),
  };

  try {
    await (supabase as any).from("product_work_orders").upsert([newWO]);
  } catch (e) {
    console.warn("Supabase save work order fallback:", e);
  }

  return newWO;
}

export async function deleteProductWorkOrder(id: string): Promise<void> {
  try {
    await (supabase as any).from("product_work_orders").delete().eq("id", id);
  } catch (e) {
    console.warn("Supabase delete work order fallback:", e);
  }
}

// Convert Work Order to ERP Project & Production Elements (STEP 4 -> ERP FACTORY RUN)
export async function convertWorkOrderToErpProject(workOrderId: string, projectCode: string): Promise<string> {
  const workOrders = await fetchProductWorkOrders();
  const wo = workOrders.find(w => w.id === workOrderId);
  if (!wo) throw new Error("Work Order not found");

  const cleanProjectCode = projectCode.trim().toUpperCase();
  const projectName = `${wo.customer_name} - ${wo.project_name}`;

  // 1. Ensure project_master entry exists
  try {
    const { data: existingPM } = await supabase
      .from("project_master")
      .select("id")
      .eq("project_code", cleanProjectCode)
      .maybeSingle();

    if (!existingPM) {
      await supabase.from("project_master").insert([
        {
          project_code: cleanProjectCode,
          project_name: projectName,
          factory_costcentre: `CC-${cleanProjectCode}`,
          site_costcentre: `SITE-${cleanProjectCode}`,
          status: "In Progress",
        }
      ]);
    }
  } catch (pmErr) {
    console.warn("project_master insert warning during conversion:", pmErr);
  }

  // 2. Fetch standard products for items
  const products = await fetchProductLibrary();
  const elementsToInsert: any[] = [];

  wo.items.forEach((item, itemIdx) => {
    const prod = products.find(p => p.id === item.product_id);
    const subType = prod?.subCategory || prod?.category || "Precast Element";

    for (let i = 1; i <= item.qty; i++) {
      const markCode = `${prod?.code || 'EL'}-${cleanProjectCode}-${itemIdx + 1}F-${i.toString().padStart(2, "0")}`;

      const mouldData = prod?.mould_data || {
        info: {
          drawingNo: `${markCode}_M`,
          drawingDate: new Date().toISOString().split("T")[0],
          approvalStatus: "Approved",
          mixDesign: prod?.specs?.concreteGrade || "M40",
          area: prod?.specs?.surfaceArea || 25,
          volume: prod?.specs?.volume || 1.72,
          weight: parseFloat(prod?.specs?.weight || "4.13"),
          revisionNo: "0",
          drawingStatus: "Approved"
        },
        paramValues: {
          area: String(prod?.specs?.surfaceArea || 25),
          count: "1",
          overall_length: "3680",
          overall_height: "2980",
          overall_width: "300",
          volume: String(prod?.specs?.volume || 1.72),
          surface_area: String(prod?.specs?.surfaceArea || 25),
          weight: String(parseFloat(prod?.specs?.weight || "4.13"))
        }
      };

      const steelData = prod?.steel_data || {
        info: {
          drawingNo: `${markCode}_S`,
          drawingDate: new Date().toISOString().split("T")[0],
          approvalStatus: "Approved",
          mixDesign: prod?.specs?.concreteGrade || "M40",
          revisionNo: "0",
          drawingStatus: "Final"
        },
        summary: prod?.specs?.rebarSummary || "8mm-61.00 kg, 16mm-200.60 kg",
        totalWeightKg: Math.round((prod?.specs?.steelWeight || 0.261) * 1000),
        matValues: {
          steel_08: "0.061",
          steel_16: "0.201"
        }
      };

      elementsToInsert.push({
        project_code: cleanProjectCode,
        mark: markCode,
        type: prod?.category || "Precast Element",
        sub_type: subType,
        floor: "Ground Floor",
        zone: "Zone A",
        status: "Planned",
        ifc_guid: prod?.specs?.ifcGuid || null,
        mould_dwg: `${markCode}_M`,
        steel_dwg: `${markCode}_S`,
        mould_data: mouldData,
        steel_data: steelData,
        created_at: new Date().toISOString(),
      });
    }
  });

  // 3. Insert elements into project_elements
  if (elementsToInsert.length > 0) {
    try {
      await supabase.from("project_elements" as any).insert(elementsToInsert);
    } catch (e) {
      console.warn("project_elements conversion insert warning:", e);
    }
  }

  // 4. Update Work Order status & link
  wo.status = "Approved for Production";
  wo.erp_project_code = cleanProjectCode;
  await saveProductWorkOrder(wo);

  return cleanProjectCode;
}

