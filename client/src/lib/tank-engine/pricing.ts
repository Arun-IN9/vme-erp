import { TankParameters, BOQQuantities, RateCard, QuotationItem } from "./types";

/**
 * Default rate card values in INR
 */
export const DEFAULT_RATE_CARD: RateCard = {
  concretePerCum: {
    M30: 5400,
    M40: 5900,
    M50: 6400,
    M60: 6900,
  },
  steelRebarPerKg: 68,     // 68 INR per kg
  formworkPerSqm: 380,     // 380 INR per m2
  waterproofingPerSqm: 240, // 240 INR per m2
  steelPlatePerKg: 85,     // 85 INR per kg
  excavationPerCum: 280,   // 280 INR per m3
  labourPerCum: 1100,      // 1100 INR per m3 of concrete
  transportLumpsum: 18000, // 18000 INR
};

/**
 * Calculates a detailed pricing breakdown and returns the final quote
 */
export function calculatePricing(
  params: TankParameters,
  boq: BOQQuantities,
  rateCard: RateCard = DEFAULT_RATE_CARD,
  marginPercent = 15
): QuotationItem["pricingBreakdown"] {
  const concRate = rateCard.concretePerCum[params.concreteGrade] || 5400;

  const concreteCost = boq.concreteVolume * concRate;
  const rebarCost = boq.steelRebarWeight * rateCard.steelRebarPerKg;
  const formworkCost = boq.formworkArea * rateCard.formworkPerSqm;
  const waterproofingCost = boq.waterproofingArea * rateCard.waterproofingPerSqm;
  const structuralSteelCost = boq.steelPlateWeight * rateCard.steelPlatePerKg;
  const excavationCost = boq.excavationVolume * rateCard.excavationPerCum;
  
  // Labour cost scales with concrete volume
  const labourCost = boq.concreteVolume * rateCard.labourPerCum;

  // Subtotal without GST or Transport
  const subtotal = 
    concreteCost + 
    rebarCost + 
    formworkCost + 
    waterproofingCost + 
    structuralSteelCost + 
    excavationCost + 
    labourCost + 
    rateCard.transportLumpsum;

  // Standard GST of 18% on materials & services
  const gstRate = 0.18;
  const gstAmount = subtotal * gstRate;
  const totalCost = subtotal + gstAmount;

  return {
    concreteCost: Number(concreteCost.toFixed(2)),
    rebarCost: Number(rebarCost.toFixed(2)),
    formworkCost: Number(formworkCost.toFixed(2)),
    waterproofingCost: Number(waterproofingCost.toFixed(2)),
    structuralSteelCost: Number(structuralSteelCost.toFixed(2)),
    excavationCost: Number(excavationCost.toFixed(2)),
    labourCost: Number(labourCost.toFixed(2)),
    basicSubtotal: Number(subtotal.toFixed(2)),
    gstAmount: Number(gstAmount.toFixed(2)),
    totalCost: Number(totalCost.toFixed(2)),
  };
}
