import type { ProductModule, Run, Inputs } from "@/lib/engine";
import { extractItemizedElements, type ItemizedElement } from "@/components/configurator/elements-schedule";

export interface QuotationElementItem {
  id: string;
  product_category: string;
  selected_product_id: string;
  is_custom_product: boolean;
  product_name: string;
  dimensions: string;
  unit: string;
  capacity_litres: string | number;
  qty: string | number;
  unit_rate: string | number;
  taxable_amount: number;
  hsn_sac: string;
  description: string;
}

/**
 * Builds itemized finished precast product element quote items (Solid Slabs, Columns, Footings for wall,
 * Troughs and Covers for drain) with proportional rate allocation matching the final quoted value.
 */
export function buildQuotationElementItems(
  m: ProductModule | undefined,
  r: Run,
  inputs: Inputs,
  finalQuotedValue?: number
): QuotationElementItem[] {
  const pKey = m?.key || (r.inputs?.["construction"] !== undefined ? "tank" : "wall");

  // 1. Water Tank is handled by its dedicated 6-element or 2-element tank engine
  if (pKey === "tank") {
    return [];
  }

  // 2. Compound Wall
  if (pKey === "wall") {
    let elements: ItemizedElement[] = [];
    try {
      if (m) elements = extractItemizedElements(m, r, inputs);
    } catch (e) {
      console.warn("Could not extract itemized elements for wall:", e);
    }

    const slabElements = elements.filter(e => e.category === "Slab" || e.category === "Custom");
    const colElements = elements.filter(e => e.category === "Column");
    const ftgElements = elements.filter(e => e.category === "Footing");
    const copElements = elements.filter(e => e.category === "Column Coping");
    const retElements = elements.filter(e => e.category === "Retaining Wall");

    const wallLength = Number(inputs["length"]) || 50000;
    const spacing = Number(inputs["spacing"]) || 6820;
    const estBays = Math.max(1, Math.ceil(wallLength / spacing));
    const grade = String(inputs["grade"] || "M40");

    const slabQty = slabElements.length > 0 ? slabElements.reduce((s, e) => s + e.qty, 0) : estBays * 2;
    const colQty = colElements.length > 0 ? colElements.reduce((s, e) => s + e.qty, 0) : estBays + 1;
    const ftgQty = ftgElements.length > 0 ? ftgElements.reduce((s, e) => s + e.qty, 0) : estBays + 1;
    const copQty = copElements.length > 0 ? copElements.reduce((s, e) => s + e.qty, 0) : 0;
    const retQty = retElements.length > 0 ? retElements.reduce((s, e) => s + e.qty, 0) : 0;

    const slabSample = slabElements[0];
    const slabDims = slabSample
      ? `${slabSample.length} × ${slabSample.width} × ${slabSample.height || slabSample.thickness} mm`
      : `${spacing} × 1200 × 120 mm`;

    const colSample = colElements[0];
    const colDims = colSample
      ? `${colSample.length} × ${colSample.width} × ${colSample.height} mm`
      : `250 × 350 × ${(Number(inputs["height"]) || 2400) + 1000} mm`;

    const ftgSample = ftgElements[0];
    const ftgDims = ftgSample
      ? `${ftgSample.length} × ${ftgSample.width} × ${ftgSample.height} mm`
      : `2500 × 1250 × 200 mm`;

    const slabBase = slabElements.length > 0
      ? slabElements.reduce((s, e) => s + e.totalCost, 0)
      : slabQty * 9500;
    const colBase = colElements.length > 0
      ? colElements.reduce((s, e) => s + e.totalCost, 0)
      : colQty * 8500;
    const ftgBase = ftgElements.length > 0
      ? ftgElements.reduce((s, e) => s + e.totalCost, 0)
      : ftgQty * 7200;
    const copBase = copElements.reduce((s, e) => s + e.totalCost, 0);
    const retBase = retElements.reduce((s, e) => s + e.totalCost, 0);

    const totalBase = slabBase + colBase + ftgBase + copBase + retBase;
    const targetTotal = (finalQuotedValue && finalQuotedValue > 0) ? finalQuotedValue : (r.total || totalBase);
    const ratio = totalBase > 0 ? targetTotal / totalBase : 1;

    const items: QuotationElementItem[] = [];

    // 1. Solid Wall Slabs
    const slabRate = Math.max(100, Math.round((slabBase / Math.max(slabQty, 1)) * ratio));
    const slabTaxable = slabRate * slabQty;
    items.push({
      id: "item-1",
      product_category: "Compound Wall",
      selected_product_id: "CUSTOM",
      is_custom_product: true,
      product_name: "Precast Prestressed Wall Panels (Solid Slab)",
      dimensions: `${slabDims} (${grade} Grade)`,
      unit: "Panels",
      capacity_litres: "",
      qty: String(slabQty),
      unit_rate: String(slabRate),
      taxable_amount: slabTaxable,
      hsn_sac: "68109100",
      description: `Precast Prestressed Wall Panels (Solid Slab)\nDimensions: ${slabDims} (${grade} Grade)\nHigh durability prestressed precast concrete panel with lifting loops`,
    });

    // 2. Precast Columns
    const colRate = Math.max(100, Math.round((colBase / Math.max(colQty, 1)) * ratio));
    const colTaxable = colRate * colQty;
    items.push({
      id: "item-2",
      product_category: "Compound Wall",
      selected_product_id: "CUSTOM",
      is_custom_product: true,
      product_name: "Precast Columns & H-Posts",
      dimensions: `${colDims} (M45 Grade)`,
      unit: "Posts",
      capacity_litres: "",
      qty: String(colQty),
      unit_rate: String(colRate),
      taxable_amount: colTaxable,
      hsn_sac: "68109100",
      description: `Precast Columns & H-Posts\nDimensions: ${colDims} (M45 Grade)\nHeavy-duty precast slotted post for interlocking wall slabs`,
    });

    // 3. Precast Footings
    const ftgRate = Math.max(100, Math.round((ftgBase / Math.max(ftgQty, 1)) * ratio));
    const ftgTaxable = ftgRate * ftgQty;
    items.push({
      id: "item-3",
      product_category: "Compound Wall",
      selected_product_id: "CUSTOM",
      is_custom_product: true,
      product_name: "Precast Pocket Footings (Socket Base)",
      dimensions: `${ftgDims} (M35 Grade)`,
      unit: "Units",
      capacity_litres: "",
      qty: String(ftgQty),
      unit_rate: String(ftgRate),
      taxable_amount: ftgTaxable,
      hsn_sac: "68109100",
      description: `Precast Pocket Footings (Socket Base)\nDimensions: ${ftgDims} (M35 Grade)\nReinforced pocket foundation with integrated socket recess for column grouting`,
    });

    // 4. Coping Beam if present
    if (copQty > 0) {
      const copRate = Math.max(50, Math.round((copBase / Math.max(copQty, 1)) * ratio));
      const copTaxable = copRate * copQty;
      items.push({
        id: `item-${items.length + 1}`,
        product_category: "Compound Wall",
        selected_product_id: "CUSTOM",
        is_custom_product: true,
        product_name: "Precast Coping Cap Beams",
        dimensions: `300 × 150 mm Continuous Cap (M30 Grade)`,
        unit: "Units",
        capacity_litres: "",
        qty: String(copQty),
        unit_rate: String(copRate),
        taxable_amount: copTaxable,
        hsn_sac: "68109100",
        description: `Precast Coping Cap Beams\nDimensions: 300 × 150 mm Continuous Cap (M30 Grade)`,
      });
    }

    // 5. Retaining Panels if present
    if (retQty > 0) {
      const retRate = Math.max(100, Math.round((retBase / Math.max(retQty, 1)) * ratio));
      const retTaxable = retRate * retQty;
      items.push({
        id: `item-${items.length + 1}`,
        product_category: "Compound Wall",
        selected_product_id: "CUSTOM",
        is_custom_product: true,
        product_name: "Precast Retaining Wall Panels (HCRW)",
        dimensions: `${slabDims} (150mm Heavy Duty M40)`,
        unit: "Panels",
        capacity_litres: "",
        qty: String(retQty),
        unit_rate: String(retRate),
        taxable_amount: retTaxable,
        hsn_sac: "68109100",
        description: `Precast Retaining Wall Panels (HCRW)\nDimensions: ${slabDims} (150mm Heavy Duty M40)`,
      });
    }

    // Reconcile difference to match targetTotal exactly on item-1
    const currentSum = items.reduce((s, it) => s + it.taxable_amount, 0);
    const diff = Math.round(targetTotal) - currentSum;
    if (diff !== 0 && items.length > 0) {
      items[0].taxable_amount += diff;
      items[0].unit_rate = String(Math.round(items[0].taxable_amount / Math.max(Number(items[0].qty), 1)));
    }

    return items;
  }

  // 3. Precast Drain
  if (pKey === "drain") {
    let elements: ItemizedElement[] = [];
    try {
      if (m) elements = extractItemizedElements(m, r, inputs);
    } catch (e) {
      console.warn("Could not extract itemized elements for drain:", e);
    }

    const troughElements = elements.filter(e => e.category === "Drain Trough");
    const coverElements = elements.filter(e => e.category === "Drain Cover");

    const runM = Number(inputs["run"]) || Number(inputs["length"]) || 30000;
    const unitL = Number(inputs["unitLength"]) || 1500;
    const estUnits = Math.max(1, Math.ceil(runM / unitL));
    const hasCover = String(inputs["cover"]).toLowerCase() === "yes" || String(inputs["cover"]) === "true" || coverElements.length > 0;
    const grade = String(inputs["grade"] || "M35");

    const troughQty = troughElements.length > 0 ? troughElements.reduce((s, e) => s + e.qty, 0) : estUnits;
    const coverQty = hasCover ? (coverElements.length > 0 ? coverElements.reduce((s, e) => s + e.qty, 0) : estUnits) : 0;

    const tSample = troughElements[0];
    const troughDims = tSample
      ? `${tSample.length} × ${tSample.width} × ${tSample.height} mm`
      : `${unitL} × ${(Number(inputs["width"]) || 600) + 200} × ${(Number(inputs["depth"]) || 600) + 100} mm`;

    const cSample = coverElements[0];
    const coverDims = cSample
      ? `${cSample.length} × ${cSample.width} × ${cSample.height} mm`
      : `${unitL} × ${(Number(inputs["width"]) || 600) + 200} × ${Number(inputs["coverT"]) || 100} mm`;

    const troughBase = troughElements.length > 0
      ? troughElements.reduce((s, e) => s + e.totalCost, 0)
      : troughQty * 5200;
    const coverBase = coverQty > 0
      ? (coverElements.length > 0 ? coverElements.reduce((s, e) => s + e.totalCost, 0) : coverQty * 1800)
      : 0;

    const totalBase = troughBase + coverBase;
    const targetTotal = (finalQuotedValue && finalQuotedValue > 0) ? finalQuotedValue : (r.total || totalBase);
    const ratio = totalBase > 0 ? targetTotal / totalBase : 1;

    const items: QuotationElementItem[] = [];

    // 1. Drain Trough Channel
    const troughRate = Math.max(100, Math.round((troughBase / Math.max(troughQty, 1)) * ratio));
    const troughTaxable = troughRate * troughQty;
    items.push({
      id: "item-1",
      product_category: "Drain",
      selected_product_id: "CUSTOM",
      is_custom_product: true,
      product_name: "Precast U-Drain Modular Trough Units",
      dimensions: `${troughDims} (${grade} Grade)`,
      unit: "Units",
      capacity_litres: "",
      qty: String(troughQty),
      unit_rate: String(troughRate),
      taxable_amount: troughTaxable,
      hsn_sac: "68109100",
      description: `Precast U-Drain Modular Trough Units\nDimensions: ${troughDims} (${grade} Grade)\nReinforced precast U-shaped stormwater channel with tongue-and-groove joint`,
    });

    // 2. Drain Cover Slab (if applicable)
    if (coverQty > 0) {
      const coverRate = Math.max(100, Math.round((coverBase / Math.max(coverQty, 1)) * ratio));
      const coverTaxable = coverRate * coverQty;
      items.push({
        id: "item-2",
        product_category: "Drain",
        selected_product_id: "CUSTOM",
        is_custom_product: true,
        product_name: "Precast Heavy Duty Drain Cover Slabs",
        dimensions: `${coverDims} (M40 Grade)`,
        unit: "Units",
        capacity_litres: "",
        qty: String(coverQty),
        unit_rate: String(coverRate),
        taxable_amount: coverTaxable,
        hsn_sac: "68109100",
        description: `Precast Heavy Duty Drain Cover Slabs\nDimensions: ${coverDims} (M40 Grade)\nTraffic load-rated reinforced precast slab cover with integrated lifting hooks`,
      });
    }

    // Reconcile difference to match targetTotal exactly
    const currentSum = items.reduce((s, it) => s + it.taxable_amount, 0);
    const diff = Math.round(targetTotal) - currentSum;
    if (diff !== 0 && items.length > 0) {
      items[0].taxable_amount += diff;
      items[0].unit_rate = String(Math.round(items[0].taxable_amount / Math.max(Number(items[0].qty), 1)));
    }

    return items;
  }

  return [];
}
