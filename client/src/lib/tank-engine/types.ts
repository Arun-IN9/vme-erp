export interface TankParameters {
  capacityLiters: number;
  length: number; // in meters
  width: number; // in meters
  height: number; // in meters
  wallThickness: number; // in mm
  baseThickness: number; // in mm
  roofThickness: number; // in mm
  roofType: "flat" | "none";
  manholeSize: number; // in mm (square opening size in roof)
  nozzleCount: number;
  nozzleDiameter: number; // in mm
  
  // Rebar details
  concreteCover: number; // in mm
  verticalBarDia: number; // in mm
  verticalBarSpacing: number; // in mm
  hoopBarDia: number; // in mm
  hoopBarSpacing: number; // in mm
  baseMeshDia: number; // in mm
  baseMeshSpacing: number; // in mm
  ringBeamBarDia: number; // in mm
  ringBeamBarCount: number;

  // Material Grade
  concreteGrade: "M30" | "M40" | "M50" | "M60";
  steelGrade: "Fe500" | "Fe550" | "Fe600";
}

export interface BBSItem {
  mark: string;
  description: string;
  diameter: number; // in mm (bar size)
  shape: string; // e.g., "Straight", "L-Shape Link", "90deg Hook"
  spacing: number; // in mm
  count: number;
  cuttingLength: number; // in meters
  unitWeight: number; // kg/m
  totalWeight: number; // kg
}

export interface BOQQuantities {
  concreteVolume: number; // m3
  steelRebarWeight: number; // kg
  formworkArea: number; // m2
  waterproofingArea: number; // m2 (inside walls + base)
  steelPlateWeight: number; // kg (manhole cover frame, nozzles)
  excavationVolume: number; // m3
}

export interface RateCard {
  concretePerCum: Record<string, number>; // grade -> rate per m3
  steelRebarPerKg: number;
  formworkPerSqm: number;
  waterproofingPerSqm: number;
  steelPlatePerKg: number;
  excavationPerCum: number;
  labourPerCum: number; // concrete pouring and assembly labour
  transportLumpsum: number;
}

export interface QuotationItem {
  id: string;
  name: string;
  parameters: TankParameters;
  boq: BOQQuantities;
  bbs: BBSItem[];
  pricingBreakdown: {
    concreteCost: number;
    rebarCost: number;
    formworkCost: number;
    waterproofingCost: number;
    structuralSteelCost: number;
    excavationCost: number;
    labourCost: number;
    basicSubtotal: number;
    gstAmount: number;
    totalCost: number;
  };
  marginPercent: number;
  finalPrice: number;
}
