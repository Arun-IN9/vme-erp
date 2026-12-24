import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { getProductSteelKg } from "@/lib/steel-units";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import {
  Plus,
  Pencil,
  Trash2,
  Search,
  Send,
  Download,
  FileText,
  Truck,
  HardHat,
  Package,
  Layers,
  Calculator,
  Building2,
  CheckCircle2,
  ExternalLink,
  Info,
  Eye,
  Printer,
  Edit3,
  Save,
  Check,
  X,
  Sparkles,
  RotateCcw,
  History,
  BookOpen,
  TrendingUp,
} from "lucide-react";
import { fmtINR, fmtExactINR } from "@/lib/mock";
import {
  StandardProduct,
  INITIAL_STANDARD_PRODUCTS,
  fetchProductLibrary,
  QuotationScopeType,
  SALES_PRODUCT_CATEGORIES,
  SalesProductCategory,
  mapSalesCategoryToLibraryCategory,
  numberToIndianWords,
  getQuotationTypeLabel,
  getDeliveryTermsForQuotationType,
  getScopeOfWorkForQuotationType,
  calculateProductRateAnalysis,
  ProductRateAnalysisCalculation,
  calculateTableRateBreakdown,
  ProductRateBreakdownTableData,
  DEFAULT_PRODUCT_RAW_RATES,
  parseProductWeightTonnes,
  getRecommendedCraneSpecs,
} from "@/lib/product-library";
import {
  getEnquiryTopographySurvey,
  computeCompoundWallWorkout,
  getCachedEnquiriesSync,
  ENQUIRIES_UPDATED_EVENT,
  type EnquiryTopographySurvey,
} from "@/lib/topography-survey-db";
import { generateCustomerEnquiryPDF, buildCustomerEnquiryPDFBlob } from "@/lib/pdfExport";
import {
  allInclusiveRateNote,
  isRatesAllInclusive,
  restoreSupplyWorkout,
  supplyBasisLabel,
  supplyLineAmount,
  supplyLineQty,
  trailerCount,
} from "@/lib/supply-erection-workout";

// Direct ESM brochure asset imports for guaranteed loading & bundling
import brochureCoverImg from "@/assets/Quote_images/brochure_cover.png";
import dimensionsDiagramImg from "@/assets/Quote_images/about_dimensions_diagram.png";
import installationStepsImg from "@/assets/Quote_images/installation_steps_material_spec.png";
import galleryBenefitsImg from "@/assets/Quote_images/gallery_benefits.png";

export const Route = createFileRoute("/sales/quotes")({
  validateSearch: (search: Record<string, unknown>): { enquiry_id?: string; from_configurator?: boolean | string } => {
    return {
      enquiry_id: (search.enquiry_id as string) || undefined,
      from_configurator: (search.from_configurator as any) || undefined,
    };
  },
  head: () => ({
    meta: [
      { title: "Quotations · VME Precast ERP" },
      { name: "description", content: "Prepare, preview, customize and send official precast quotations with delivery logistics and rate analysis." },
      { property: "og:title", content: "Quotations · VME Precast ERP" },
      { property: "og:description", content: "Send quotations and track conversion to sales or purchase orders." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: QuotesPage,
});

const STATUSES = ["Draft", "Sent", "Accepted", "Rejected", "Expired"];
const CONVERSIONS = ["Not Converted", "Sales Order", "Purchase Order"];

export interface QuoteItem {
  id: string;
  product_category: SalesProductCategory;
  selected_product_id: string;
  is_custom_product: boolean;
  product_name: string;
  dimensions: string;
  unit: string;
  capacity_litres: string | number;
  qty: string | number;
  unit_rate: string | number;
  hsn_sac?: string;
  description?: string;
  // Rate analysis & Configurator fields
  concrete_volume?: number;
  steel_weight_kg?: number;
  concrete_grade?: string;
  total_production_cost?: number;
  production_rate_per_ltr?: number;
  margin_rate_per_ltr?: number;
  rate_analysis_rows?: any[];
  table_rate_breakdown?: any;
  rate_analysis_data?: any;
}

const defaultFirstItem: QuoteItem = {
  id: "item-1",
  product_category: "Water Tank",
  selected_product_id: "",
  is_custom_product: false,
  product_name: "Precast Water Tank",
  dimensions: "",
  unit: "Litres",
  capacity_litres: "",
  qty: "1",
  unit_rate: "0",
  hsn_sac: "68109100",
};

const emptyForm = {
  id: "",
  quote_no: "",
  enquiry_id: "",
  requirement_type: "Products" as "Products" | "Project",
  customer_name: "",
  contact_person: "",
  phone: "",
  email: "",
  location: "",
  address_line1: "",
  address_line2: "",
  city: "",
  state: "",
  gst_no: "",
  project_title: "",
  quote_date: new Date().toISOString().slice(0, 10),
  valid_until: "",
  // Multi-item support
  items: [defaultFirstItem] as QuoteItem[],
  // Single-product fallback fields for backwards compatibility
  selected_product_id: "",
  is_custom_product: false,
  product_name: "Precast Water Tank",
  product_category: "Water Tank" as SalesProductCategory,
  dimensions: "",
  unit: "Litres",
  capacity_litres: "",
  qty: "1",
  product_weight_tonnes: "",
  unit_rate: "0",
  // Scope Mode: EX_FACTORY | SUPPLY_TO_SITE | INCLUDING_ERECTION
  quotation_type: "EX_FACTORY" as QuotationScopeType,
  // Transport Calculator parameters (Mode 2 & 3)
  transport_km_range: "50",
  transport_vehicle_count: "1",
  transport_rate_mode: "PER_KM" as "PER_KM" | "FLAT_TRIP",
  transport_rate_per_km: "95",
  transport_flat_per_vehicle: "15000",
  // Erection Additional Costs (Mode 3)
  erection_crane_cost: "20000",
  erection_manpower_cost: "12000",
  erection_other_cost: "8000",
  // Commercial terms customization
  terms_validity: "21 Working Days",
  terms_delivery: "25 Working Days from the release of work order along with advance",
  payment_terms_advance: "a.  75% advance along with work order.",
  payment_terms_balance: "b.  Balance 25% amount to be released on the readiness of goods.",
  material_concrete_grade: "Concrete – M40 to M60 Grade (High durability watertight mix)",
  material_steel_grade: "Steel – Fe500 / Fe550 Grade thermo-mechanically treated rebar",
  scope_of_work: [] as any[],
  // Financials
  quote_amount: "0",
  tax_percent: "18",
  notes: "",
  sent_on: "",
  status: "Draft",
  conversion_type: "Not Converted",
  converted_ref_no: "",
  converted_on: "",
  rate_analysis_data: null as any,
  table_rate_breakdown: null as any,
};

function formatEnquirySelectLabel(e: any): string {
  const enqNo = e.enquiry_no || "ENQ";
  const custName = e.customer_name || "Customer";

  let cleanCategory = "";
  if (e.product_category) {
    if (e.product_category.includes(";") || e.product_category.includes(":")) {
      const parts = e.product_category.split(";").map((s: string) => s.trim()).filter(Boolean);
      if (parts.length > 1) {
        const firstCat = parts[0].split(":")[0].trim();
        cleanCategory = `${firstCat} (+${parts.length - 1} items)`;
      } else if (parts.length === 1) {
        cleanCategory = parts[0].split(":")[0].trim();
      }
    } else {
      cleanCategory = e.product_category.trim();
    }
  } else if (e.product_type) {
    cleanCategory = e.product_type;
  }

  return cleanCategory ? `${enqNo} — ${custName} (${cleanCategory})` : `${enqNo} — ${custName}`;
}

function normalizeQuoteForPreview(row: any, calcEngine?: any) {
  const isProject = row.requirement_type === "Project";
  const exFact = Number(row.ex_factory_amount || (calcEngine ? calcEngine.exFactoryBase : 0));

  const scope = (row.quotation_type as QuotationScopeType) || "EX_FACTORY";
  const isExFactory = scope === "EX_FACTORY";
  const isTurnkey = scope === "INCLUDING_ERECTION";

  const rowRa = row.rate_analysis_data || row.items?.[0]?.rate_analysis_data;
  const allIn = row.rates_all_inclusive === true || isRatesAllInclusive(rowRa);
  const transport = isExFactory || allIn ? 0 : Number(row.transport_charges || row.transport_cost || (calcEngine ? calcEngine.transportCost : 0));
  const craneCost = Number(row.erection_crane_cost || row.meta?.erection_crane_cost || (calcEngine ? calcEngine.erectionCraneCost : 0));
  const manpowerCost = Number(row.erection_manpower_cost || row.meta?.erection_manpower_cost || (calcEngine ? calcEngine.erectionManpowerCost : 0));
  const otherCost = Number(row.erection_other_cost || row.meta?.erection_other_cost || (calcEngine ? calcEngine.erectionOtherCost : 0));
  const totalBreakdown = craneCost + manpowerCost + otherCost;
  const rawErection = Number(row.erection_charges || row.erection_cost || (calcEngine ? calcEngine.erectionCost : 0));
  const erection = allIn ? 0 : isTurnkey ? (rawErection > 0 ? rawErection : (totalBreakdown > 0 ? totalBreakdown : 32000)) : (rawErection > 0 ? rawErection : 0);

  let items: any[] = [];
  const rawItemsList =
    (row.items && Array.isArray(row.items) && row.items.length > 0)
      ? row.items
      : (row.items_requested && Array.isArray(row.items_requested) && row.items_requested.length > 0)
        ? row.items_requested
        : (row.meta?.items && Array.isArray(row.meta.items) && row.meta.items.length > 0)
          ? row.meta.items
          : (row.meta?.items_requested && Array.isArray(row.meta.items_requested) && row.meta.items_requested.length > 0)
            ? row.meta.items_requested
            : null;

  if (rawItemsList && rawItemsList.length > 0) {
    const isRawBreakdown = rawItemsList.some((it: any) => {
      const nm = (it.product_name || it.item || "").toLowerCase();
      return (
        nm.includes("concrete m") ||
        nm.includes("steel labour") ||
        nm.includes("consumable") ||
        nm.includes("plant machinery") ||
        nm.includes("mould amortisation") ||
        nm.includes("prestressing strand")
      );
    });

    if (isRawBreakdown) {
      const totalRaw = rawItemsList.reduce((s: number, it: any) => {
        const amt = Number(it.taxable_amount ?? it.amount);
        if (!isNaN(amt) && amt > 0) return s + amt;
        const q = parseFloat(String(it.qty)) || 1;
        const r = parseFloat(String(it.unit_rate ?? it.rate_per_unit ?? it.price ?? 0)) || 0;
        return s + q * r;
      }, 0);

      const targetVal = totalRaw > 0 ? totalRaw : 1500000;
      const isDrain = row.product_category === "Drain" || (typeof row.project_title === "string" && row.project_title.toLowerCase().includes("drain"));

      if (isDrain) {
        const uCount = 20;
        const tRate = Math.round((targetVal * 0.75) / uCount);
        const cRate = Math.round((targetVal * 0.25) / uCount);
        items = [
          {
            id: "item-1",
            product_name: "Precast U-Drain Modular Trough Units",
            product_category: "Drain",
            category: "Drain",
            selected_product_id: "CUSTOM",
            is_custom_product: true,
            dimensions: "1500 × 800 × 700 mm (M35 Grade)",
            unit: "Units",
            qty: uCount,
            rate_per_unit: tRate,
            taxable_amount: tRate * uCount,
            hsn_sac: "68109100",
            description: "Precast U-Drain Modular Trough Units\nDimensions: 1500 × 800 × 700 mm (M35 Grade)\nReinforced precast U-shaped stormwater channel with tongue-and-groove joint",
          },
          {
            id: "item-2",
            product_name: "Precast Heavy Duty Drain Cover Slabs",
            product_category: "Drain",
            category: "Drain",
            selected_product_id: "CUSTOM",
            is_custom_product: true,
            dimensions: "1500 × 800 × 100 mm (M40 Grade)",
            unit: "Units",
            qty: uCount,
            rate_per_unit: cRate,
            taxable_amount: Math.round(targetVal) - (tRate * uCount),
            hsn_sac: "68109100",
            description: "Precast Heavy Duty Drain Cover Slabs\nDimensions: 1500 × 800 × 100 mm (M40 Grade)\nTraffic load-rated reinforced precast slab cover with integrated lifting hooks",
          },
        ];
      } else {
        const pQty = 20;
        const cQty = 11;
        const fQty = 11;
        const pRate = Math.round((targetVal * 0.50) / pQty);
        const cRate = Math.round((targetVal * 0.28) / cQty);
        const pTax = pRate * pQty;
        const cTax = cRate * cQty;
        const fTax = Math.round(targetVal) - pTax - cTax;
        const fRate = Math.round(fTax / fQty);
        items = [
          {
            id: "item-1",
            product_name: "Precast Prestressed Wall Panels (Solid Slab)",
            product_category: "Compound Wall",
            category: "Wall Panel",
            selected_product_id: "CUSTOM",
            is_custom_product: true,
            dimensions: "6820 × 1200 × 120 mm (M40 Grade)",
            unit: "Panels",
            qty: pQty,
            rate_per_unit: pRate,
            taxable_amount: pTax,
            hsn_sac: "68109100",
            description: "Precast Prestressed Wall Panels (Solid Slab)\nDimensions: 6820 × 1200 × 120 mm (M40 Grade)\nHigh durability prestressed precast concrete panel with lifting loops",
          },
          {
            id: "item-2",
            product_name: "Precast Columns & H-Posts",
            product_category: "Compound Wall",
            category: "Column",
            selected_product_id: "CUSTOM",
            is_custom_product: true,
            dimensions: "250 × 350 × 3400 mm (M45 Grade)",
            unit: "Posts",
            qty: cQty,
            rate_per_unit: cRate,
            taxable_amount: cTax,
            hsn_sac: "68109100",
            description: "Precast Columns & H-Posts\nDimensions: 250 × 350 × 3400 mm (M45 Grade)\nHeavy-duty precast slotted post for interlocking wall slabs",
          },
          {
            id: "item-3",
            product_name: "Precast Pocket Footings (Socket Base)",
            product_category: "Compound Wall",
            category: "Footing",
            selected_product_id: "CUSTOM",
            is_custom_product: true,
            dimensions: "2500 × 1250 × 200 mm (M35 Grade)",
            unit: "Units",
            qty: fQty,
            rate_per_unit: fRate,
            taxable_amount: fTax,
            hsn_sac: "68109100",
            description: "Precast Pocket Footings (Socket Base)\nDimensions: 2500 × 1250 × 200 mm (M35 Grade)\nReinforced pocket foundation with integrated socket recess for column grouting",
          },
        ];
      }
    } else {
      items = rawItemsList.map((it: any, idx: number) => {
        const isTank = it.product_category === "Water Tank" || (it.unit || "").toLowerCase().includes("litre");
        const cap = parseFloat(String(it.capacity_litres)) || 0;
        const q = Math.max(1, parseFloat(String(it.qty)) || 1);
        const r = parseFloat(String(it.unit_rate ?? it.rate_per_unit ?? it.price ?? 0)) || 0;
        const taxable = it.taxable_amount !== undefined && !isNaN(Number(it.taxable_amount))
          ? Number(it.taxable_amount)
          : (isTank && cap > 0 ? q * cap * r : q * r);

        let cleanName = it.product_name || `Precast ${it.product_category || 'Element'}`;
        if (cleanName.includes("(+")) {
          cleanName = cleanName.replace(/\(\+\d+\s+more\s+items\)/i, "").trim();
        }

        let cleanDesc = it.description;
        if (!cleanDesc || cleanDesc.includes("(+")) {
          const dimStr = it.dimensions ? `\nDimensions: ${it.dimensions}` : '';
          const capStr = isTank && cap > 0 ? `\nCapacity: ${cap.toLocaleString("en-IN")} Litres` : '';
          cleanDesc = `${cleanName}${dimStr}${capStr}`;
        }

        return {
          id: it.id || `item-${idx + 1}`,
          product_name: cleanName,
          product_category: it.product_category || "Water Tank",
          category: mapSalesCategoryToLibraryCategory(it.product_category || "Water Tank"),
          selected_product_id: it.selected_product_id,
          is_custom_product: it.is_custom_product,
          dimensions: it.dimensions || "",
          unit: it.unit || (isTank ? "Litres" : "unit"),
          tank_capacity: isTank && cap > 0 ? `${cap / 1000} KL` : undefined,
          capacity_litres: isTank && cap > 0 ? cap : undefined,
          qty: q,
          rate_per_unit: r,
          taxable_amount: taxable,
          hsn_sac: it.hsn_sac || "68109100",
          description: cleanDesc,
        };
      });
    }
  } else {
    const isTank = !isProject && (row.product_category === "Water Tank" || (row.unit || "").toLowerCase().includes("litre"));
    const capLitres = isTank ? Number(row.capacity_litres || 10500) : undefined;
    const rateNum = Number(row.unit_rate || 15.82);
    const qtyNum = Number(row.qty || 1);
    const singleTaxable = capLitres ? qtyNum * capLitres * rateNum : qtyNum * rateNum;
    let fallbackName = isProject ? (row.project_title || row.product_name || "Precast Project Scope") : (row.product_name || `${row.product_category || "Precast"} Element`);
    if (fallbackName.includes("(+")) {
      fallbackName = fallbackName.replace(/\(\+\d+\s+more\s+items\)/i, "").trim();
    }
    items = [
      {
        product_name: fallbackName,
        category: isProject ? "Custom" : mapSalesCategoryToLibraryCategory(row.product_category || "Water Tank"),
        tank_capacity: isTank ? `${(capLitres || 10500) / 1000} KL` : undefined,
        capacity_litres: capLitres,
        description: isProject
          ? `${fallbackName}\nScope: ${row.dimensions || "Bespoke Structural Elements"}`
          : `${fallbackName}\nDimensions: ${row.dimensions || "Standard Specifications"}`,
        hsn_sac: row.hsn_sac || "68109100",
        qty: qtyNum,
        unit: row.unit || (isTank ? "Litres" : (isProject ? "Lump Sum" : "unit")),
        dimensions: row.dimensions,
        rate_per_unit: rateNum,
        taxable_amount: singleTaxable,
      },
    ];
  }

  const scopeList = (row.scope_of_work && Array.isArray(row.scope_of_work) && row.scope_of_work.length > 0)
    ? row.scope_of_work
    : getScopeOfWorkForQuotationType(scope);

  return {
    ...row,
    customer_name: row.customer_name || "",
    address_line1: row.address_line1 || row.location || "",
    address_line2: row.address_line2 || "",
    city: row.city || row.location || "Chennai",
    pincode: row.pincode || "600001",
    state: row.state || "Tamil Nadu",
    contact_salutation: row.contact_salutation || "Mr.",
    contact_person: row.contact_person || "",
    phone: row.phone || "",
    email: row.email || "",
    quote_no: row.quote_no || "QUO/26-27/001/1",
    quote_date: row.quote_date || new Date().toISOString().slice(0, 10),
    gst_no: row.gst_no || "33AATFV6546M1ZB",
    quotation_type: scope,
    rates_all_inclusive: allIn,
    rate_inclusion_note: allIn
      ? row.rate_inclusion_note ||
        allInclusiveRateNote(Number(rowRa?.supplyToSiteRatePerLtr) > 0, Number(rowRa?.erectionRatePerLtr) > 0)
      : "",
    items_requested: items,
    transport_charges: transport,
    transport_cost: transport,
    erection_charges: erection,
    erection_cost: erection,
    terms_validity: row.terms_validity || row.valid_until || "21 Working Days",
    terms_delivery: row.terms_delivery || getDeliveryTermsForQuotationType(scope),
    special_notes: row.special_notes || (typeof row.notes === "string" && !row.notes.trim().startsWith("{") ? row.notes : "") || "",
    payment_terms_advance: row.payment_terms_advance || "a.  75% advance along with work order.",
    payment_terms_balance: row.payment_terms_balance || "b.  Balance 25% amount to be released on the readiness of goods.",
    material_concrete_grade: row.material_concrete_grade || "Concrete – M40 to M60 Grade (High durability watertight mix)",
    material_steel_grade: row.material_steel_grade || "Steel – Fe500 / Fe550 Grade thermo-mechanically treated rebar",
    scope_of_work: scopeList,
    signatory_name: row.signatory_name || row.meta?.signatory_name || "M Somasekar",
    signatory_phone: row.signatory_phone || row.meta?.signatory_phone || "94443 94325",
    signatory_company: row.signatory_company || row.meta?.signatory_company || "VME PRECAST PRODUCTS",
  };
}

function buildQuoteItemsFromSurvey(survey: EnquiryTopographySurvey): {
  items: QuoteItem[];
  weightTonnes: string;
  notesSummary: string;
  projectTitle: string;
} {
  const workout =
    survey.material_workout ||
    computeCompoundWallWorkout(survey.sides || [], survey.generated_bays || []);

  const stdSlabM = survey.standard_slab_m || 7.0;
  const stdSlabMm = Math.round(stdSlabM * 1000);

  const items: QuoteItem[] = [
    {
      id: "item-1",
      product_category: "Compound Wall",
      selected_product_id: "CUSTOM",
      is_custom_product: true,
      product_name: "Precast Prestressed Wall Panels (HCS - 120mm)",
      dimensions: `${stdSlabMm} × 1200 × 120 mm`,
      unit: "Panels",
      capacity_litres: "",
      qty: String(workout.panels_count || Math.max(2, survey.total_bays * 2)),
      unit_rate: "9500",
      hsn_sac: "68109100",
    },
    {
      id: "item-2",
      product_category: "Compound Wall",
      selected_product_id: "CUSTOM",
      is_custom_product: true,
      product_name: "Precast H-Columns & Corner Posts (250×350mm)",
      dimensions: "250 × 350 × 3400 mm (M45 Grade)",
      unit: "Posts",
      capacity_litres: "",
      qty: String(workout.posts_count || (survey.total_bays + 1)),
      unit_rate: "8500",
      hsn_sac: "68109100",
    },
    {
      id: "item-3",
      product_category: "Compound Wall",
      selected_product_id: "CUSTOM",
      is_custom_product: true,
      product_name: "Precast Pocket Footings (PF-2500 Socket Base)",
      dimensions: "2500 × 1250 × 200 mm (M35 Grade)",
      unit: "Units",
      capacity_litres: "",
      qty: String(workout.footings_count || (survey.total_bays + 1)),
      unit_rate: "7200",
      hsn_sac: "68109100",
    },
    {
      id: "item-4",
      product_category: "Compound Wall",
      selected_product_id: "CUSTOM",
      is_custom_product: true,
      product_name: "Precast Coping Cap Beams (300×150mm)",
      dimensions: "300 × 150 mm Continuous Cap (M30)",
      unit: "Meters",
      capacity_litres: "",
      qty: String(Math.round(survey.total_length_m || 1)),
      unit_rate: "1250",
      hsn_sac: "68109100",
    },
  ];

  if (workout.retaining_count && workout.retaining_count > 0) {
    items.push({
      id: `item-${items.length + 1}`,
      product_category: "Compound Wall",
      selected_product_id: "CUSTOM",
      is_custom_product: true,
      product_name: "Precast Retaining Wall Panels (HCRW - 150mm)",
      dimensions: `${stdSlabMm} × 1200 × 150 mm (M40)`,
      unit: "Panels",
      capacity_litres: "",
      qty: String(workout.retaining_count),
      unit_rate: "12500",
      hsn_sac: "68109100",
    });
  }

  const notesSummary = `Topography Survey Workout Applied:\n• Total Perimeter Run: ${survey.total_length_m}m (${survey.total_bays} Bays)\n• Design Mix Concrete: ${workout.concrete_m3} m³ (M45 Posts: ${workout.grade_breakdown?.m45_posts_m3 || 0}m³, M40 Panels: ${workout.grade_breakdown?.m40_panels_m3 || 0}m³, M35 Footings: ${workout.grade_breakdown?.m35_footings_m3 || 0}m³, M30 Coping: ${workout.grade_breakdown?.m30_coping_m3 || 0}m³)\n• Reinforcement Steel: ${workout.steel_kg.toLocaleString("en-IN")} kg\n• Total Precast Tonnage: ${workout.weight_tonnes} tonnes\n• Est. Material & Fabrication: ₹${workout.estimated_cost_inr.toLocaleString("en-IN")}`;

  const projectTitle = survey.project_name
    ? `${survey.project_name} (Compound Wall ${survey.total_length_m}m)`
    : `Precast Compound Wall (${survey.total_length_m}m Perimeter Run)`;

  return {
    items,
    weightTonnes: String(workout.weight_tonnes || ""),
    notesSummary,
    projectTitle,
  };
}

function QuotesPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const searchParams = Route.useSearch();
  const [open, setOpen] = useState(false);
  const [revisionHistoryBaseNo, setRevisionHistoryBaseNo] = useState<string | null>(null);
  const [erectionLines, setErectionLines] = useState<Array<{ id: string; item: string; qty: string; unit: string; rate: string }>>([
    { id: "crane", item: "Crane Hire (Mobile Crane / Hydra)", qty: "1", unit: "shift", rate: "20000" },
    { id: "workers", item: "Manpower & Riggers", qty: "1", unit: "workers", rate: "12000" },
    { id: "incidental", item: "Other Incidental Charges (Bedding, Sealant, Testing)", qty: "1", unit: "lot", rate: "8000" },
  ]);

  const syncErectionLinesToForm = (lines: typeof erectionLines) => {
    setErectionLines(lines);
    const amt = (l: { qty: string; rate: string }) =>
      Math.round((parseFloat(l.qty) || 0) * (parseFloat(l.rate) || 0));
    const craneCost = lines[0] ? amt(lines[0]) : 0;
    const manpowerCost = lines[1] ? amt(lines[1]) : 0;
    const otherCost = lines.slice(2).reduce((s, l) => s + amt(l), 0);
    setForm((prev) => ({
      ...prev,
      erection_crane_cost: String(craneCost),
      erection_manpower_cost: String(manpowerCost),
      erection_other_cost: String(otherCost),
    }));
  };
  const [form, setForm] = useState({ ...emptyForm });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [scopeFilter, setScopeFilter] = useState("all");
  const [libraryProducts, setLibraryProducts] = useState<StandardProduct[]>([]);
  const [linkedSurvey, setLinkedSurvey] = useState<EnquiryTopographySurvey | null>(null);

  // Rate Analysis Modal state
  const [rateAnalysisModalOpen, setRateAnalysisModalOpen] = useState(false);
  const [rateAnalysisProduct, setRateAnalysisProduct] = useState<any>(null);

  // PDF Preview & Edit Modal state
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [previewQuoteData, setPreviewQuoteData] = useState<any>(null);

  // Load product library
  useEffect(() => {
    fetchProductLibrary().then((prods) => {
      if (prods && prods.length > 0) setLibraryProducts(prods);
    });
  }, []);

  const { data = [], isLoading } = useQuery({
    queryKey: ["sales_quotes"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("sales_quotes")
        .select("*")
        .order("quote_date", { ascending: false });
      if (error) throw error;
      return (data as any[]).map((r) => {
        let meta: any = {};
        let rawNotes = r.notes || "";
        if (typeof rawNotes === "string" && rawNotes.trim().startsWith("{")) {
          try {
            meta = JSON.parse(rawNotes);
          } catch (e) {
            // keep raw notes
          }
        }
        const userNotes = meta.user_notes !== undefined ? meta.user_notes : rawNotes;
        const scope = (meta.quotation_type as QuotationScopeType) || "EX_FACTORY";
        const isExFactory = scope === "EX_FACTORY";
        const isTurnkey = scope === "INCLUDING_ERECTION";

        const metaRa = meta.rate_analysis_data || meta.items?.[0]?.rate_analysis_data;
        const allIn = isRatesAllInclusive(metaRa);
        const transportCost = isExFactory || allIn ? 0 : Number(meta.transport_cost || 0);
        const erectionCrane = isTurnkey ? Number(meta.erection_crane_cost || 0) : 0;
        const erectionManpower = isTurnkey ? Number(meta.erection_manpower_cost || 0) : 0;
        const erectionOther = isTurnkey ? Number(meta.erection_other_cost || 0) : 0;
        const erectionCost = isTurnkey && !allIn ? Number(meta.erection_cost || (erectionCrane + erectionManpower + erectionOther)) : 0;

        return {
          ...r,
          rates_all_inclusive: allIn,
          transport_desc:
            meta.transport_desc ||
            supplyBasisLabel(metaRa?.supplyWorkout, Number(metaRa?.totalWeightTonnes) || 0),
          rate_inclusion_note: allIn
            ? allInclusiveRateNote(Number(metaRa?.supplyToSiteRatePerLtr) > 0, Number(metaRa?.erectionRatePerLtr) > 0)
            : "",
          notes: userNotes,
          raw_notes: rawNotes,
          requirement_type: (meta.requirement_type || (meta.product_category ? "Products" : "Project")) as "Products" | "Project",
          items: (meta.items && Array.isArray(meta.items)) ? meta.items : (meta.items_requested || []),
          items_requested: (meta.items_requested && Array.isArray(meta.items_requested)) ? meta.items_requested : (meta.items || []),
          is_custom_product: meta.is_custom_product ?? false,
          selected_product_id: meta.selected_product_id || (meta.is_custom_product ? "CUSTOM" : ""),
          product_name: meta.product_name || (meta.product_category ? `Precast ${meta.product_category}` : "Precast Element"),
          product_category: (meta.product_category as SalesProductCategory) || "Water Tank",
          dimensions: meta.dimensions || "",
          unit: meta.unit || "Litres",
          capacity_litres: meta.capacity_litres !== undefined ? meta.capacity_litres : 10500,
          qty: meta.qty !== undefined ? meta.qty : 1,
          unit_rate: meta.unit_rate !== undefined ? meta.unit_rate : 15.82,
          quotation_type: scope,
          transport_km_range: isExFactory ? 0 : (meta.transport_km_range ?? 50),
          transport_vehicle_count: isExFactory ? 0 : (meta.transport_vehicle_count ?? 1),
          transport_rate_mode: meta.transport_rate_mode || "PER_KM",
          transport_rate_per_km: meta.transport_rate_per_km ?? 95,
          transport_flat_per_vehicle: meta.transport_flat_per_vehicle ?? 15000,
          transport_cost: transportCost,
          erection_crane_cost: erectionCrane,
          erection_manpower_cost: erectionManpower,
          erection_other_cost: erectionOther,
          erection_cost: erectionCost,
          ex_factory_amount: meta.ex_factory_amount !== undefined ? meta.ex_factory_amount : r.quote_amount,
          tax_amount: meta.tax_amount !== undefined ? meta.tax_amount : Math.max(0, Number(r.total_amount || 0) - Number(r.quote_amount || 0)),
          terms_validity: meta.terms_validity || r.valid_until || "21 Working Days",
          terms_delivery: meta.terms_delivery || getDeliveryTermsForQuotationType(scope),
          special_notes: meta.special_notes || "",
          payment_terms_advance: meta.payment_terms_advance || "a.  75% advance along with work order.",
          payment_terms_balance: meta.payment_terms_balance || "b.  Balance 25% amount to be released on the readiness of goods.",
          material_concrete_grade: meta.material_concrete_grade || "Concrete – M40 to M60 Grade (High durability watertight mix)",
          material_steel_grade: meta.material_steel_grade || "Steel – Fe500 / Fe550 Grade thermo-mechanically treated rebar",
          scope_of_work: meta.scope_of_work || getScopeOfWorkForQuotationType(scope),
          contact_person: meta.contact_person || "",
          contact_salutation: meta.contact_salutation || "Mr.",
          phone: meta.phone || "",
          email: meta.email || "",
          location: meta.location || "",
          address_line1: meta.address_line1 || r.location || "",
          address_line2: meta.address_line2 || "",
          city: meta.city || r.location || "Chennai",
          pincode: meta.pincode || "600001",
          state: meta.state || "Tamil Nadu",
          gst_no: meta.gst_no || r.gst_no || "33AATFV6546M1ZB",
          project_title: meta.project_title || "",
          signatory_name: meta.signatory_name || "M Somasekar",
          signatory_phone: meta.signatory_phone || "94443 94325",
          signatory_company: meta.signatory_company || "VME PRECAST PRODUCTS",
        };
      });
    },
  });

  const { data: enquiries = [] } = useQuery({
    queryKey: ["sales_enquiries", "picker"],
    queryFn: async () => {
      // Merge with synchronous enquiries from CRM and topography surveys
      const cached = getCachedEnquiriesSync();
      const map = new Map<string, any>();
      cached.forEach(c => map.set(c.id, { ...c }));

      try {
        const { data, error } = await (supabase as any)
          .from("sales_enquiries")
          .select("*")
          .order("enquiry_date", { ascending: false });

        if (!error && Array.isArray(data)) {
          data.forEach((d: any) => {
            const existing = map.get(d.id) || (d.enquiry_no && map.get(d.enquiry_no));
            map.set(d.id, {
              ...existing,
              ...d,
              contact_person: d.contact_person || existing?.contact_person || "",
              phone: d.phone || d.mobile || existing?.phone || existing?.mobile || "",
              mobile: d.mobile || d.phone || existing?.mobile || existing?.phone || "",
              email: d.email || existing?.email || "",
              location: d.location || d.city || existing?.location || existing?.city || "",
            });
          });
        }
      } catch (err) {
        console.warn("Sales enquiries picker fetch error:", err);
      }

      // Deduplicate by enquiry_no and id
      const uniqueList: any[] = [];
      const seen = new Set<string>();
      for (const val of map.values()) {
        const key = val.id || val.enquiry_no;
        if (!seen.has(key)) {
          seen.add(key);
          uniqueList.push(val);
        }
      }
      return uniqueList;
    },
  });

  // Listen to live CRM enquiry updates
  useEffect(() => {
    const handleSync = () => {
      qc.invalidateQueries({ queryKey: ["sales_enquiries", "picker"] });
    };
    window.addEventListener("storage", handleSync);
    window.addEventListener(ENQUIRIES_UPDATED_EVENT, handleSync);
    return () => {
      window.removeEventListener("storage", handleSync);
      window.removeEventListener(ENQUIRIES_UPDATED_EVENT, handleSync);
    };
  }, [qc]);

  const openedEnquiryRef = useRef<string | null>(null);

  // Automatically open new quote dialog if enquiry_id query param is supplied
  useEffect(() => {
    const activeEnqId = searchParams?.enquiry_id;
    if (!activeEnqId || openedEnquiryRef.current === activeEnqId) return;
    openedEnquiryRef.current = activeEnqId;

    (async () => {
      // Always fetch the freshest enquiry row directly from Supabase so newly saved
      // Rate Analysis data (e.g. 25 KL from Configurator) is never lost to stale cache.
      let matchedEnq: any = null;
      try {
        const { data: freshById } = await (supabase as any)
          .from("sales_enquiries")
          .select("*")
          .eq("id", activeEnqId)
          .maybeSingle();
        if (freshById) {
          matchedEnq = freshById;
        } else {
          const { data: freshByNo } = await (supabase as any)
            .from("sales_enquiries")
            .select("*")
            .eq("enquiry_no", activeEnqId)
            .maybeSingle();
          if (freshByNo) matchedEnq = freshByNo;
        }
      } catch {}

      if (!matchedEnq) {
        matchedEnq = enquiries.find((e: any) => e.id === activeEnqId || e.enquiry_no === activeEnqId);
      }
      if (!matchedEnq) {
        const cachedList = getCachedEnquiriesSync();
        matchedEnq = cachedList.find((e: any) => e.id === activeEnqId || e.enquiry_no === activeEnqId);
      }

      let cachedBoq: any = null;
      if (matchedEnq?.requirement_details) {
        try {
          const parsed = JSON.parse(matchedEnq.requirement_details);
          if (parsed?.rate_analysis_data) cachedBoq = parsed.rate_analysis_data;
          else if (parsed?.items?.[0]?.rate_analysis_data) cachedBoq = parsed.items[0].rate_analysis_data;
        } catch {}
      }

      const isTank =
        matchedEnq?.product_type === "Water Tank" ||
        matchedEnq?.product_category === "Water Tank" ||
        (typeof matchedEnq?.product_type === "string" && matchedEnq.product_type.toLowerCase().includes("tank")) ||
        cachedBoq?.product_category === "Water Tank" ||
        cachedBoq?.product_type === "Water Tank" ||
        (cachedBoq?.capacityOfTank && Number(cachedBoq.capacityOfTank) > 0);

      if (matchedEnq || cachedBoq) {
        openNewForEnquiry({
          id: matchedEnq?.id || activeEnqId,
          enquiry_no: matchedEnq?.enquiry_no || activeEnqId,
          customer_name: matchedEnq?.customer_name || cachedBoq?.customer_name || "Valued Client",
          contact_person: matchedEnq?.contact_person || cachedBoq?.contact_person || "",
          phone: matchedEnq?.phone || matchedEnq?.mobile || cachedBoq?.phone || cachedBoq?.mobile || "",
          mobile: matchedEnq?.mobile || matchedEnq?.phone || cachedBoq?.mobile || cachedBoq?.phone || "",
          email: matchedEnq?.email || cachedBoq?.email || "",
          location: matchedEnq?.location || matchedEnq?.city || cachedBoq?.location || "",
          address_line1: matchedEnq?.address_line1 || cachedBoq?.address_line1 || "",
          address_line2: matchedEnq?.address_line2 || cachedBoq?.address_line2 || "",
          city: matchedEnq?.city || cachedBoq?.city || "",
          state: matchedEnq?.state || cachedBoq?.state || "",
          gst_no: matchedEnq?.gst_no || cachedBoq?.gst_no || "",
          project_name: matchedEnq?.project_name || (isTank ? `Precast Water Tank` : "Precast Project"),
          product_type: isTank ? "Water Tank" : (matchedEnq?.product_type || "Compound Wall"),
          ...(cachedBoq ? { requirement_details: JSON.stringify({ rate_analysis_data: cachedBoq }) } : {}),
        });
      } else {
        // Only if it's NOT a tank and has no cached BOQ, check topography survey
        try {
          const survey = await getEnquiryTopographySurvey(activeEnqId);
          if (survey) {
            openNewForEnquiry({
              id: survey.enquiry_id,
              enquiry_no: survey.enquiry_no || activeEnqId,
              customer_name: survey.customer_name || "Valued Client",
              project_name: survey.project_name || "Compound Wall Project",
              product_type: survey.product_type || "Compound Wall",
            });
          }
        } catch {}
      }
    })();
  }, [searchParams?.enquiry_id, enquiries]);

  // Derived calculation engine for current Quotation Form
  const calc = useMemo(() => {
    const isProject = form.requirement_type === "Project";
    let exFactoryBase = 0;

    if (isProject) {
      const qty = Math.max(1, parseFloat(form.qty) || 1);
      const rate = parseFloat(form.unit_rate) || 0;
      exFactoryBase = qty * rate;
    } else {
      form.items.forEach((it) => {
        const isTank = it.product_category === "Water Tank" || (it.unit || "").toLowerCase().includes("litre");
        const rawCap = parseFloat(String(it.capacity_litres));
        const cap = isTank ? (isNaN(rawCap) ? 0 : rawCap) : 1;
        const qty = Math.max(1, parseFloat(String(it.qty)) || 1);
        const rate = parseFloat(String(it.unit_rate)) || 0;
        const itemTotal = isTank && cap > 0 ? qty * cap * rate : qty * rate;
        exFactoryBase += itemTotal;
      });
    }

    let raData: any = (form as any).rate_analysis_data || form.items?.[0]?.rate_analysis_data;
    // Configurator preference: supply + erection already built into the item rate per litre → no separate charges.
    const ratesAllInclusive = isRatesAllInclusive(raData);
    const supplyFromRa = Number(raData?.supplyToSiteRatePerLtr || 0);
    const erectionFromRa = Number(raData?.erectionRatePerLtr || 0);
    const supplyIncludedInRa = supplyFromRa > 0;
    const erectionIncludedInRa = erectionFromRa > 0;
    const raCapLitres =
      form.requirement_type === "Project"
        ? Math.max(1, parseFloat(form.qty) || 1)
        : form.items.reduce((sum, it) => {
            const isTank = it.product_category === "Water Tank" || (it.unit || "").toLowerCase().includes("litre");
            const cap = isTank ? Math.max(1, parseFloat(String(it.capacity_litres)) || 1) : 1;
            const q = Math.max(1, parseFloat(String(it.qty)) || 1);
            return sum + cap * q;
          }, 0) || Number(raData?.capacityOfTank || 1);
    // Same capacity as worked out in the Configurator: use its exact freight / erection totals (the ₹/L rate is
    // rounded to 2 decimals); otherwise scale the ₹/L rate to this quotation's litres.
    const raSameCapacity = Math.abs(raCapLitres - Number(raData?.capacityOfTank || 0)) < 1;
    const raSupplyCost = supplyIncludedInRa
      ? raSameCapacity && Number(raData?.supplyToSiteTotal) > 0 ? Math.round(Number(raData.supplyToSiteTotal)) : Math.round(supplyFromRa * raCapLitres)
      : 0;
    const raErectionCost = erectionIncludedInRa
      ? raSameCapacity && Number(raData?.erectionTotal) > 0 ? Math.round(Number(raData.erectionTotal)) : Math.round(erectionFromRa * raCapLitres)
      : 0;

    // 2. Transport Calculation (strictly 0 if EX_FACTORY, if exFactoryBase is 0; uses Rate Analysis value if entered there)
    let transportCost = 0;
    const isSupplyToSite = form.quotation_type === "SUPPLY_TO_SITE";
    const isTurnkey = form.quotation_type === "INCLUDING_ERECTION";

    if ((isSupplyToSite || isTurnkey) && exFactoryBase > 0 && !ratesAllInclusive) {
      if (supplyIncludedInRa) {
        transportCost = raSupplyCost;
      } else {
        const km = Math.max(0, parseFloat(form.transport_km_range) || 0);
        const vehicles = Math.max(1, parseFloat(form.transport_vehicle_count) || 1);
        if (form.transport_rate_mode === "PER_KM") {
          const ratePerKm = Math.max(0, parseFloat(form.transport_rate_per_km) || 0);
          transportCost = Math.round(km * ratePerKm * vehicles);
        } else {
          const flatRate = Math.max(0, parseFloat(form.transport_flat_per_vehicle) || 0);
          transportCost = Math.round(flatRate * vehicles);
        }
      }
    }

    // 3. Erection Calculation (strictly 0 if NOT INCLUDING_ERECTION; uses Rate Analysis value if entered there)
    let erectionCost = 0;
    let crane = 0;
    let manpower = 0;
    let other = 0;

    if (isTurnkey && exFactoryBase > 0 && !ratesAllInclusive) {
      if (erectionIncludedInRa) {
        erectionCost = raErectionCost;
      } else {
        crane = Math.max(0, parseFloat(form.erection_crane_cost) || 0);
        manpower = Math.max(0, parseFloat(form.erection_manpower_cost) || 0);
        other = Math.max(0, parseFloat(form.erection_other_cost) || 0);
        erectionCost = Math.round(crane + manpower + other);
      }
    }

    // 4. Taxable Total & GST
    const taxableTotal = Math.round(exFactoryBase + transportCost + erectionCost);
    const taxPct = parseFloat(form.tax_percent) || 18;
    const gstAmount = Math.round((taxableTotal * taxPct) / 100);
    const grandTotal = taxableTotal + gstAmount;

    const weightPerUnit = Number(raData?.totalWeightTonnes) || parseFloat(String(form.product_weight_tonnes)) || (
      form.items && form.items.length > 0
        ? (parseFloat(String(form.items[0]?.capacity_litres)) ? Number((parseFloat(String(form.items[0]?.capacity_litres)) * 0.00085).toFixed(2)) : 0)
        : 0
    );
    const qtyVal = Math.max(1, parseFloat(String(form.qty)) || 1);
    const totalTonnage = Number((weightPerUnit * qtyVal).toFixed(2));
    const craneSpecs = getRecommendedCraneSpecs(weightPerUnit > 0 ? weightPerUnit : 12.0);

    return {
      unitWeightTonnes: Number(weightPerUnit.toFixed(2)),
      raSupplyCost,
      raErectionCost,
      totalTonnage,
      recommendedTrailers: Math.max(1, Math.ceil(totalTonnage / 25)),
      craneSpecs,
      exFactoryBase: Math.round(exFactoryBase),
      ratesAllInclusive,
      transportCost,
      erectionCost,
      craneCost: crane,
      manpowerCost: manpower,
      otherCost: other,
      taxableTotal,
      gstAmount,
      grandTotal,
      grandTotalWords: grandTotal > 0 ? numberToIndianWords(grandTotal) : "Zero",
    };
  }, [
    form.items,
    form.qty,
    form.unit_rate,
    form.requirement_type,
    form.quotation_type,
    form.transport_km_range,
    form.transport_vehicle_count,
    form.transport_rate_mode,
    form.transport_rate_per_km,
    form.transport_flat_per_vehicle,
    form.erection_crane_cost,
    form.erection_manpower_cost,
    form.erection_other_cost,
    form.tax_percent,
  ]);

  // Filtered list
  const rows = useMemo(
    () =>
      data.filter((r) => {
        const okS = statusFilter === "all" || r.status === statusFilter;
        const okScope = scopeFilter === "all" || r.quotation_type === scopeFilter;
        const q = search.trim().toLowerCase();
        const okQ =
          !q ||
          [r.quote_no, r.customer_name, r.contact_person, r.phone, r.email, r.location, r.product_name, r.product_category, r.project_title, r.converted_ref_no]
            .filter(Boolean)
            .some((v: string) => v.toLowerCase().includes(q));
        return okS && okScope && okQ;
      }),
    [data, search, statusFilter, scopeFilter],
  );

  const totals = useMemo(() => {
    const value = data.reduce((s, r) => s + Number(r.total_amount || 0), 0);
    return {
      count: data.length,
      sent: data.filter((r) => r.sent_on).length,
      converted: data.filter((r) => r.conversion_type && r.conversion_type !== "Not Converted").length,
      value,
    };
  }, [data]);

  // List of matching library products for currently selected category
  const filteredLibraryProducts = useMemo(() => {
    const libCat = mapSalesCategoryToLibraryCategory(form.product_category);
    return libraryProducts.filter((p) => p.category === libCat);
  }, [form.product_category, libraryProducts]);

function getNextQuoteNumber(existingQuotes: any[]): string {
  let maxIdx = 0;
  existingQuotes.forEach((q) => {
    const rawNo = q.quote_no || "";
    const m1 = rawNo.match(/QUO\/26-27\/(\d+)/i);
    const m2 = rawNo.match(/QUO-(\d+)/i);
    const numStr = m1?.[1] || m2?.[1];
    if (numStr) {
      const n = parseInt(numStr, 10);
      if (!isNaN(n) && n > maxIdx) maxIdx = n;
    }
  });
  const nextNum = Math.max(existingQuotes.length + 1, maxIdx + 1);
  return `QUO/26-27/${String(nextNum).padStart(3, "0")}`;
}

function getBaseQuoteNo(qNo: string): string {
  const trimmed = (qNo || "").trim();
  const slashRev = trimmed.match(/^(QUO\/[^/]+\/\d+)\/\d+$/i);
  if (slashRev) return slashRev[1];
  return trimmed.replace(/-R\d+$/i, "").trim();
}

function getQuoteRevNo(qNo: string): number {
  const trimmed = (qNo || "").trim();
  const slashRev = trimmed.match(/^QUO\/[^/]+\/\d+\/(\d+)$/i);
  if (slashRev) return parseInt(slashRev[1], 10);
  const rRev = trimmed.match(/-R(\d+)$/i);
  if (rRev) return parseInt(rRev[1], 10);
  return 0;
}

function getNextRevisionForQuote(currentQuoteNo: string, existingQuotes: any[] = []): string {
  if (!currentQuoteNo) return "QUO/26-27/001/1";
  const base = getBaseQuoteNo(currentQuoteNo);
  let maxRev = 0;
  for (const q of existingQuotes) {
    const qNo = (q?.quote_no || "").trim();
    if (getBaseQuoteNo(qNo) === base) {
      const r = getQuoteRevNo(qNo);
      if (r > maxRev) maxRev = r;
    }
  }
  return `${base}/${maxRev + 1}`;
}

  function openNew() {
    const nextNo = getNextQuoteNumber(data);
    setForm({
      ...emptyForm,
      quote_no: nextNo,
      quote_date: new Date().toISOString().slice(0, 10),
      scope_of_work: getScopeOfWorkForQuotationType("EX_FACTORY"),
    });
    setOpen(true);
  }

  async function openNewForEnquiry(enq: any) {
    const existingForEnq = data.find((q: any) => q.enquiry_id && q.enquiry_id === enq.id);
    const nextNo = existingForEnq
      ? getNextRevisionForQuote(existingForEnq.quote_no, data)
      : getNextQuoteNumber(data);

    // 1. Check if Rate Analysis / BOQ Workout is in enquiry requirement_details
    let cachedBoq: any = null;
    if (enq?.requirement_details) {
      try {
        const parsed = JSON.parse(enq.requirement_details);
        if (parsed?.rate_analysis_data) cachedBoq = parsed.rate_analysis_data;
        else if (parsed?.items?.[0]?.rate_analysis_data) cachedBoq = parsed.items[0].rate_analysis_data;
      } catch {}
    }

    // 2. Water Tank Rate Analysis Workout cached from Configurator (Bypass topography surveys!)
    const isTankEnquiry =
      enq.product_type === "Water Tank" ||
      enq.product_category === "Water Tank" ||
      (typeof enq.product_type === "string" && enq.product_type.toLowerCase().includes("tank")) ||
      cachedBoq?.product_category === "Water Tank" ||
      cachedBoq?.product_type === "Water Tank" ||
      (cachedBoq?.capacityOfTank && Number(cachedBoq.capacityOfTank) > 0);

    if (isTankEnquiry && cachedBoq) {
      setLinkedSurvey(null);
      const capLitres = Number(cachedBoq.capacityOfTank) || 10500;
      const capKL = cachedBoq.capacityKL || (capLitres / 1000).toFixed(1);
      const dims = cachedBoq.dimensions || "3500 × 2500 × 3000 mm";
      const basicRate = Number(cachedBoq.quoteBasicRate) || 15;
      const totalQuotedVal = Number(cachedBoq.finalQuotedValue) || Math.round(basicRate * capLitres);
      const weightT = Number(cachedBoq.totalWeightTonnes || (capLitres * 0.00085));
      const grade = cachedBoq.concreteGrade || "M35";

      const tankItem: QuoteItem = {
        id: "item-1",
        product_category: "Water Tank",
        selected_product_id: "CUSTOM",
        is_custom_product: true,
        product_name: `Precast Water Tank (${capKL} KL)`,
        dimensions: dims,
        unit: "Litres",
        capacity_litres: String(capLitres),
        qty: "1",
        unit_rate: String(basicRate),
        hsn_sac: "68109100",
        concrete_volume: Number(cachedBoq.concreteVolume) || undefined,
        steel_weight_kg: Number(cachedBoq.steelWeightKg) || undefined,
        concrete_grade: cachedBoq.concreteGrade || grade,
        total_production_cost: Number(cachedBoq.totalProductionCost) || undefined,
        production_rate_per_ltr: Number(cachedBoq.productionRatePerLtr) || undefined,
        margin_rate_per_ltr: Number(cachedBoq.marginRatePerLtr) || undefined,
        rate_analysis_rows: cachedBoq.rows || undefined,
        table_rate_breakdown: cachedBoq.table_rate_breakdown || undefined,
        rate_analysis_data: cachedBoq,
      };

      const raQuotationType =
        Number(cachedBoq?.erectionRatePerLtr || 0) > 0
          ? "INCLUDING_ERECTION"
          : Number(cachedBoq?.supplyToSiteRatePerLtr || 0) > 0
            ? "SUPPLY_TO_SITE"
            : "EX_FACTORY";

      setForm({
        ...emptyForm,
        quote_no: nextNo,
        quotation_type: raQuotationType,
        scope_of_work: getScopeOfWorkForQuotationType(raQuotationType),
        enquiry_id: enq.id,
        requirement_type: "Products",
        customer_name: enq.customer_name || cachedBoq?.customer_name || "Valued Client",
        contact_person: enq.contact_person || cachedBoq?.contact_person || "",
        phone: enq.phone || enq.mobile || cachedBoq?.phone || cachedBoq?.mobile || "",
        email: enq.email || cachedBoq?.email || "",
        location: enq.location || enq.city || cachedBoq?.location || "",
        address_line1: enq.address_line1 || cachedBoq?.address_line1 || "",
        address_line2: enq.address_line2 || cachedBoq?.address_line2 || "",
        city: enq.city || cachedBoq?.city || "",
        state: enq.state || cachedBoq?.state || "",
        gst_no: enq.gst_no || cachedBoq?.gst_no || "",
        project_title: enq.project_name || `Precast Water Tank (${capKL} KL) - ${dims}`,
        product_category: "Water Tank",
        selected_product_id: "CUSTOM",
        is_custom_product: true,
        product_name: `Precast Water Tank (${capKL} KL)`,
        dimensions: dims,
        unit: "Litres",
        capacity_litres: String(capLitres),
        qty: "1",
        unit_rate: String(basicRate),
        product_weight_tonnes: String(weightT.toFixed(1)),
        material_concrete_grade: `Concrete – ${grade} Grade (IS 3370 liquid-retaining high durability mix)`,
        items: [tankItem],
        rate_analysis_data: cachedBoq,
        table_rate_breakdown: cachedBoq.table_rate_breakdown,
        notes: "",
      });
      setOpen(true);
      toast.success(`Loaded configured ${capKL} KL Precast Water Tank (${dims}) rate analysis!`);
      return;
    }

    // 3. For Linear products (Compound Wall / Drain), check if precast element items were cached from Configurator
    const precastElementItems: QuoteItem[] =
      (cachedBoq?.elementItems && Array.isArray(cachedBoq.elementItems) && cachedBoq.elementItems.length > 0)
        ? cachedBoq.elementItems
        : (Array.isArray(cachedBoq?.items) && cachedBoq.items.length > 0 && !cachedBoq.items[0]?.product_name?.toLowerCase().includes("concrete m"))
          ? cachedBoq.items
          : null;

    if (!isTankEnquiry && precastElementItems && precastElementItems.length > 0) {
      setLinkedSurvey(null);
      const transportCost = cachedBoq?.totalTransportCost || 0;
      const erectionCost = cachedBoq?.totalErectionCost || 0;
      const quoteType: QuotationScopeType = (transportCost > 0 && erectionCost > 0) ? "INCLUDING_ERECTION" : transportCost > 0 ? "SUPPLY_TO_SITE" : "EX_FACTORY";
      const first = precastElementItems[0];
      const prodCategory = (cachedBoq.product_category as SalesProductCategory) || (enq.product_type as SalesProductCategory) || "Compound Wall";

      const raQuotationType =
        Number(cachedBoq?.erectionRatePerLtr || 0) > 0
          ? "INCLUDING_ERECTION"
          : Number(cachedBoq?.supplyToSiteRatePerLtr || 0) > 0
            ? "SUPPLY_TO_SITE"
            : "EX_FACTORY";

      setForm({
        ...emptyForm,
        quote_no: nextNo,
        quotation_type: raQuotationType,
        scope_of_work: getScopeOfWorkForQuotationType(raQuotationType),
        enquiry_id: enq.id,
        requirement_type: "Products",
        customer_name: enq.customer_name || cachedBoq?.customer_name || "Valued Client",
        contact_person: enq.contact_person || cachedBoq?.contact_person || "",
        phone: enq.phone || enq.mobile || cachedBoq?.phone || cachedBoq?.mobile || "",
        email: enq.email || cachedBoq?.email || "",
        location: enq.location || enq.city || cachedBoq?.location || "",
        address_line1: enq.address_line1 || cachedBoq?.address_line1 || "",
        address_line2: enq.address_line2 || cachedBoq?.address_line2 || "",
        city: enq.city || cachedBoq?.city || "",
        state: enq.state || cachedBoq?.state || "",
        gst_no: enq.gst_no || cachedBoq?.gst_no || "",
        project_title: enq.project_name || `${prodCategory} Supply & Installation`,
        product_category: prodCategory,
        selected_product_id: first.selected_product_id,
        is_custom_product: true,
        product_name: first.product_name,
        dimensions: first.dimensions,
        unit: first.unit,
        capacity_litres: "",
        qty: String(first.qty),
        unit_rate: String(first.unit_rate),
        items: precastElementItems,
        transport_rate_mode: "FLAT_TRIP" as const,
        transport_flat_per_vehicle: String(transportCost),
        transport_vehicle_count: "1",
        erection_crane_cost: String(erectionCost),
        erection_manpower_cost: "0",
        erection_other_cost: "0",
        notes: `Configurator Precast Elements Applied: Basic Cost ₹${Number(cachedBoq.totalProductionCost || 0).toLocaleString("en-IN")}, Transport ₹${Number(transportCost).toLocaleString("en-IN")}, Erection ₹${Number(erectionCost).toLocaleString("en-IN")}, Total Quoted ₹${Number(cachedBoq.finalQuotedValue || 0).toLocaleString("en-IN")}`,
      });
      setOpen(true);
      toast.success(`Loaded configured ${prodCategory} precast elements (${precastElementItems.length} items)!`);
      return;
    }

    // 4. For Linear products (Compound Wall), check if Topography Survey Workout exists
    if (!isTankEnquiry) {
      try {
        const survey = await getEnquiryTopographySurvey(enq.id);
        if (survey && ((survey.generated_bays && survey.generated_bays.length > 0) || survey.material_workout || (survey.sides && survey.sides.length > 0))) {
          setLinkedSurvey(survey);
          const { items: surveyItems, weightTonnes, notesSummary, projectTitle } = buildQuoteItemsFromSurvey(survey);

          // If custom line items were added in Rate Analysis, append them to the quote items!
          if (cachedBoq?.customLineItems && Array.isArray(cachedBoq.customLineItems)) {
            cachedBoq.customLineItems.forEach((cl: any, idx: number) => {
              surveyItems.push({
                id: `item-custom-${idx + 1}`,
                product_category: "Compound Wall",
                selected_product_id: "CUSTOM",
                is_custom_product: true,
                product_name: cl.item,
                dimensions: `${cl.qty} ${cl.unit}`,
                unit: cl.unit,
                capacity_litres: "",
                qty: String(cl.qty),
                unit_rate: String(cl.rate || cl.activeRate || 0),
                hsn_sac: "68109100",
              });
            });
          }

          const transportCost = cachedBoq?.totalTransportCost || 0;
          const erectionCost = cachedBoq?.totalErectionCost || 0;
          const quoteType: QuotationScopeType = (transportCost > 0 && erectionCost > 0) ? "INCLUDING_ERECTION" : transportCost > 0 ? "SUPPLY_TO_SITE" : "EX_FACTORY";

          const first = surveyItems[0];
          setForm({
            ...emptyForm,
            quote_no: nextNo,
            enquiry_id: enq.id,
            requirement_type: "Products",
            customer_name: enq.customer_name || cachedBoq?.customer_name || survey.customer_name || "Valued Client",
            contact_person: enq.contact_person || cachedBoq?.contact_person || "",
            phone: enq.phone || enq.mobile || cachedBoq?.phone || cachedBoq?.mobile || "",
            email: enq.email || cachedBoq?.email || "",
            location: enq.location || enq.city || cachedBoq?.location || "",
            address_line1: enq.address_line1 || cachedBoq?.address_line1 || "",
            address_line2: enq.address_line2 || cachedBoq?.address_line2 || "",
            city: enq.city || cachedBoq?.city || "",
            state: enq.state || cachedBoq?.state || "",
            gst_no: enq.gst_no || cachedBoq?.gst_no || "",
            project_title: projectTitle,
            product_category: "Compound Wall",
            selected_product_id: first.selected_product_id,
            is_custom_product: first.is_custom_product,
            product_name: first.product_name,
            dimensions: first.dimensions,
            unit: first.unit,
            capacity_litres: "",
            qty: String(first.qty),
            product_weight_tonnes: weightTonnes,
            unit_rate: String(first.unit_rate),
            items: surveyItems,
            quotation_type: quoteType,
            transport_rate_mode: "FLAT_TRIP" as const,
            transport_flat_per_vehicle: String(transportCost),
            transport_vehicle_count: "1",
            erection_crane_cost: String(erectionCost),
            erection_manpower_cost: "0",
            erection_other_cost: "0",
            scope_of_work: getScopeOfWorkForQuotationType(quoteType),
            notes: notesSummary + (cachedBoq ? `\n• Live Rate Analysis Applied: Basic Cost ₹${Number(cachedBoq.totalProductionCost || 0).toLocaleString("en-IN")}, Transport ₹${Number(transportCost).toLocaleString("en-IN")}, Erection ₹${Number(erectionCost).toLocaleString("en-IN")}, Total Quoted ₹${Number(cachedBoq.finalQuotedValue || 0).toLocaleString("en-IN")}` : ""),
          });
          setOpen(true);
          toast.success(`Loaded exact Rate Analysis & Topography Survey workout for enquiry ${enq.enquiry_no || enq.id}!`);
          return;
        }
      } catch (err) {
        console.debug("No survey found for enquiry:", err);
      }
    }

    // 5. If non-tank and no survey, check if Rate Analysis was cached:
    if (cachedBoq?.lines && Array.isArray(cachedBoq.lines) && cachedBoq.lines.length > 0 && enq.product_type !== "Water Tank") {
      const isRawIngredients = cachedBoq.lines.some((l: any) =>
        typeof (l.item || l.product_name) === "string" && (
          (l.item || l.product_name).toLowerCase().includes("concrete") ||
          (l.item || l.product_name).toLowerCase().includes("steel") ||
          (l.item || l.product_name).toLowerCase().includes("consumable") ||
          (l.item || l.product_name).toLowerCase().includes("machinery") ||
          (l.item || l.product_name).toLowerCase().includes("amortisation")
        )
      );

      const prodCategory = (cachedBoq.product_category as SalesProductCategory) || (enq.product_type as SalesProductCategory) || "Compound Wall";
      let items: QuoteItem[] = [];

      if (isRawIngredients) {
        const targetVal = Number(cachedBoq.finalQuotedValue) || Number(cachedBoq.totalProductionCost) || 1500000;
        if (prodCategory === "Drain") {
          const uCount = 20;
          const tRate = Math.round((targetVal * 0.75) / uCount);
          const cRate = Math.round((targetVal * 0.25) / uCount);
          items = [
            {
              id: "item-1",
              product_category: "Drain",
              selected_product_id: "CUSTOM",
              is_custom_product: true,
              product_name: "Precast U-Drain Modular Trough Units",
              dimensions: "1500 × 800 × 700 mm (M35 Grade)",
              unit: "Units",
              capacity_litres: "",
              qty: String(uCount),
              unit_rate: String(tRate),
              hsn_sac: "68109100",
              description: "Precast U-Drain Modular Trough Units\nDimensions: 1500 × 800 × 700 mm (M35 Grade)\nReinforced precast U-shaped stormwater channel with tongue-and-groove joint",
            },
            {
              id: "item-2",
              product_category: "Drain",
              selected_product_id: "CUSTOM",
              is_custom_product: true,
              product_name: "Precast Heavy Duty Drain Cover Slabs",
              dimensions: "1500 × 800 × 100 mm (M40 Grade)",
              unit: "Units",
              capacity_litres: "",
              qty: String(uCount),
              unit_rate: String(cRate),
              hsn_sac: "68109100",
              description: "Precast Heavy Duty Drain Cover Slabs\nDimensions: 1500 × 800 × 100 mm (M40 Grade)\nTraffic load-rated reinforced precast slab cover with integrated lifting hooks",
            },
          ];
        } else {
          const pQty = 20;
          const cQty = 11;
          const fQty = 11;
          const pRate = Math.round((targetVal * 0.50) / pQty);
          const cRate = Math.round((targetVal * 0.28) / cQty);
          const fTax = Math.round(targetVal) - (pRate * pQty) - (cRate * cQty);
          const fRate = Math.round(fTax / fQty);
          items = [
            {
              id: "item-1",
              product_category: "Compound Wall",
              selected_product_id: "CUSTOM",
              is_custom_product: true,
              product_name: "Precast Prestressed Wall Panels (Solid Slab)",
              dimensions: "6820 × 1200 × 120 mm (M40 Grade)",
              unit: "Panels",
              capacity_litres: "",
              qty: String(pQty),
              unit_rate: String(pRate),
              hsn_sac: "68109100",
              description: "Precast Prestressed Wall Panels (Solid Slab)\nDimensions: 6820 × 1200 × 120 mm (M40 Grade)\nHigh durability prestressed precast concrete panel with lifting loops",
            },
            {
              id: "item-2",
              product_category: "Compound Wall",
              selected_product_id: "CUSTOM",
              is_custom_product: true,
              product_name: "Precast Columns & H-Posts",
              dimensions: "250 × 350 × 3400 mm (M45 Grade)",
              unit: "Posts",
              capacity_litres: "",
              qty: String(cQty),
              unit_rate: String(cRate),
              hsn_sac: "68109100",
              description: "Precast Columns & H-Posts\nDimensions: 250 × 350 × 3400 mm (M45 Grade)\nHeavy-duty precast slotted post for interlocking wall slabs",
            },
            {
              id: "item-3",
              product_category: "Compound Wall",
              selected_product_id: "CUSTOM",
              is_custom_product: true,
              product_name: "Precast Pocket Footings (Socket Base)",
              dimensions: "2500 × 1250 × 200 mm (M35 Grade)",
              unit: "Units",
              capacity_litres: "",
              qty: String(fQty),
              unit_rate: String(fRate),
              hsn_sac: "68109100",
              description: "Precast Pocket Footings (Socket Base)\nDimensions: 2500 × 1250 × 200 mm (M35 Grade)\nReinforced pocket foundation with integrated socket recess for column grouting",
            },
          ];
        }
      } else {
        items = cachedBoq.lines.map((l: any, idx: number) => ({
          id: `item-${idx + 1}`,
          product_category: prodCategory,
          selected_product_id: "CUSTOM",
          is_custom_product: true,
          product_name: l.product_name || l.item,
          dimensions: l.dimensions || `${l.qty} ${l.unit}`,
          unit: l.unit,
          capacity_litres: "",
          qty: String(l.qty),
          unit_rate: String(l.unit_rate || l.activeRate || l.rate),
          hsn_sac: l.hsn_sac || "68109100",
          description: l.description || `${l.product_name || l.item}\nDimensions: ${l.dimensions || ""}`,
        }));
      }

      const transportCost = cachedBoq?.totalTransportCost || 0;
      const erectionCost = cachedBoq?.totalErectionCost || 0;
      const quoteType: QuotationScopeType = (transportCost > 0 && erectionCost > 0) ? "INCLUDING_ERECTION" : transportCost > 0 ? "SUPPLY_TO_SITE" : "EX_FACTORY";
      const first = items[0];
      const raQuotationType =
        Number(cachedBoq?.erectionRatePerLtr || 0) > 0
          ? "INCLUDING_ERECTION"
          : Number(cachedBoq?.supplyToSiteRatePerLtr || 0) > 0
            ? "SUPPLY_TO_SITE"
            : "EX_FACTORY";

      setForm({
        ...emptyForm,
        quote_no: nextNo,
        quotation_type: raQuotationType,
        scope_of_work: getScopeOfWorkForQuotationType(raQuotationType),
        enquiry_id: enq.id,
        requirement_type: "Products",
        customer_name: enq.customer_name || cachedBoq?.customer_name || "Valued Client",
        contact_person: enq.contact_person || cachedBoq?.contact_person || "",
        phone: enq.phone || enq.mobile || cachedBoq?.phone || cachedBoq?.mobile || "",
        email: enq.email || cachedBoq?.email || "",
        location: enq.location || enq.city || cachedBoq?.location || "",
        address_line1: enq.address_line1 || cachedBoq?.address_line1 || "",
        address_line2: enq.address_line2 || cachedBoq?.address_line2 || "",
        city: enq.city || cachedBoq?.city || "",
        state: enq.state || cachedBoq?.state || "",
        gst_no: enq.gst_no || cachedBoq?.gst_no || "",
        project_title: enq.project_name || `${prodCategory} Supply & Installation`,
        product_category: prodCategory,
        selected_product_id: first.selected_product_id,
        is_custom_product: true,
        product_name: first.product_name,
        dimensions: first.dimensions,
        unit: first.unit,
        capacity_litres: "",
        qty: String(first.qty),
        unit_rate: String(first.unit_rate),
        items: items,
        transport_rate_mode: "FLAT_TRIP" as const,
        transport_flat_per_vehicle: String(transportCost),
        transport_vehicle_count: "1",
        erection_crane_cost: String(erectionCost),
        erection_manpower_cost: "0",
        erection_other_cost: "0",
        notes: `Configurator Rate Analysis Applied: Production ₹${Number(cachedBoq.totalProductionCost || 0).toLocaleString("en-IN")}, Transport ₹${Number(transportCost).toLocaleString("en-IN")}, Erection ₹${Number(erectionCost).toLocaleString("en-IN")}, Total Quoted ₹${Number(cachedBoq.finalQuotedValue || 0).toLocaleString("en-IN")}`,
      });
      setOpen(true);
      toast.success(`Loaded exact Rate Analysis with precast elements for enquiry ${enq.enquiry_no || enq.id}!`);
      return;
    }

    setLinkedSurvey(null);
    const isProduct = enq.enquiry_type === "Product" || (!enq.enquiry_type && enq.product_category) || SALES_PRODUCT_CATEGORIES.includes(enq.product_type as any);

    // Extract multi-product items if available
    let enqItems: any[] = [];
    if (Array.isArray(enq.items) && enq.items.length > 0) {
      enqItems = enq.items;
    } else if (enq.requirement_details) {
      try {
        const parsed = JSON.parse(enq.requirement_details);
        if (parsed?.items && Array.isArray(parsed.items) && parsed.items.length > 0) {
          enqItems = parsed.items;
        }
      } catch {}
    }

    let items: QuoteItem[] = [];
    if (enqItems.length > 0) {
      items = enqItems.map((eItem: any, idx: number) => {
        const matchingLib = libraryProducts.filter((p) => p.category === mapSalesCategoryToLibraryCategory(eItem.product_category));
        const defaultProd = eItem.selected_product_id && eItem.selected_product_id !== "CUSTOM"
          ? libraryProducts.find((p) => p.id === eItem.selected_product_id)
          : matchingLib[0];

        return {
          id: `item-${idx + 1}`,
          product_category: eItem.product_category || "Water Tank",
          selected_product_id: eItem.selected_product_id || (defaultProd ? defaultProd.id : "CUSTOM"),
          is_custom_product: eItem.is_custom_product || !defaultProd,
          product_name: eItem.product_name || (defaultProd ? defaultProd.name : `Precast ${eItem.product_category}`),
          dimensions: eItem.dimensions || defaultProd?.dimensions || defaultProd?.specs?.dimensions || "Standard Dimensions",
          unit: eItem.unit || defaultProd?.unit || (eItem.product_category === "Water Tank" ? "Litres" : "unit"),
          capacity_litres: String(eItem.capacity_litres || defaultProd?.capacity_litres || (eItem.product_category === "Water Tank" ? 10500 : 1)),
          qty: String(eItem.qty || 1),
          unit_rate: String(eItem.indicative_rate || defaultProd?.price || defaultProd?.default_rate || (eItem.product_category === "Water Tank" ? 15.82 : 2500)),
          hsn_sac: defaultProd?.hsn_sac || "68109100",
        };
      });
    } else {
      const prodCat: SalesProductCategory = enq.product_category || (enq.product_type as any) || "Water Tank";
      const matchingLibProds = libraryProducts.filter((p) => p.category === mapSalesCategoryToLibraryCategory(prodCat));
      const defaultProd = matchingLibProds[0] || libraryProducts[0];
      items = [{
        id: "item-1",
        product_category: prodCat,
        selected_product_id: defaultProd ? defaultProd.id : "CUSTOM",
        is_custom_product: !defaultProd,
        product_name: isProduct ? (defaultProd ? defaultProd.name : `${prodCat} Precast Element`) : (enq.project_name || "Custom Project Scope"),
        dimensions: defaultProd?.dimensions || defaultProd?.specs?.dimensions || "Standard Dimensions",
        unit: isProduct ? (defaultProd?.unit || (prodCat === "Water Tank" ? "Litres" : "unit")) : "Lump Sum",
        capacity_litres: String(defaultProd?.capacity_litres || (prodCat === "Water Tank" ? 10500 : 1)),
        qty: "1",
        unit_rate: String(defaultProd?.price || defaultProd?.default_rate || (prodCat === "Water Tank" ? 15.82 : 2500)),
        hsn_sac: defaultProd?.hsn_sac || "68109100",
      }];
    }

    const firstItem = items[0];

    setForm({
      ...emptyForm,
      quote_no: nextNo,
      enquiry_id: enq.id,
      requirement_type: isProduct ? "Products" : "Project",
      customer_name: enq.customer_name || "",
      contact_person: enq.contact_person || "",
      phone: enq.phone || "",
      email: enq.email || "",
      location: enq.location || "",
      address_line1: enq.address_line1 || "",
      address_line2: enq.address_line2 || "",
      project_title: enq.project_name || (!isProduct ? enq.product_type : "") || `${firstItem.product_category} Supply`,
      product_category: firstItem.product_category,
      selected_product_id: firstItem.selected_product_id,
      is_custom_product: firstItem.is_custom_product,
      product_name: firstItem.product_name,
      dimensions: firstItem.dimensions,
      unit: firstItem.unit,
      capacity_litres: String(firstItem.capacity_litres),
      qty: String(firstItem.qty),
      product_weight_tonnes: "",
      unit_rate: String(firstItem.unit_rate),
      items: items,
      quotation_type: "EX_FACTORY",
      scope_of_work: getScopeOfWorkForQuotationType("EX_FACTORY"),
    });
    setOpen(true);
  }

  function openReviseQuote(row: any) {
    const nextRevNo = getNextRevisionForQuote(row.quote_no || "QUO/26-27/001", data);
    const reqType = (row.requirement_type as "Products" | "Project") || (row.product_category ? "Products" : "Project");
    let meta: any = {};
    if (row.notes) {
      try {
        meta = JSON.parse(row.notes);
      } catch {
        meta = {};
      }
    }
    let items: QuoteItem[] = [];

    if (row.items && Array.isArray(row.items) && row.items.length > 0) {
      items = row.items.map((it: any, idx: number) => ({
        id: it.id || `item-${idx + 1}`,
        product_category: it.product_category || (it.category === "Tanks" ? "Water Tank" : it.category === "Drains" ? "Drain" : "Water Tank"),
        selected_product_id: it.selected_product_id || (it.is_custom_product ? "CUSTOM" : ""),
        is_custom_product: it.is_custom_product ?? false,
        product_name: it.product_name || `Precast ${it.product_category || 'Element'}`,
        dimensions: it.dimensions || "",
        unit: it.unit || (it.product_category === "Water Tank" ? "Litres" : "unit"),
        capacity_litres: String(it.capacity_litres || (it.product_category === "Water Tank" ? 10500 : "")),
        qty: String(it.qty || 1),
        unit_rate: String(it.unit_rate || it.rate_per_unit || 15.82),
        hsn_sac: it.hsn_sac || "68109100",
      }));
    } else {
      const isTank = (row.product_category === "Water Tank") || (row.unit || "").toLowerCase().includes("litre");
      items = [
        {
          id: "item-1",
          product_category: (row.product_category as SalesProductCategory) ?? "Water Tank",
          selected_product_id: row.selected_product_id ?? (row.is_custom_product ? "CUSTOM" : ""),
          is_custom_product: row.is_custom_product ?? false,
          product_name: row.product_name ?? "Precast Water Tank",
          dimensions: row.dimensions ?? "",
          unit: row.unit ?? (reqType === "Project" ? "Lump Sum" : "Litres"),
          capacity_litres: String(row.capacity_litres || "10500"),
          qty: String(row.qty || 1),
          unit_rate: String(row.unit_rate || 15.82),
          hsn_sac: "68109100",
        },
      ];
    }

    setErectionLines(
      Array.isArray(meta?.erection_lines) && meta.erection_lines.length > 0
        ? meta.erection_lines
        : [
            {
              id: "crane",
              item: "Crane Hire (Mobile Crane / Hydra)",
              qty: "1",
              unit: "shift",
              rate: (Number(row.erection_cost || 0) > 0 && Number(row.erection_crane_cost || 0) + Number(row.erection_manpower_cost || 0) + Number(row.erection_other_cost || 0) === 0)
                ? String(row.erection_cost)
                : String(row.erection_crane_cost ?? 20000),
            },
            { id: "workers", item: "Manpower & Riggers", qty: "1", unit: "workers", rate: String(row.erection_manpower_cost ?? 12000) },
            { id: "incidental", item: "Other Incidental Charges (Bedding, Sealant, Testing)", qty: "1", unit: "lot", rate: String(row.erection_other_cost ?? 8000) },
          ]
    );
    setForm({
      id: row.id, // Keep existing ID so saving updates the quote in place
      quote_no: nextRevNo,
      enquiry_id: row.enquiry_id ?? "",
      requirement_type: reqType,
      customer_name: row.customer_name ?? "",
      contact_person: row.contact_person ?? "",
      phone: row.phone ?? "",
      email: row.email ?? "",
      location: row.location ?? "",
      address_line1: row.address_line1 ?? "",
      address_line2: row.address_line2 ?? "",
      city: row.city ?? "",
      state: row.state ?? "",
      gst_no: row.gst_no ?? "",
      project_title: row.project_title ?? "",
      quote_date: new Date().toISOString().slice(0, 10),
      valid_until: row.valid_until ?? "",
      items,
      selected_product_id: row.selected_product_id ?? (row.is_custom_product ? "CUSTOM" : ""),
      is_custom_product: row.is_custom_product ?? false,
      product_name: row.product_name ?? "Precast Water Tank",
      product_category: (row.product_category as SalesProductCategory) ?? "Water Tank",
      dimensions: row.dimensions ?? "",
      unit: row.unit ?? (reqType === "Project" ? "Lump Sum" : "Litres"),
      capacity_litres: String(row.capacity_litres ?? "10500"),
      qty: String(row.qty ?? 1),
      product_weight_tonnes: "",
      unit_rate: String(row.unit_rate ?? 15.82),
      quotation_type: (row.quotation_type as QuotationScopeType) ?? "EX_FACTORY",
      transport_km_range: String(row.transport_km_range ?? 50),
      transport_vehicle_count: String(row.transport_vehicle_count ?? 1),
      transport_rate_mode: (Number(row.transport_cost || 0) > 0 && !meta.rate_analysis_data?.supplyToSiteRatePerLtr) ? "FLAT_TRIP" : (row.transport_rate_mode ?? "PER_KM"),
      transport_rate_per_km: String(row.transport_rate_per_km ?? 95),
      transport_flat_per_vehicle: (Number(row.transport_cost || 0) > 0 && !meta.rate_analysis_data?.supplyToSiteRatePerLtr) ? String(row.transport_cost) : String(row.transport_flat_per_vehicle ?? 15000),
      erection_crane_cost: (Number(row.erection_cost || 0) > 0 && Number(row.erection_crane_cost || 0) + Number(row.erection_manpower_cost || 0) + Number(row.erection_other_cost || 0) === 0) ? String(row.erection_cost) : String(row.erection_crane_cost ?? 20000),
      erection_manpower_cost: String(row.erection_manpower_cost ?? 12000),
      erection_other_cost: String(row.erection_other_cost ?? 8000),
      terms_validity: row.terms_validity || "21 Working Days",
      terms_delivery: row.terms_delivery || getDeliveryTermsForQuotationType(row.quotation_type || "EX_FACTORY"),
      payment_terms_advance: row.payment_terms_advance || "a.  75% advance along with work order.",
      payment_terms_balance: row.payment_terms_balance || "b.  Balance 25% amount to be released on the readiness of goods.",
      material_concrete_grade: row.material_concrete_grade || "Concrete – M40 to M60 Grade (High durability watertight mix)",
      material_steel_grade: row.material_steel_grade || "Steel – Fe500 / Fe550 Grade thermo-mechanically treated rebar",
      scope_of_work: row.scope_of_work || getScopeOfWorkForQuotationType(row.quotation_type || "EX_FACTORY"),
      quote_amount: String(row.quote_amount ?? 0),
      tax_percent: String(row.tax_percent ?? 18),
      notes: row.notes ?? "",
      sent_on: "",
      status: "Draft",
      conversion_type: "Not Converted",
      converted_ref_no: "",
      converted_on: "",
      rate_analysis_data: meta.rate_analysis_data || (items[0] && items[0].rate_analysis_data) || (() => {
        if (!row.enquiry_id) return null;
        const enq = enquiries.find((e: any) => e.id === row.enquiry_id);
        if (enq?.requirement_details) {
          try {
            const p = JSON.parse(enq.requirement_details);
            return p?.rate_analysis_data || p?.items?.[0]?.rate_analysis_data || null;
          } catch {}
        }
        return null;
      })(),
      table_rate_breakdown: meta.table_rate_breakdown || (items[0] && items[0].table_rate_breakdown) || null,
    });
    setOpen(true);
    toast.info(`Revising Quote: ${row.quote_no} → ${nextRevNo}`);
  }


  async function handleEnquiryChange(enquiryId: string) {
    if (enquiryId === "none" || !enquiryId) {
      setLinkedSurvey(null);
      setForm({ ...form, enquiry_id: "" });
      return;
    }
    let enq = enquiries.find((e: any) => e.id === enquiryId || e.enquiry_no === enquiryId);
    if (!enq) {
      const cached = getCachedEnquiriesSync();
      enq = cached.find((e: any) => e.id === enquiryId || e.enquiry_no === enquiryId);
    }
    let cachedBoq: any = null;
    if (enq?.requirement_details) {
      try {
        const parsed = JSON.parse(enq.requirement_details);
        if (parsed?.rate_analysis_data) cachedBoq = parsed.rate_analysis_data;
        else if (parsed?.items?.[0]?.rate_analysis_data) cachedBoq = parsed.items[0].rate_analysis_data;
      } catch {}
    }

    const isTankEnquiry =
      enq.product_type === "Water Tank" ||
      enq.product_category === "Water Tank" ||
      (typeof enq.product_type === "string" && enq.product_type.toLowerCase().includes("tank")) ||
      cachedBoq?.product_category === "Water Tank" ||
      cachedBoq?.product_type === "Water Tank" ||
      (cachedBoq?.capacityOfTank && Number(cachedBoq.capacityOfTank) > 0);

    // 1. Water Tank: bypass topography survey and load cached analysis
    if (isTankEnquiry && cachedBoq) {
      setLinkedSurvey(null);
      const capLitres = Number(cachedBoq.capacityOfTank) || 10500;
      const capKL = cachedBoq.capacityKL || (capLitres / 1000).toFixed(1);
      const dims = cachedBoq.dimensions || "3500 × 2500 × 3000 mm";
      const basicRate = Number(cachedBoq.quoteBasicRate) || 15;
      const totalQuotedVal = Number(cachedBoq.finalQuotedValue) || Math.round(basicRate * capLitres);
      const weightT = Number(cachedBoq.totalWeightTonnes || (capLitres * 0.00085));
      const grade = cachedBoq.concreteGrade || "M35";

      const tankItem: QuoteItem = {
        id: "item-1",
        product_category: "Water Tank",
        selected_product_id: "CUSTOM",
        is_custom_product: true,
        product_name: `Precast Water Tank (${capKL} KL)`,
        dimensions: dims,
        unit: "Litres",
        capacity_litres: String(capLitres),
        qty: "1",
        unit_rate: String(basicRate),
        hsn_sac: "68109100",
        concrete_volume: Number(cachedBoq.concreteVolume) || undefined,
        steel_weight_kg: Number(cachedBoq.steelWeightKg) || undefined,
        concrete_grade: cachedBoq.concreteGrade || grade,
        total_production_cost: Number(cachedBoq.totalProductionCost) || undefined,
        production_rate_per_ltr: Number(cachedBoq.productionRatePerLtr) || undefined,
        margin_rate_per_ltr: Number(cachedBoq.marginRatePerLtr) || undefined,
        rate_analysis_rows: cachedBoq.rows || undefined,
        table_rate_breakdown: cachedBoq.table_rate_breakdown || undefined,
        rate_analysis_data: cachedBoq,
      };

      setForm({
        ...form,
        enquiry_id: enquiryId,
        requirement_type: "Products",
        customer_name: enq.customer_name || cachedBoq?.customer_name || form.customer_name || "Valued Client",
        contact_person: enq.contact_person || cachedBoq?.contact_person || form.contact_person || "",
        phone: enq.phone || enq.mobile || cachedBoq?.phone || cachedBoq?.mobile || form.phone || "",
        email: enq.email || cachedBoq?.email || form.email || "",
        location: enq.location || enq.city || cachedBoq?.location || form.location || "",
        address_line1: enq.address_line1 || cachedBoq?.address_line1 || form.address_line1 || "",
        address_line2: enq.address_line2 || cachedBoq?.address_line2 || form.address_line2 || "",
        city: enq.city || cachedBoq?.city || form.city || "",
        state: enq.state || cachedBoq?.state || form.state || "",
        gst_no: enq.gst_no || cachedBoq?.gst_no || form.gst_no || "",
        project_title: enq.project_name || `Precast Water Tank (${capKL} KL) - ${dims}`,
        product_category: "Water Tank",
        selected_product_id: "CUSTOM",
        is_custom_product: true,
        product_name: `Precast Water Tank (${capKL} KL)`,
        dimensions: dims,
        unit: "Litres",
        capacity_litres: String(capLitres),
        qty: "1",
        unit_rate: String(basicRate),
        product_weight_tonnes: String(weightT.toFixed(1)),
        material_concrete_grade: `Concrete – ${grade} Grade (IS 3370 liquid-retaining high durability mix)`,
        items: [tankItem],
        rate_analysis_data: cachedBoq,
        table_rate_breakdown: cachedBoq.table_rate_breakdown,
        notes: "",
      });
      toast.success(`Loaded configured ${capKL} KL Precast Water Tank (${dims}) rate analysis!`);
      return;
    }

    // 2. Non-tank: Check if Topography Survey Workout exists for this enquiry
    if (!isTankEnquiry) {
      try {
        const survey = await getEnquiryTopographySurvey(enquiryId);
        if (survey && ((survey.generated_bays && survey.generated_bays.length > 0) || survey.material_workout || (survey.sides && survey.sides.length > 0))) {
          setLinkedSurvey(survey);
          const { items: surveyItems, weightTonnes, notesSummary, projectTitle } = buildQuoteItemsFromSurvey(survey);
          const first = surveyItems[0];
          setForm({
            ...form,
            enquiry_id: enquiryId,
            requirement_type: "Products",
            customer_name: enq.customer_name || cachedBoq?.customer_name || survey.customer_name || form.customer_name,
            contact_person: enq.contact_person || cachedBoq?.contact_person || form.contact_person,
            phone: enq.phone || enq.mobile || cachedBoq?.phone || form.phone,
            email: enq.email || cachedBoq?.email || form.email,
            location: enq.location || enq.city || cachedBoq?.location || form.location,
            address_line1: enq.address_line1 || cachedBoq?.address_line1 || form.address_line1,
            address_line2: enq.address_line2 || cachedBoq?.address_line2 || form.address_line2,
            city: enq.city || cachedBoq?.city || form.city,
            state: enq.state || cachedBoq?.state || form.state,
            gst_no: enq.gst_no || cachedBoq?.gst_no || form.gst_no,
            project_title: projectTitle,
            product_category: "Compound Wall",
            selected_product_id: first.selected_product_id,
            is_custom_product: first.is_custom_product,
            product_name: first.product_name,
            dimensions: first.dimensions,
            unit: first.unit,
            capacity_litres: "",
            qty: String(first.qty),
            product_weight_tonnes: weightTonnes,
            unit_rate: String(first.unit_rate),
            items: surveyItems,
            scope_of_work: form.scope_of_work && form.scope_of_work.length > 0 ? form.scope_of_work : getScopeOfWorkForQuotationType("EX_FACTORY"),
            notes: notesSummary,
          });
          toast.success(`Loaded exact Topography Survey workout for enquiry ${enq.enquiry_no || enquiryId}!`);
          return;
        }
      } catch (err) {
        console.debug("No survey found for enquiry:", err);
      }
    }

    setLinkedSurvey(null);
    const isProduct = enq.enquiry_type === "Product" || (!enq.enquiry_type && enq.product_category) || SALES_PRODUCT_CATEGORIES.includes(enq.product_type as any);

    // Extract multi-product items if available
    let enqItems: any[] = [];
    if (Array.isArray(enq.items) && enq.items.length > 0) {
      enqItems = enq.items;
    } else if (enq.requirement_details) {
      try {
        const parsed = JSON.parse(enq.requirement_details);
        if (parsed?.items && Array.isArray(parsed.items) && parsed.items.length > 0) {
          enqItems = parsed.items;
        }
      } catch {}
    }

    let items: QuoteItem[] = [];
    if (enqItems.length > 0) {
      items = enqItems.map((eItem: any, idx: number) => {
        const matchingLib = libraryProducts.filter((p) => p.category === mapSalesCategoryToLibraryCategory(eItem.product_category));
        const defaultProd = eItem.selected_product_id && eItem.selected_product_id !== "CUSTOM"
          ? libraryProducts.find((p) => p.id === eItem.selected_product_id)
          : matchingLib[0];

        return {
          id: `item-${idx + 1}`,
          product_category: eItem.product_category || "Water Tank",
          selected_product_id: eItem.selected_product_id || (defaultProd ? defaultProd.id : "CUSTOM"),
          is_custom_product: eItem.is_custom_product || !defaultProd,
          product_name: eItem.product_name || (defaultProd ? defaultProd.name : `Precast ${eItem.product_category}`),
          dimensions: eItem.dimensions || defaultProd?.dimensions || defaultProd?.specs?.dimensions || "Standard Dimensions",
          unit: eItem.unit || defaultProd?.unit || (eItem.product_category === "Water Tank" ? "Litres" : "unit"),
          capacity_litres: String(eItem.capacity_litres || defaultProd?.capacity_litres || (eItem.product_category === "Water Tank" ? 10500 : 1)),
          qty: String(eItem.qty || 1),
          unit_rate: String(eItem.indicative_rate || defaultProd?.price || defaultProd?.default_rate || (eItem.product_category === "Water Tank" ? 15.82 : 2500)),
          hsn_sac: defaultProd?.hsn_sac || "68109100",
        };
      });
    } else {
      const prodCat: SalesProductCategory = enq.product_category || (enq.product_type as any) || "Water Tank";
      const matchingLibProds = libraryProducts.filter((p) => p.category === mapSalesCategoryToLibraryCategory(prodCat));
      const defaultProd = matchingLibProds[0] || libraryProducts.find((p) => p.category === "Tanks") || libraryProducts[0];
      items = [{
        id: "item-1",
        product_category: prodCat,
        selected_product_id: defaultProd ? defaultProd.id : "CUSTOM",
        is_custom_product: !defaultProd,
        product_name: isProduct ? (defaultProd ? defaultProd.name : `${prodCat} Precast Element`) : (enq.project_name || "Custom Project Scope"),
        dimensions: defaultProd?.dimensions || defaultProd?.specs?.dimensions || "Standard Dimensions",
        unit: isProduct ? (defaultProd?.unit || (prodCat === "Water Tank" ? "Litres" : "unit")) : (form.unit || "Lump Sum"),
        capacity_litres: String(defaultProd?.capacity_litres || (prodCat === "Water Tank" ? 10500 : 1)),
        qty: "1",
        unit_rate: String(defaultProd?.price || defaultProd?.default_rate || (prodCat === "Water Tank" ? 15.82 : 2500)),
        hsn_sac: defaultProd?.hsn_sac || "68109100",
      }];
    }

    const firstItem = items[0];

    setForm({
      ...form,
      enquiry_id: enquiryId,
      requirement_type: isProduct ? "Products" : "Project",
      customer_name: enq.customer_name || cachedBoq?.customer_name || form.customer_name,
      contact_person: enq.contact_person || cachedBoq?.contact_person || form.contact_person,
      phone: enq.phone || enq.mobile || cachedBoq?.phone || form.phone,
      email: enq.email || cachedBoq?.email || form.email,
      location: enq.location || enq.city || cachedBoq?.location || form.location,
      address_line1: enq.address_line1 || cachedBoq?.address_line1 || form.address_line1,
      address_line2: enq.address_line2 || cachedBoq?.address_line2 || form.address_line2,
      city: enq.city || cachedBoq?.city || form.city,
      state: enq.state || cachedBoq?.state || form.state,
      gst_no: enq.gst_no || cachedBoq?.gst_no || form.gst_no,
      project_title: enq.project_name || (!isProduct ? enq.product_type : "") || form.project_title || `${firstItem.product_category} Supply`,
      product_category: firstItem.product_category,
      selected_product_id: firstItem.selected_product_id,
      is_custom_product: firstItem.is_custom_product,
      product_name: firstItem.product_name,
      dimensions: firstItem.dimensions,
      unit: firstItem.unit,
      capacity_litres: String(firstItem.capacity_litres),
      unit_rate: String(firstItem.unit_rate),
      items: items,
    });
  }

  function handleItemCategoryChange(index: number, v: SalesProductCategory) {
    const newItems = [...form.items];
    const matchingLib = libraryProducts.filter((p) => p.category === mapSalesCategoryToLibraryCategory(v));
    const defaultProd = matchingLib[0];
    newItems[index] = {
      ...newItems[index],
      product_category: v,
      selected_product_id: defaultProd ? defaultProd.id : "",
      is_custom_product: false,
      product_name: defaultProd ? defaultProd.name : `Precast ${v}`,
      dimensions: defaultProd?.dimensions || defaultProd?.specs?.dimensions || "",
      unit: defaultProd?.unit || (v === "Water Tank" ? "Litres" : "unit"),
      capacity_litres: String(defaultProd?.capacity_litres || (v === "Water Tank" ? 10500 : "")),
      unit_rate: String(defaultProd?.price || defaultProd?.default_rate || (v === "Water Tank" ? 15.82 : 2500)),
      hsn_sac: defaultProd?.hsn_sac || "68109100",
    };
    setForm({ ...form, items: newItems });
  }

  function handleItemProductSelect(index: number, prodId: string) {
    const newItems = [...form.items];
    const item = newItems[index];

    if (prodId === "NONE" || !prodId) {
      newItems[index] = {
        ...item,
        selected_product_id: "",
        is_custom_product: false,
        product_name: "",
        dimensions: "",
        capacity_litres: "",
        unit_rate: "",
      };
      setForm({ ...form, items: newItems });
      return;
    }

    if (prodId === "CUSTOM") {
      newItems[index] = {
        ...item,
        selected_product_id: "CUSTOM",
        is_custom_product: true,
        product_name: `Custom ${item.product_category}`,
      };
      setForm({ ...form, items: newItems });
      return;
    }

    const prod = libraryProducts.find((p) => p.id === prodId);
    if (!prod) return;

    newItems[index] = {
      ...item,
      selected_product_id: prod.id,
      is_custom_product: false,
      product_name: prod.name,
      dimensions: prod.dimensions || prod.specs?.dimensions || "",
      unit: prod.unit || (item.product_category === "Water Tank" ? "Litres" : "unit"),
      capacity_litres: String(prod.capacity_litres || (item.product_category === "Water Tank" ? 10500 : 1)),
      unit_rate: String(prod.price || prod.default_rate || 15.82),
      hsn_sac: prod.hsn_sac || "68109100",
    };
    setForm({ ...form, items: newItems });
  }

  function updateItemField(index: number, field: keyof QuoteItem, value: any) {
    const newItems = [...form.items];
    newItems[index] = {
      ...newItems[index],
      [field]: value,
    };
    setForm({ ...form, items: newItems });
  }

  function addNewItem() {
    const defaultProd = libraryProducts.find((p) => p.category === "Drains") || libraryProducts[0];
    const newItem: QuoteItem = {
      id: `item-${Date.now()}`,
      product_category: "Drain",
      selected_product_id: defaultProd ? defaultProd.id : "",
      is_custom_product: false,
      product_name: defaultProd ? defaultProd.name : "Precast U-Drain",
      dimensions: defaultProd?.dimensions || defaultProd?.specs?.dimensions || "1000mm x 600mm x 600mm",
      unit: defaultProd?.unit || "unit",
      capacity_litres: "",
      qty: "1",
      unit_rate: String(defaultProd?.price || 4200),
      hsn_sac: defaultProd?.hsn_sac || "68109100",
    };
    setForm({ ...form, items: [...form.items, newItem] });
  }

  function removeItem(index: number) {
    if (form.items.length <= 1) return;
    const newItems = form.items.filter((_, i) => i !== index);
    setForm({ ...form, items: newItems });
  }

  function handleProductSelect(prodId: string) {
    if (form.items.length > 0) {
      handleItemProductSelect(0, prodId);
    }
  }

  function openEdit(row: any) {
    const reqType = (row.requirement_type || (row.product_category ? "Products" : "Project")) as "Products" | "Project";
    let meta: any = {};
    if (row.notes) {
      try {
        meta = JSON.parse(row.notes);
      } catch {
        meta = {};
      }
    }

    let items: QuoteItem[] = [];
    if (meta.items && Array.isArray(meta.items) && meta.items.length > 0) {
      items = meta.items;
    } else if (row.items_requested && Array.isArray(row.items_requested) && row.items_requested.length > 0) {
      items = row.items_requested.map((it: any, i: number) => ({
        id: it.id || `item-${i + 1}`,
        product_category: (it.product_category || row.product_category || "Water Tank") as SalesProductCategory,
        selected_product_id: it.selected_product_id || "",
        is_custom_product: it.is_custom_product || false,
        product_name: it.product_name || "Precast Element",
        dimensions: it.dimensions || "",
        unit: it.unit || "Litres",
        capacity_litres: String(it.capacity_litres || (it.tank_capacity ? parseFloat(it.tank_capacity) * 1000 : "")),
        qty: String(it.qty || 1),
        unit_rate: String(it.rate_per_unit || it.unit_rate || 15.82),
        hsn_sac: it.hsn_sac || "68109100",
      }));
    } else {
      items = [
        {
          id: "item-1",
          product_category: (row.product_category as SalesProductCategory) || "Water Tank",
          selected_product_id: row.selected_product_id || "",
          is_custom_product: row.is_custom_product || false,
          product_name: row.product_name || "Precast Element",
          dimensions: row.dimensions || "",
          unit: row.unit || (reqType === "Project" ? "Lump Sum" : "Litres"),
          capacity_litres: String(row.capacity_litres || "10500"),
          qty: String(row.qty || 1),
          unit_rate: String(row.unit_rate || 15.82),
          hsn_sac: "68109100",
        },
      ];
    }

    setErectionLines(
      Array.isArray(meta?.erection_lines) && meta.erection_lines.length > 0
        ? meta.erection_lines
        : [
            {
              id: "crane",
              item: "Crane Hire (Mobile Crane / Hydra)",
              qty: "1",
              unit: "shift",
              rate: (Number(row.erection_cost || 0) > 0 && Number(row.erection_crane_cost || 0) + Number(row.erection_manpower_cost || 0) + Number(row.erection_other_cost || 0) === 0)
                ? String(row.erection_cost)
                : String(row.erection_crane_cost ?? 20000),
            },
            { id: "workers", item: "Manpower & Riggers", qty: "1", unit: "workers", rate: String(row.erection_manpower_cost ?? 12000) },
            { id: "incidental", item: "Other Incidental Charges (Bedding, Sealant, Testing)", qty: "1", unit: "lot", rate: String(row.erection_other_cost ?? 8000) },
          ]
    );
    setForm({
      id: row.id,
      quote_no: row.quote_no ?? "",
      enquiry_id: row.enquiry_id ?? "",
      requirement_type: reqType,
      customer_name: row.customer_name ?? "",
      contact_person: row.contact_person ?? "",
      phone: row.phone ?? "",
      email: row.email ?? "",
      location: row.location ?? "",
      address_line1: row.address_line1 ?? "",
      address_line2: row.address_line2 ?? "",
      city: row.city ?? "",
      state: row.state ?? "",
      gst_no: row.gst_no ?? "",
      project_title: row.project_title ?? "",
      quote_date: row.quote_date ?? "",
      valid_until: row.valid_until ?? "",
      items,
      selected_product_id: row.selected_product_id ?? (row.is_custom_product ? "CUSTOM" : ""),
      is_custom_product: row.is_custom_product ?? false,
      product_name: row.product_name ?? "Precast Water Tank",
      product_category: (row.product_category as SalesProductCategory) ?? "Water Tank",
      dimensions: row.dimensions ?? "",
      unit: row.unit ?? (reqType === "Project" ? "Lump Sum" : "Litres"),
      capacity_litres: String(row.capacity_litres ?? "10500"),
      qty: String(row.qty ?? 1),
      product_weight_tonnes: "",
      unit_rate: String(row.unit_rate ?? 15.82),
      quotation_type: (row.quotation_type as QuotationScopeType) ?? "EX_FACTORY",
      transport_km_range: String(row.transport_km_range ?? 50),
      transport_vehicle_count: String(row.transport_vehicle_count ?? 1),
      transport_rate_mode: (Number(row.transport_cost || 0) > 0 && !meta.rate_analysis_data?.supplyToSiteRatePerLtr) ? "FLAT_TRIP" : (row.transport_rate_mode ?? "PER_KM"),
      transport_rate_per_km: String(row.transport_rate_per_km ?? 95),
      transport_flat_per_vehicle: (Number(row.transport_cost || 0) > 0 && !meta.rate_analysis_data?.supplyToSiteRatePerLtr) ? String(row.transport_cost) : String(row.transport_flat_per_vehicle ?? 15000),
      erection_crane_cost: (Number(row.erection_cost || 0) > 0 && Number(row.erection_crane_cost || 0) + Number(row.erection_manpower_cost || 0) + Number(row.erection_other_cost || 0) === 0) ? String(row.erection_cost) : String(row.erection_crane_cost ?? 20000),
      erection_manpower_cost: String(row.erection_manpower_cost ?? 12000),
      erection_other_cost: String(row.erection_other_cost ?? 8000),
      terms_validity: row.terms_validity || "21 Working Days",
      terms_delivery: row.terms_delivery || getDeliveryTermsForQuotationType(row.quotation_type || "EX_FACTORY"),
      payment_terms_advance: row.payment_terms_advance || "a.  75% advance along with work order.",
      payment_terms_balance: row.payment_terms_balance || "b.  Balance 25% amount to be released on the readiness of goods.",
      material_concrete_grade: row.material_concrete_grade || "Concrete – M40 to M60 Grade (High durability watertight mix)",
      material_steel_grade: row.material_steel_grade || "Steel – Fe500 / Fe550 Grade thermo-mechanically treated rebar",
      scope_of_work: row.scope_of_work || getScopeOfWorkForQuotationType(row.quotation_type || "EX_FACTORY"),
      quote_amount: String(row.quote_amount ?? 0),
      tax_percent: String(row.tax_percent ?? 18),
      notes: row.notes ?? "",
      sent_on: row.sent_on ?? "",
      status: row.status ?? "Draft",
      conversion_type: row.conversion_type ?? "Not Converted",
      converted_ref_no: row.converted_ref_no ?? "",
      converted_on: row.converted_on ?? "",
      rate_analysis_data: meta.rate_analysis_data || (items[0] && items[0].rate_analysis_data) || (() => {
        if (!row.enquiry_id) return null;
        const enq = enquiries.find((e: any) => e.id === row.enquiry_id);
        if (enq?.requirement_details) {
          try {
            const p = JSON.parse(enq.requirement_details);
            return p?.rate_analysis_data || p?.items?.[0]?.rate_analysis_data || null;
          } catch {}
        }
        return null;
      })(),
      table_rate_breakdown: meta.table_rate_breakdown || (items[0] && items[0].table_rate_breakdown) || null,
    });
    setOpen(true);
  }

  // Open Rate Analysis for a specific quote item
  function openRateAnalysisForItem(item: QuoteItem) {
    const isTank = item.product_category === "Water Tank";
    const cap = isTank ? parseFloat(String(item.capacity_litres)) || 10500 : undefined;

    // Retrieve rate analysis workout if available
    let cachedBoq = item.rate_analysis_data || (form as any).rate_analysis_data;

    const isCustom = item.is_custom_product || item.selected_product_id === "CUSTOM" || !item.selected_product_id || !!cachedBoq;

    // Do NOT match random library products for custom products or when custom configurator workout is present
    const matchingLib = !isCustom
      ? libraryProducts.find((p) =>
          (item.selected_product_id && p.id === item.selected_product_id) ||
          (p.code && (item.product_name?.toLowerCase() === p.code.toLowerCase() || item.selected_product_id === p.code)) ||
          (item.product_name && p.name.toLowerCase() === item.product_name.toLowerCase()) ||
          (item.product_name && p.name.toLowerCase().includes(item.product_name.toLowerCase())) ||
          (item.product_name && item.product_name.toLowerCase().includes(p.name.toLowerCase()))
        )
      : undefined;

    const tableBreakdown =
      item.table_rate_breakdown ||
      cachedBoq?.table_rate_breakdown ||
      matchingLib?.table_rate_breakdown ||
      matchingLib?.specs?.table_rate_breakdown;

    const volume =
      item.concrete_volume ??
      cachedBoq?.concreteVolume ??
      tableBreakdown?.concreteQty ??
      matchingLib?.volume ??
      matchingLib?.specs?.volume ??
      (isTank && cap === 10500 ? 7.2 : (isTank ? 2.45 : 1.2));

    const steelKg =
      item.steel_weight_kg ??
      cachedBoq?.steelWeightKg ??
      tableBreakdown?.steelQty ??
      (matchingLib && getProductSteelKg(matchingLib) > 0 ? getProductSteelKg(matchingLib) : undefined) ??
      (isTank && cap === 10500 ? 262 : (isTank ? 306.19 : 180));

    const steelMT = steelKg / 1000;

    const grade =
      item.concrete_grade ??
      cachedBoq?.concreteGrade ??
      matchingLib?.concrete_grade ??
      matchingLib?.specs?.concreteGrade ??
      (form.material_concrete_grade ? form.material_concrete_grade.replace(/^Concrete – | Grade.*$/g, "") : "M35");

    const steelRateKg =
      tableBreakdown?.steelRate ??
      (matchingLib?.rate_analysis_data?.rawRates?.steelRatePerTn
        ? matchingLib.rate_analysis_data.rawRates.steelRatePerTn / 1000
        : 55.0);

    const concreteRateM3 = tableBreakdown?.concreteRate ?? 4538.0;

    const rateAnalysisRows =
      item.rate_analysis_rows ||
      cachedBoq?.rows ||
      undefined;

    const totalProductionCost =
      item.total_production_cost ??
      cachedBoq?.totalProductionCost ??
      undefined;

    setRateAnalysisProduct({
      id: item.selected_product_id || (isCustom ? "CUSTOM" : matchingLib?.id),
      code: isCustom ? (cachedBoq ? "Custom Configurator" : "Custom Product") : (matchingLib?.code || ""),
      name: item.product_name || (isCustom ? `Precast ${item.product_category} (${(cap || 6000) / 1000} KL)` : (matchingLib?.name || `Precast ${item.product_category}`)),
      category: mapSalesCategoryToLibraryCategory(item.product_category),
      product_category: item.product_category,
      dimensions: item.dimensions || cachedBoq?.dimensions || matchingLib?.dimensions,
      capacity_litres: cap || cachedBoq?.capacityOfTank || matchingLib?.capacity_litres,
      unit: item.unit || matchingLib?.unit || (isTank ? "Litres" : "unit"),
      volume,
      steel_weight: steelMT,
      steel_weight_kg: steelKg,
      concrete_grade: grade,
      table_rate_breakdown: tableBreakdown,
      rate_analysis_rows: rateAnalysisRows,
      total_production_cost: totalProductionCost,
      rate_analysis_data: cachedBoq,
      steel_rate_per_kg: steelRateKg,
      concrete_rate_per_m3: concreteRateM3,
      raw_rates: {
        ...DEFAULT_PRODUCT_RAW_RATES,
        ...matchingLib?.rate_analysis_data?.rawRates,
        steelRatePerTn: steelRateKg * 1000,
      },
      labour_rates: matchingLib?.rate_analysis_data?.labourMachinery,
      current_unit_rate: parseFloat(String(item.unit_rate)) || matchingLib?.price || 15.00,
    });
    setRateAnalysisModalOpen(true);
  }

  // Open Rate Analysis for form product or library product
  function openRateAnalysisForForm() {
    if (form.items && form.items.length > 0) {
      openRateAnalysisForItem(form.items[0]);
      return;
    }

    const isTank = form.product_category === "Water Tank";
    const cap = isTank ? parseFloat(form.capacity_litres) || 10500 : undefined;

    let cachedBoq = (form as any).rate_analysis_data;

    const isCustom = form.is_custom_product || form.selected_product_id === "CUSTOM" || !form.selected_product_id || !!cachedBoq;

    const matchingLib = !isCustom
      ? libraryProducts.find((p) =>
          (form.selected_product_id && p.id === form.selected_product_id) ||
          (p.code && (form.product_name?.toLowerCase() === p.code.toLowerCase() || form.selected_product_id === p.code)) ||
          (form.product_name && p.name.toLowerCase() === form.product_name.toLowerCase()) ||
          (form.product_name && p.name.toLowerCase().includes(form.product_name.toLowerCase())) ||
          (form.product_name && form.product_name.toLowerCase().includes(p.name.toLowerCase()))
        )
      : undefined;

    const tableBreakdown =
      form.table_rate_breakdown ||
      cachedBoq?.table_rate_breakdown ||
      matchingLib?.table_rate_breakdown ||
      matchingLib?.specs?.table_rate_breakdown;

    const volume =
      cachedBoq?.concreteVolume ??
      tableBreakdown?.concreteQty ??
      matchingLib?.volume ??
      matchingLib?.specs?.volume ??
      (isTank && cap === 10500 ? 7.2 : (isTank ? 2.45 : 1.2));

    const steelKg =
      cachedBoq?.steelWeightKg ??
      tableBreakdown?.steelQty ??
      (matchingLib && getProductSteelKg(matchingLib) > 0 ? getProductSteelKg(matchingLib) : undefined) ??
      (isTank && cap === 10500 ? 262 : (isTank ? 306.19 : 180));

    const steelMT = steelKg / 1000;

    const grade =
      cachedBoq?.concreteGrade ??
      matchingLib?.concrete_grade ??
      matchingLib?.specs?.concreteGrade ??
      (form.material_concrete_grade ? form.material_concrete_grade.replace(/^Concrete – | Grade.*$/g, "") : "M35");

    const steelRateKg =
      tableBreakdown?.steelRate ??
      (matchingLib?.rate_analysis_data?.rawRates?.steelRatePerTn
        ? matchingLib.rate_analysis_data.rawRates.steelRatePerTn / 1000
        : 55.0);

    const concreteRateM3 = tableBreakdown?.concreteRate ?? 4538.0;

    setRateAnalysisProduct({
      id: form.selected_product_id || (isCustom ? "CUSTOM" : matchingLib?.id),
      code: isCustom ? (cachedBoq ? "Custom Configurator" : "Custom Product") : (matchingLib?.code || ""),
      name: form.product_name || (isCustom ? `Precast ${form.product_category} (${(cap || 6000) / 1000} KL)` : (matchingLib?.name || `Precast ${form.product_category}`)),
      category: mapSalesCategoryToLibraryCategory(form.product_category),
      product_category: form.product_category,
      dimensions: form.dimensions || cachedBoq?.dimensions || matchingLib?.dimensions,
      capacity_litres: cap || cachedBoq?.capacityOfTank || matchingLib?.capacity_litres,
      unit: form.unit || matchingLib?.unit || "Litres",
      volume,
      steel_weight: steelMT,
      steel_weight_kg: steelKg,
      concrete_grade: grade,
      table_rate_breakdown: tableBreakdown,
      rate_analysis_rows: cachedBoq?.rows,
      total_production_cost: cachedBoq?.totalProductionCost,
      rate_analysis_data: cachedBoq,
      steel_rate_per_kg: steelRateKg,
      concrete_rate_per_m3: concreteRateM3,
      raw_rates: {
        ...DEFAULT_PRODUCT_RAW_RATES,
        ...matchingLib?.rate_analysis_data?.rawRates,
        steelRatePerTn: steelRateKg * 1000,
      },
      labour_rates: matchingLib?.rate_analysis_data?.labourMachinery,
      current_unit_rate: parseFloat(form.unit_rate) || matchingLib?.price || 15.00,
    });
    setRateAnalysisModalOpen(true);
  }

  function openRateAnalysisForRow(row: any) {
    const isTank = row.product_category === "Water Tank";
    const cap = isTank ? Number(row.capacity_litres || 10500) : undefined;
    let meta: any = {};
    if (row.notes) {
      try {
        meta = JSON.parse(row.notes);
      } catch {
        meta = {};
      }
    }
    const firstItem = (meta.items && meta.items[0]) || (row.items_requested && row.items_requested[0]) || undefined;

    let cachedBoq = firstItem?.rate_analysis_data || meta.rate_analysis_data;

    const isCustom = firstItem?.is_custom_product || row.is_custom_product || row.selected_product_id === "CUSTOM" || !row.selected_product_id || !!cachedBoq;

    const matchingLib = !isCustom
      ? libraryProducts.find((p) =>
          (row.selected_product_id && p.id === row.selected_product_id) ||
          (row.product_code && p.code === row.product_code) ||
          (row.product_name && (p.code?.toLowerCase() === row.product_name.toLowerCase() || p.name.toLowerCase() === row.product_name.toLowerCase())) ||
          (row.product_name && p.name.toLowerCase().includes(row.product_name.toLowerCase())) ||
          (row.product_name && row.product_name.toLowerCase().includes(p.name.toLowerCase()))
        )
      : undefined;

    const tableBreakdown =
      firstItem?.table_rate_breakdown ||
      row.table_rate_breakdown ||
      meta.table_rate_breakdown ||
      cachedBoq?.table_rate_breakdown ||
      matchingLib?.table_rate_breakdown ||
      matchingLib?.specs?.table_rate_breakdown;

    const volume =
      firstItem?.concrete_volume ??
      cachedBoq?.concreteVolume ??
      tableBreakdown?.concreteQty ??
      matchingLib?.volume ??
      matchingLib?.specs?.volume ??
      (isTank && cap === 10500 ? 7.2 : (isTank ? 2.45 : 1.2));

    const steelKg =
      firstItem?.steel_weight_kg ??
      cachedBoq?.steelWeightKg ??
      tableBreakdown?.steelQty ??
      (matchingLib && getProductSteelKg(matchingLib) > 0 ? getProductSteelKg(matchingLib) : undefined) ??
      (isTank && cap === 10500 ? 262 : (isTank ? 306.19 : 180));

    const steelMT = steelKg / 1000;

    const grade =
      firstItem?.concrete_grade ??
      cachedBoq?.concreteGrade ??
      matchingLib?.concrete_grade ??
      matchingLib?.specs?.concreteGrade ??
      (row.material_concrete_grade ? row.material_concrete_grade.replace(/^Concrete – | Grade.*$/g, "") : "M35");

    const steelRateKg =
      tableBreakdown?.steelRate ??
      (matchingLib?.rate_analysis_data?.rawRates?.steelRatePerTn
        ? matchingLib.rate_analysis_data.rawRates.steelRatePerTn / 1000
        : 55.0);

    const concreteRateM3 = tableBreakdown?.concreteRate ?? 4538.0;

    const rateAnalysisRows =
      firstItem?.rate_analysis_rows ||
      cachedBoq?.rows ||
      undefined;

    const totalProductionCost =
      firstItem?.total_production_cost ??
      cachedBoq?.totalProductionCost ??
      undefined;

    setRateAnalysisProduct({
      id: row.selected_product_id || (isCustom ? "CUSTOM" : matchingLib?.id),
      code: isCustom ? (cachedBoq ? "Custom Configurator" : "Custom Product") : (matchingLib?.code || ""),
      name: row.product_name || (isCustom ? `Precast ${row.product_category} (${(cap || 6000) / 1000} KL)` : (matchingLib?.name || `Precast ${row.product_category}`)),
      category: mapSalesCategoryToLibraryCategory(row.product_category),
      product_category: row.product_category,
      dimensions: row.dimensions || cachedBoq?.dimensions || matchingLib?.dimensions,
      capacity_litres: cap || cachedBoq?.capacityOfTank || matchingLib?.capacity_litres,
      unit: row.unit || matchingLib?.unit || "Litres",
      volume,
      steel_weight: steelMT,
      steel_weight_kg: steelKg,
      concrete_grade: grade,
      table_rate_breakdown: tableBreakdown,
      rate_analysis_rows: rateAnalysisRows,
      total_production_cost: totalProductionCost,
      rate_analysis_data: cachedBoq,
      steel_rate_per_kg: steelRateKg,
      concrete_rate_per_m3: concreteRateM3,
      raw_rates: {
        ...DEFAULT_PRODUCT_RAW_RATES,
        ...matchingLib?.rate_analysis_data?.rawRates,
        steelRatePerTn: steelRateKg * 1000,
      },
      labour_rates: matchingLib?.rate_analysis_data?.labourMachinery,
      current_unit_rate: Number(row.unit_rate || matchingLib?.price || 15.00),
    });
    setRateAnalysisModalOpen(true);
  }

  // Open Preview Modal
  function openPreviewForForm() {
    const quoteData = normalizeQuoteForPreview(form, calc);
    setPreviewQuoteData(quoteData);
    setPreviewModalOpen(true);
  }

  function openPreviewForRow(row: any) {
    const quoteData = normalizeQuoteForPreview(row);
    setPreviewQuoteData(quoteData);
    setPreviewModalOpen(true);
  }

  async function save() {
    if (!form.quote_no.trim() || !form.customer_name.trim()) {
      toast.error("Quote number and customer name are required");
      return;
    }

    const isExFactory = form.quotation_type === "EX_FACTORY";
    const isTurnkey = form.quotation_type === "INCLUDING_ERECTION";
    const isProject = form.requirement_type === "Project";
    const primaryItem = form.items[0] || {};
    const primaryProdName = isProject
      ? (form.project_title || form.product_name || "Precast Project Scope")
      : (form.items.length > 1 ? `${primaryItem.product_name || primaryItem.product_category} (+${form.items.length - 1} more items)` : (primaryItem.product_name || "Precast Product"));

    const itemsRequested = isProject
      ? [
          {
            product_name: form.project_title || form.product_name || "Precast Project Scope",
            category: "Custom",
            description: `${form.project_title || "Precast Scope"}\n${form.dimensions || ""}`,
            hsn_sac: "68109100",
            qty: parseFloat(form.qty) || 1,
            unit: form.unit || "Lump Sum",
            rate_per_unit: parseFloat(form.unit_rate) || 0,
            taxable_amount: calc.exFactoryBase,
          }
        ]
      : form.items.map((it) => {
          const isTank = it.product_category === "Water Tank" || (it.unit || "").toLowerCase().includes("litre");
          const cap = parseFloat(String(it.capacity_litres)) || 0;
          const qty = Math.max(1, parseFloat(String(it.qty)) || 1);
          const rate = parseFloat(String(it.unit_rate)) || 0;
          const taxable = isTank && cap > 0 ? qty * cap * rate : qty * rate;
          return {
            id: it.id,
            product_name: it.product_name || `Precast ${it.product_category}`,
            product_category: it.product_category,
            category: mapSalesCategoryToLibraryCategory(it.product_category),
            selected_product_id: it.selected_product_id,
            is_custom_product: it.is_custom_product,
            dimensions: it.dimensions,
            unit: it.unit || (isTank ? "Litres" : "unit"),
            tank_capacity: isTank && cap > 0 ? `${cap / 1000} KL` : undefined,
            capacity_litres: isTank && cap > 0 ? cap : undefined,
            qty,
            rate_per_unit: rate,
            taxable_amount: taxable,
            hsn_sac: it.hsn_sac || "68109100",
            description: `${it.product_name || 'Precast Element'}\nDimensions: ${it.dimensions || 'Standard'}${isTank && cap > 0 ? `\nCapacity: ${cap.toLocaleString("en-IN")} Litres` : ''}`,
          };
        });

    const metadata = {
      user_notes: form.notes || "",
      requirement_type: form.requirement_type,
      items: form.items,
      items_requested: itemsRequested,
      selected_product_id: primaryItem.selected_product_id,
      is_custom_product: primaryItem.is_custom_product,
      product_name: primaryProdName,
      product_category: primaryItem.product_category,
      dimensions: primaryItem.dimensions,
      unit: primaryItem.unit,
      capacity_litres: parseFloat(String(primaryItem.capacity_litres)) || null,
      qty: parseFloat(String(primaryItem.qty)) || 1,
      unit_rate: parseFloat(String(primaryItem.unit_rate)) || 0,
      quotation_type: form.quotation_type,
      transport_km_range: parseFloat(form.transport_km_range) || 0,
      transport_vehicle_count: parseFloat(form.transport_vehicle_count) || 1,
      transport_rate_mode: form.transport_rate_mode,
      transport_rate_per_km: parseFloat(form.transport_rate_per_km) || 0,
      transport_flat_per_vehicle: parseFloat(form.transport_flat_per_vehicle) || 0,
      transport_cost: calc.transportCost,
      transport_desc: supplyBasisLabel(
        ((form as any).rate_analysis_data || form.items?.[0]?.rate_analysis_data)?.supplyWorkout,
        Number(((form as any).rate_analysis_data || form.items?.[0]?.rate_analysis_data)?.totalWeightTonnes) || 0,
      ),
      erection_crane_cost: calc.craneCost,
      erection_manpower_cost: calc.manpowerCost,
      erection_other_cost: calc.otherCost,
      erection_cost: calc.erectionCost,
      ex_factory_amount: calc.exFactoryBase,
      tax_amount: calc.gstAmount,
      terms_validity: form.terms_validity || form.valid_until || "21 Working Days",
      terms_delivery: form.terms_delivery,
      special_notes: form.notes && !form.notes.trim().startsWith("{") ? form.notes : "",
      payment_terms_advance: form.payment_terms_advance,
      payment_terms_balance: form.payment_terms_balance,
      material_concrete_grade: form.material_concrete_grade,
      material_steel_grade: form.material_steel_grade,
      scope_of_work: form.scope_of_work,
      contact_person: form.contact_person,
      phone: form.phone,
      email: form.email,
      location: form.location,
      address_line1: form.address_line1,
      address_line2: form.address_line2,
      project_title: form.project_title,
      rate_analysis_data: (form as any).rate_analysis_data || form.items?.[0]?.rate_analysis_data,
      table_rate_breakdown: (form as any).table_rate_breakdown || form.items?.[0]?.table_rate_breakdown,
    };

    // Only send columns that actually exist in the sales_quotes table
    const payload = {
      quote_no: form.quote_no,
      enquiry_id: form.enquiry_id || null,
      customer_name: form.customer_name,
      quote_date: form.quote_date || new Date().toISOString().slice(0, 10),
      valid_until: form.valid_until || null,
      quote_amount: calc.taxableTotal,
      tax_percent: parseFloat(form.tax_percent) || 18,
      total_amount: calc.grandTotal,
      notes: JSON.stringify(metadata),
      sent_on: form.sent_on || null,
      status: form.status || "Draft",
      conversion_type: form.conversion_type || "Not Converted",
      converted_ref_no: form.converted_ref_no || null,
      converted_on: form.converted_on || null,
    };

    let res = form.id
      ? await (supabase as any).from("sales_quotes").update(payload).eq("id", form.id)
      : await (supabase as any).from("sales_quotes").insert([payload]);

    if (!form.id && res.error && (res.error.code === "23505" || String(res.error.message || "").includes("sales_quotes_quote_no_key"))) {
      const { data: allQuotes } = await (supabase as any).from("sales_quotes").select("quote_no, enquiry_id");
      const freshQuotes = allQuotes || data || [];
      const existingForEnq = form.enquiry_id ? freshQuotes.find((q: any) => q.enquiry_id === form.enquiry_id) : null;
      const isRevision = getQuoteRevNo(form.quote_no) > 0;
      const fallbackNo = isRevision
        ? getNextRevisionForQuote(form.quote_no, freshQuotes)
        : existingForEnq
          ? getNextRevisionForQuote(existingForEnq.quote_no, freshQuotes)
          : getNextQuoteNumber(freshQuotes);
      res = await (supabase as any).from("sales_quotes").insert([{ ...payload, quote_no: fallbackNo }]);
    }

    if (res.error) return toast.error(res.error.message);
    toast.success(form.id ? "Quotation updated successfully" : "Quotation created successfully");
    setOpen(false);
    qc.invalidateQueries({ queryKey: ["sales_quotes"] });
    qc.invalidateQueries({ queryKey: ["sales_quotes_for_sales_orders"] });
  }

  async function handleDownloadPDF(quoteRow: any) {
    const isExFactory = quoteRow.quotation_type === "EX_FACTORY";
    const isTurnkey = quoteRow.quotation_type === "INCLUDING_ERECTION";
    const isProject = quoteRow.requirement_type === "Project";

    const isTank = !isProject && ((quoteRow.product_category === "Water Tank") || (quoteRow.unit || "").toLowerCase().includes("litre"));
    const capLitres = isTank ? Number(quoteRow.capacity_litres || 10500) : undefined;
    const rateNum = Number(quoteRow.unit_rate || 15.82);
    const qtyNum = Number(quoteRow.qty || 1);
    const exFact = Number(quoteRow.ex_factory_amount || (capLitres ? qtyNum * capLitres * rateNum : qtyNum * rateNum));

    const computedItemsList = (quoteRow.items_requested && quoteRow.items_requested.length > 0)
      ? quoteRow.items_requested
      : (quoteRow.items && quoteRow.items.length > 0)
        ? quoteRow.items.map((it: any) => {
            const itemTank = it.product_category === "Water Tank" || (it.unit || "").toLowerCase().includes("litre");
            const itemCap = parseFloat(String(it.capacity_litres)) || 0;
            const q = Math.max(1, parseFloat(String(it.qty)) || 1);
            const r = parseFloat(String(it.unit_rate)) || 0;
            const taxable = itemTank && itemCap > 0 ? q * itemCap * r : q * r;
            return {
              product_name: it.product_name || `Precast ${it.product_category}`,
              category: mapSalesCategoryToLibraryCategory(it.product_category),
              tank_capacity: itemTank && itemCap > 0 ? `${itemCap / 1000} KL` : undefined,
              capacity_litres: itemTank && itemCap > 0 ? itemCap : undefined,
              description: `${it.product_name || 'Precast Element'}\nDimensions: ${it.dimensions || 'Standard'}${itemTank && itemCap > 0 ? `\nCapacity: ${itemCap.toLocaleString("en-IN")} Litres` : ''}`,
              hsn_sac: it.hsn_sac || "68109100",
              qty: q,
              unit: it.unit || (itemTank ? "Litres" : "unit"),
              dimensions: it.dimensions,
              rate_per_unit: r,
              taxable_amount: taxable,
            };
          })
        : [
            {
              product_name: isProject ? (quoteRow.project_title || quoteRow.product_name || "Precast Project Scope") : (quoteRow.product_name || `${quoteRow.product_category} Precast Element`),
              category: isProject ? "Custom" : mapSalesCategoryToLibraryCategory(quoteRow.product_category || "Water Tank"),
              tank_capacity: isTank ? `${(capLitres || 10500) / 1000} KL` : undefined,
              capacity_litres: capLitres,
              description: isProject
                ? `${quoteRow.project_title || quoteRow.product_name || "Precast Project Scope"}\nScope: ${quoteRow.dimensions || "Bespoke Structural Elements"}`
                : `${quoteRow.product_name || "Precast Element"}\nDimensions: ${quoteRow.dimensions || "Standard Specifications"}`,
              hsn_sac: "68109100",
              qty: qtyNum,
              unit: quoteRow.unit || (isTank ? "Litres" : (isProject ? "Lump Sum" : "unit")),
              dimensions: quoteRow.dimensions,
              rate_per_unit: rateNum,
              taxable_amount: exFact,
            },
          ];

    const pdfEnquiryObj: any = {
      enquiry_no: quoteRow.enquiry_id ? `ENQ-${quoteRow.quote_no.replace("QUO/", "").replace("/1", "")}` : quoteRow.quote_no,
      quote_no: quoteRow.quote_no,
      enquiry_date: quoteRow.quote_date,
      customer_name: quoteRow.customer_name,
      contact_person: quoteRow.contact_person || "Valued Client",
      contact_salutation: "Mr.",
      mobile: quoteRow.phone || "",
      email: quoteRow.email || "",
      city: quoteRow.location || "Chennai",
      state: "Tamil Nadu",
      address_line1: quoteRow.address_line1 || quoteRow.location || "Site Location",
      address_line2: quoteRow.address_line2 || "",
      project_name: quoteRow.project_title || `${quoteRow.product_category || "Precast"} Project`,
      quotation_type: quoteRow.quotation_type || "EX_FACTORY",
      terms_validity: quoteRow.terms_validity || (quoteRow.valid_until ? `Valid until ${quoteRow.valid_until}` : "21 Working Days"),
      terms_delivery: quoteRow.terms_delivery || getDeliveryTermsForQuotationType(quoteRow.quotation_type || "EX_FACTORY"),
      special_notes: quoteRow.special_notes || (typeof quoteRow.notes === "string" && !quoteRow.notes.trim().startsWith("{") ? quoteRow.notes : "") || "",
      payment_terms_advance: quoteRow.payment_terms_advance || "a.  75% advance along with work order.",
      payment_terms_balance: quoteRow.payment_terms_balance || "b.  Balance 25% amount to be released on the readiness of goods.",
      material_concrete_grade: quoteRow.material_concrete_grade || "Concrete – M40 to M60 Grade (High durability watertight mix)",
      material_steel_grade: quoteRow.material_steel_grade || "Steel – Fe500 / Fe550 Grade thermo-mechanically treated rebar",
      rates_all_inclusive: quoteRow.rates_all_inclusive === true,
      rate_inclusion_note: quoteRow.rate_inclusion_note || "",
      transport_desc: quoteRow.transport_desc || "",
      transport_charges: isExFactory ? 0 : Number(quoteRow.transport_cost || 0),
      transport_km_range: isExFactory ? 0 : Number(quoteRow.transport_km_range || 0),
      transport_vehicle_count: isExFactory ? 0 : Number(quoteRow.transport_vehicle_count || 1),
      transport_rate_per_km: Number(quoteRow.transport_rate_per_km || 0),
      erection_crane_cost: isTurnkey ? Number(quoteRow.erection_crane_cost || 0) : 0,
      erection_manpower_cost: isTurnkey ? Number(quoteRow.erection_manpower_cost || 0) : 0,
      erection_other_cost: isTurnkey ? Number(quoteRow.erection_other_cost || 0) : 0,
      erection_charges: isTurnkey ? Number(quoteRow.erection_cost || 0) : 0,
      items_requested: computedItemsList,
      scope_of_work: (quoteRow.scope_of_work && quoteRow.scope_of_work.length > 0)
        ? quoteRow.scope_of_work
        : getScopeOfWorkForQuotationType(quoteRow.quotation_type || "EX_FACTORY"),
    };

    const toastId = toast.loading("Generating Quotation PDF...");
    try {
      await generateCustomerEnquiryPDF(pdfEnquiryObj);
      toast.success(`Quotation PDF downloaded for ${quoteRow.quote_no}`, { id: toastId });
    } catch (err: any) {
      toast.error(`PDF generation failed: ${err.message}`, { id: toastId });
    }
  }

  async function markSent(row: any) {
    const today = new Date().toISOString().slice(0, 10);
    const { error } = await (supabase as any).from("sales_quotes").update({ sent_on: today, status: "Sent" }).eq("id", row.id);
    if (error) return toast.error(error.message);
    toast.success(`Quote ${row.quote_no} marked as sent`);
    qc.invalidateQueries({ queryKey: ["sales_quotes"] });
    qc.invalidateQueries({ queryKey: ["sales_quotes_for_sales_orders"] });
  }

  async function remove(row: any) {
    if (!confirm(`Delete quote ${row.quote_no}?`)) return;
    const { error } = await (supabase as any).from("sales_quotes").delete().eq("id", row.id);
    if (error) return toast.error(error.message);
    toast.success("Quote deleted");
    qc.invalidateQueries({ queryKey: ["sales_quotes"] });
    qc.invalidateQueries({ queryKey: ["sales_quotes_for_sales_orders"] });
  }

  return (
    <div>
      <PageHeader title="Sales — Quotations" />
      <div className="p-6 space-y-5">
        <div className="grid md:grid-cols-4 gap-3">
          <StatCard label="Total Quotes" value={totals.count} accent="accent" />
          <StatCard label="Sent Quotes" value={totals.sent} />
          <StatCard label="Converted to Order" value={totals.converted} accent="green" />
          <StatCard label="Total Pipeline Quoted" value={fmtExactINR(totals.value)} />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input className="pl-9" placeholder="Search quote no, customer, product, order ref..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>

          <Select value={scopeFilter} onValueChange={setScopeFilter}>
            <SelectTrigger className="w-52"><SelectValue placeholder="All Delivery Scopes" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Delivery Scopes</SelectItem>
              <SelectItem value="EX_FACTORY">Ex-Factory Cost</SelectItem>
              <SelectItem value="SUPPLY_TO_SITE">Supply to Site (Delivered)</SelectItem>
              <SelectItem value="INCLUDING_ERECTION">Including Erection (Turnkey)</SelectItem>
            </SelectContent>
          </Select>

          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>

          <Button onClick={openNew} className="gap-2 bg-primary text-primary-foreground shadow-sm">
            <Plus className="h-4 w-4" /> New Quote
          </Button>
        </div>

        <div className="border border-border rounded-lg bg-card overflow-x-auto shadow-sm">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead>Quote #</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Company / Client & Contact</TableHead>
                <TableHead>Scope / Product</TableHead>
                <TableHead>Delivery Scope</TableHead>
                <TableHead className="text-right">Ex-Factory</TableHead>
                <TableHead className="text-right">Transport / Erection</TableHead>
                <TableHead className="text-right font-bold">Total (incl. 18% Tax)</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && <TableRow><TableCell colSpan={10} className="text-center py-8 text-muted-foreground">Loading quotations...</TableCell></TableRow>}
              {!isLoading && rows.length === 0 && <TableRow><TableCell colSpan={10} className="text-center py-8 text-muted-foreground">No quotations found. Click "New Quote" to create one.</TableCell></TableRow>}
              {(() => {
                const grouped = new Map<string, { latest: any; count: number; maxRev: number }>();
                for (const r of rows) {
                  const base = getBaseQuoteNo(r.quote_no || "");
                  const rev = getQuoteRevNo(r.quote_no || "");
                  const existing = grouped.get(base);
                  if (!existing) {
                    grouped.set(base, { latest: r, count: 1, maxRev: rev });
                  } else {
                    existing.count += 1;
                    if (rev > existing.maxRev) {
                      existing.latest = r;
                      existing.maxRev = rev;
                    }
                  }
                }
                return Array.from(grouped.values()).map(({ latest: r, count }) => {
                  const scope = (r.quotation_type as QuotationScopeType) || "EX_FACTORY";
                  const exFact = Number(r.ex_factory_amount || r.quote_amount || 0);
                  const addOns = scope === "EX_FACTORY" ? 0 : Number(r.transport_cost || 0) + Number(r.erection_cost || 0);
                  const isProject = r.requirement_type === "Project";
                  return (
                    <TableRow key={r.id} className="hover:bg-muted/30 transition-colors">
                      <TableCell>
                        <button
                          type="button"
                          onClick={() => openPreviewForRow(r)}
                          className="font-mono font-bold text-primary hover:underline hover:text-primary/80 transition-colors cursor-pointer text-left block"
                          title="Click to view and download Quotation PDF"
                        >
                          {r.quote_no}
                        </button>
                        {count > 1 && (
                          <button
                            type="button"
                            onClick={() => setRevisionHistoryBaseNo(getBaseQuoteNo(r.quote_no || ""))}
                            className="mt-0.5 inline-flex items-center gap-1 rounded bg-blue-500/10 px-1.5 py-0.5 text-[10px] font-sans font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-500/20"
                          >
                            {count} Revisions
                          </button>
                        )}
                      </TableCell>
                    <TableCell className="mono text-xs text-muted-foreground">{r.quote_date}</TableCell>
                    <TableCell>
                      <div className="font-semibold text-foreground">{r.customer_name}</div>
                      {r.contact_person && <div className="text-xs font-medium text-foreground/85">Attn: {r.contact_person}</div>}
                      <div className="text-[11px] text-muted-foreground">{[r.phone, r.email, r.location].filter(Boolean).join(" • ")}</div>
                    </TableCell>
                    <TableCell>
                      {isProject ? (
                        <div>
                          <div className="flex items-center gap-1.5 font-medium text-xs text-purple-700 dark:text-purple-300">
                            <Building2 className="h-3.5 w-3.5 shrink-0" />
                            <span>{r.project_title || r.product_name || "Project Scope"}</span>
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {r.qty || 1} {r.unit || "Lump Sum"} • Project Scope
                          </div>
                        </div>
                      ) : (
                        <div>
                          <div className="flex items-center gap-1.5 font-medium text-xs text-foreground">
                            <Package className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                            <span>{r.product_name || r.product_category || "Precast Element"}</span>
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {r.qty || 1} {r.unit || "unit"} • {r.product_category || "Water Tank"}
                          </div>
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      {scope === "EX_FACTORY" && (
                        <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300">
                          Ex-Factory
                        </Badge>
                      )}
                      {scope === "SUPPLY_TO_SITE" && (
                        <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300">
                          Supply to Site{r.transport_desc ? ` (${r.transport_desc})` : r.transport_km_range ? ` (${r.transport_km_range} km)` : ""}
                        </Badge>
                      )}
                      {scope === "INCLUDING_ERECTION" && (
                        <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300">
                          Turnkey Erection
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular font-medium">{fmtExactINR(exFact)}</TableCell>
                    <TableCell className="text-right tabular text-xs">
                      {addOns > 0 ? (
                        <span className="text-amber-600 dark:text-amber-400 font-medium">+{fmtExactINR(addOns)}</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular font-bold text-primary">{fmtExactINR(r.total_amount)}</TableCell>
                    <TableCell><StatusBadge status={r.status} /></TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        {/* Rate Analysis breakdown */}
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 w-8 p-0 text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950"
                          onClick={() => {
                            const isTank = r.product_category === "Water Tank";
                            const cap = isTank ? Number(r.capacity_litres || 0) : 0;
                            const targetUrl = `/configurator?product=${isTank ? "tank" : "wall"}&step=rates&quote_id=${encodeURIComponent(r.id)}${r.enquiry_id ? `&enquiry_id=${encodeURIComponent(r.enquiry_id)}` : ""}${cap > 0 ? `&capacity=${cap}` : ""}`;
                            window.location.href = targetUrl;
                          }}
                          title="View Rate Analysis in Configurator"
                        >
                          <Calculator className="h-4 w-4" />
                        </Button>

                        {/* Revision History */}
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 w-8 p-0 text-blue-600 hover:text-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950"
                          onClick={() => setRevisionHistoryBaseNo(getBaseQuoteNo(r.quote_no || ""))}
                          title="View All Revisions"
                        >
                          <History className="h-3.5 w-3.5" />
                        </Button>

                        {/* Revise Quotation */}
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 w-8 p-0 text-amber-600 hover:text-amber-800 hover:bg-amber-50 dark:hover:bg-amber-950"
                          onClick={() => openReviseQuote(r)}
                          title="Revise Quotation (Create Revision)"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </Button>

                        <Button size="sm" variant="ghost" className="h-8 w-8 p-0 text-destructive" onClick={() => remove(r)} title="Delete Quote">
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                  );
                });
              })()}
            </TableBody>
          </Table>
        </div>

        {/* Quotation Dialog */}
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-xl flex flex-wrap items-center justify-between gap-2 pr-6">
                <span>{form.id ? `Edit Quotation — ${form.quote_no}` : "New Precast Quotation"}</span>
                <div className="flex items-center gap-2">
                  {(searchParams?.from_configurator || form.enquiry_id) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const isTankQuote =
                          form.product_category === "Water Tank" ||
                          form.items?.some((it) => it.product_category === "Water Tank");
                        const targetUrl = `/configurator?product=${isTankQuote ? "tank" : "wall"}&step=rates${form.id ? `&quote_id=${encodeURIComponent(form.id)}` : ""}${form.enquiry_id ? `&enquiry_id=${encodeURIComponent(form.enquiry_id)}` : ""}`;
                        setOpen(false);
                        window.location.href = targetUrl;
                      }}
                      className="h-7 px-2.5 text-xs font-semibold gap-1 border-primary/35 text-primary hover:bg-primary/10 cursor-pointer"
                    >
                      ← Back to Rate Analysis
                    </Button>
                  )}
                  {form.enquiry_id && (
                    <Badge variant="outline" className="text-xs bg-primary/10 text-primary border-primary/20">
                      Against Enquiry
                    </Badge>
                  )}
                </div>
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-6 pt-2">
              {/* Saved Rate Analysis & Fixed Margin Summary */}
              {(form as any).rate_analysis_data && (() => {
                const ra: any = (form as any).rate_analysis_data;
                const prodPerL = Number(ra.productionRatePerLtr || ra.baseRatePerLtr || 0);
                const marginPerL = Number(ra.marginPerLtr ?? ra.marginRatePerLtr ?? 0);
                const exFactoryPerL = Number(
                  ra.exFactoryRatePerLtr ||
                    (!ra.ratesAllInclusive && ra.quoteBasicRate) ||
                    Math.round((prodPerL + marginPerL) * 100) / 100 ||
                    0,
                );
                const supplyPerL = Number(ra.supplyToSiteRatePerLtr || 0);
                const erectionPerL = Number(ra.erectionRatePerLtr || 0);
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
                    <div className="flex flex-wrap items-center gap-3 font-mono">
                      <span className="font-sans font-semibold text-foreground">Rate Analysis:</span>
                      {prodPerL > 0 && <span>Prod: <strong>₹{prodPerL.toFixed(2)}/L</strong></span>}
                      <span>Margin: <strong>₹{marginPerL.toFixed(2)}/L</strong></span>
                      {exFactoryPerL > 0 && <span>Ex-Factory: <strong>₹{exFactoryPerL.toFixed(2)}/L</strong></span>}
                      {supplyPerL > 0 && <span>Supply: <strong>+₹{supplyPerL.toFixed(2)}/L</strong></span>}
                      {erectionPerL > 0 && <span>Erection: <strong>+₹{erectionPerL.toFixed(2)}/L</strong></span>}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-6 text-[11px] px-2"
                      onClick={() => {
                        const isTankQuote =
                          form.product_category === "Water Tank" ||
                          form.items?.some((it) => it.product_category === "Water Tank");
                        const targetUrl = `/configurator?product=${isTankQuote ? "tank" : "wall"}&step=rates${form.id ? `&quote_id=${encodeURIComponent(form.id)}` : ""}${form.enquiry_id ? `&enquiry_id=${encodeURIComponent(form.enquiry_id)}` : ""}`;
                        setOpen(false);
                        window.location.href = targetUrl;
                      }}
                    >
                      <Calculator className="h-3 w-3 mr-1" /> View in Configurator
                    </Button>
                  </div>
                );
              })()}

              {/* Topography Survey & Material Workout Linked Banner */}
              {linkedSurvey && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3">
                  <div className="flex items-center gap-2.5">
                    <div className="grid size-8 place-items-center rounded-md bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold text-sm shrink-0">
                      📐
                    </div>
                    <div>
                      <div className="font-bold text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                        Topography Survey Workout Applied ({linkedSurvey.total_length_m}m Run · {linkedSurvey.total_bays} Bays)
                        <Badge variant="outline" className="text-[10px] bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-400">
                          Exact Engineering Quantities
                        </Badge>
                      </div>
                      <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-mono mt-0.5">
                        Concrete: {linkedSurvey.material_workout?.concrete_m3} m³ · Steel Rebar: {linkedSurvey.material_workout?.steel_kg} kg · Dead Weight: {linkedSurvey.material_workout?.weight_tonnes} t · Est. Cost: ₹{linkedSurvey.material_workout?.estimated_cost_inr?.toLocaleString("en-IN")}
                      </div>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs border-emerald-600/40 text-emerald-700 hover:bg-emerald-500/20 cursor-pointer"
                    onClick={() => window.open(`/configurator?product=wall&enquiry_id=${form.enquiry_id}`, "_blank")}
                  >
                    Open in Configurator ↗
                  </Button>
                </div>
              )}

              {/* Step 1: Linked Enquiry & Company / Client Details */}
              <div className="bg-muted/40 p-4 rounded-lg border border-border space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-primary" /> 1. Linked Enquiry & Company / Client Details
                  </span>
                  {form.enquiry_id ? (
                    <Badge variant="secondary" className="bg-primary/10 text-primary text-xs">
                      Linked to Enquiry: {enquiries.find((e: any) => e.id === form.enquiry_id)?.enquiry_no || linkedSurvey?.enquiry_no || form.enquiry_id}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-xs text-muted-foreground">
                      Direct Quotation
                    </Badge>
                  )}
                </div>

                <div className="grid md:grid-cols-4 gap-3.5">
                  <div>
                    <Label className="text-xs font-semibold">Quote #</Label>
                    <Input
                      readOnly
                      value={form.quote_no}
                      className="mt-1 font-mono font-bold bg-muted/40 text-foreground cursor-not-allowed border-border/80 select-none"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <Label className="text-xs font-semibold">Against Enquiry (Select Saved Enquiry or Direct)</Label>
                    <Select value={form.enquiry_id || "none"} onValueChange={handleEnquiryChange}>
                      <SelectTrigger className="mt-1 bg-background font-medium">
                        <SelectValue placeholder="Select enquiry to link" />
                      </SelectTrigger>
                      <SelectContent className="max-h-72 max-w-2xl">
                        <SelectItem value="none">-- No linked enquiry (Direct Quote) --</SelectItem>
                        {/* Guarantee the active form.enquiry_id is selectable even before background query resolves */}
                        {form.enquiry_id && !enquiries.some((e: any) => e.id === form.enquiry_id) && (
                          <SelectItem key={form.enquiry_id} value={form.enquiry_id} className="truncate font-semibold text-primary">
                            {(linkedSurvey?.enquiry_no || form.enquiry_id)} — {form.customer_name || "Client"} ({form.product_category || "Compound Wall"})
                          </SelectItem>
                        )}
                        {enquiries.map((e: any) => (
                          <SelectItem key={e.id} value={e.id} className="truncate">
                            {formatEnquirySelectLabel(e)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs font-semibold">Quote Date</Label>
                    <Input type="date" value={form.quote_date} onChange={(e) => setForm({ ...form, quote_date: e.target.value })} className="mt-1" />
                  </div>

                  <div className="md:col-span-2">
                    <Label className="text-xs font-semibold">Company / Client Name *</Label>
                    <Input value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} className="mt-1 font-medium" />
                  </div>
                  <div>
                    <Label className="text-xs font-semibold">Contact Person</Label>
                    <Input value={form.contact_person} onChange={(e) => setForm({ ...form, contact_person: e.target.value })} className="mt-1" />
                  </div>
                  <div>
                    <Label className="text-xs font-semibold">Phone / Mobile</Label>
                    <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mt-1" />
                  </div>

                  <div>
                    <Label className="text-xs font-semibold">Email</Label>
                    <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1" />
                  </div>
                  <div className="md:col-span-2">
                    <Label className="text-xs font-semibold">Site Location / City</Label>
                    <Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="mt-1" />
                  </div>
                  <div>
                    <Label className="text-xs font-semibold">Valid Until</Label>
                    <Input type="date" value={form.valid_until} onChange={(e) => setForm({ ...form, valid_until: e.target.value })} className="mt-1" />
                  </div>
                </div>
              </div>

              {/* Step 2: Scope & Requirement Specification (Products vs Project) */}
              <div className="bg-muted/40 p-4 rounded-lg border border-border space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Package className="h-3.5 w-3.5 text-blue-600" /> 2. Scope & Requirement Specification
                  </span>
                  <div className="flex items-center gap-2">
                    <Label className="text-xs font-semibold text-muted-foreground">Requirement For:</Label>
                    <Select
                      value={form.requirement_type}
                      onValueChange={(v: "Products" | "Project") => {
                        let updatedRate = form.unit_rate;
                        let updatedDims = form.dimensions;
                        if (v === "Project") {
                          const firstIt = form.items[0];
                          const isTank = form.product_category === "Water Tank" || firstIt?.product_category === "Water Tank";
                          const cap = isTank ? (parseFloat(String(firstIt?.capacity_litres || form.capacity_litres)) || 0) : 1;
                          const q = Math.max(1, parseFloat(String(firstIt?.qty || form.qty)) || 1);
                          const r = parseFloat(String(firstIt?.unit_rate || form.unit_rate)) || 0;
                          const totalVal = isTank && cap > 0 ? q * cap * r : q * r;
                          if (totalVal > 0) updatedRate = String(Math.round(totalVal));
                          if (firstIt?.dimensions && (!form.dimensions || form.dimensions === "Standard Dimensions")) {
                            updatedDims = firstIt.dimensions;
                          }
                        } else if (form.requirement_type === "Project") {
                          const firstIt = form.items[0];
                          const isTank = form.product_category === "Water Tank" || firstIt?.product_category === "Water Tank";
                          const cap = isTank ? (parseFloat(String(firstIt?.capacity_litres || form.capacity_litres)) || 0) : 1;
                          const totalVal = parseFloat(form.unit_rate) || 0;
                          if (isTank && cap > 0 && totalVal > 0) {
                            updatedRate = String(Number((totalVal / cap).toFixed(2)));
                          }
                        }
                        setForm({
                          ...form,
                          requirement_type: v,
                          unit: v === "Project" ? "Lump Sum" : (form.product_category === "Water Tank" ? "Litres" : "unit"),
                          unit_rate: updatedRate,
                          dimensions: updatedDims,
                        });
                      }}
                    >
                      <SelectTrigger className="h-8 px-2.5 text-xs bg-background font-semibold w-36">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Products">
                          <div className="flex items-center gap-1.5">
                            <Package className="h-3.5 w-3.5 text-blue-600" />
                            <span>Products</span>
                          </div>
                        </SelectItem>
                        <SelectItem value="Project">
                          <div className="flex items-center gap-1.5">
                            <Building2 className="h-3.5 w-3.5 text-purple-600" />
                            <span>Project</span>
                          </div>
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {form.requirement_type === "Products" ? (
                  <div className="space-y-4">
                    {form.items.map((item, index) => {
                      const isItemTank = item.product_category === "Water Tank" || (item.unit || "").toLowerCase().includes("litre");
                      const capNum = parseFloat(String(item.capacity_litres)) || 0;
                      const qNum = Math.max(1, parseFloat(String(item.qty)) || 1);
                      const rNum = parseFloat(String(item.unit_rate)) || 0;
                      const lineTotal = isItemTank && capNum > 0 ? qNum * capNum * rNum : qNum * rNum;

                      return (
                        <div
                          key={item.id || index}
                          className="bg-background/90 p-4 rounded-lg border border-border space-y-3 relative shadow-xs"
                        >
                          <div className="flex items-center justify-between pb-1 border-b border-border/60">
                            <div className="flex items-center gap-2">
                              <Badge variant="secondary" className="bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-300 font-bold text-xs">
                                Product #{index + 1}
                              </Badge>
                              <span className="font-semibold text-xs text-foreground">
                                {item.product_name || item.product_category || "Select Product"}
                              </span>
                              {item.is_custom_product && (
                                <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 text-[10.5px]">
                                  ⚡ Custom Product
                                </Badge>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              {lineTotal > 0 && (
                                <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800">
                                  Taxable: {fmtExactINR(lineTotal)}
                                </span>
                              )}
                              {form.items.length > 1 && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 w-7 p-0 text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/50"
                                  onClick={() => removeItem(index)}
                                  title="Remove this product item"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          </div>

                          <div className="grid md:grid-cols-3 gap-3.5">
                            <div>
                              <Label className="text-xs font-semibold">Product Category</Label>
                              <Select
                                value={item.product_category}
                                onValueChange={(v: SalesProductCategory) => handleItemCategoryChange(index, v)}
                              >
                                <SelectTrigger className="mt-1 bg-background font-semibold text-blue-600 dark:text-blue-400">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {SALES_PRODUCT_CATEGORIES.map((c) => (
                                    <SelectItem key={c} value={c}>
                                      {c}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>

                            <div className="md:col-span-2">
                              <Label className="text-xs font-semibold">Select Saved Product from Library OR Custom Product</Label>
                              <Select
                                value={item.selected_product_id || (item.is_custom_product ? "CUSTOM" : "NONE")}
                                onValueChange={(v) => handleItemProductSelect(index, v)}
                              >
                                <SelectTrigger className="mt-1 bg-background font-semibold text-primary">
                                  <SelectValue placeholder="— Select Product from Library —" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="NONE" className="text-muted-foreground">— Select Product from Library —</SelectItem>
                                  {libraryProducts
                                    .filter((p) => p.category === mapSalesCategoryToLibraryCategory(item.product_category))
                                    .map((p) => (
                                      <SelectItem key={p.id} value={p.id}>
                                        {p.name} — {p.specs?.dimensions || p.dimensions} (Ex-Factory: ₹{p.price}/{p.unit})
                                      </SelectItem>
                                    ))}
                                  <SelectItem value="CUSTOM" className="font-semibold text-amber-600 dark:text-amber-400">
                                    ⚡ + Custom Product (Enter Custom Specs & Dimensions)
                                  </SelectItem>
                                </SelectContent>
                              </Select>
                            </div>

                            <div>
                              <Label className="text-xs font-semibold">Product / Model Name</Label>
                              <Input
                                value={item.product_name}
                                onChange={(e) => updateItemField(index, "product_name", e.target.value)}
                                className="mt-1"
                                placeholder="e.g. 10.5 KL Precast Water Tank"
                              />
                            </div>
                            <div>
                              <Label className="text-xs font-semibold">Dimensions / Size</Label>
                              <Input
                                value={item.dimensions}
                                onChange={(e) => updateItemField(index, "dimensions", e.target.value)}
                                className="mt-1"
                                placeholder="e.g. 3.0m x 1.8m x 2.0m"
                              />
                            </div>
                            <div>
                              <Label className="text-xs font-semibold">UOM / Unit</Label>
                              <Input
                                value={item.unit}
                                onChange={(e) => updateItemField(index, "unit", e.target.value)}
                                className="mt-1"
                                placeholder="Litres / unit / meter"
                              />
                            </div>

                            {item.product_category === "Water Tank" && (
                              <div>
                                <Label className="text-xs font-semibold">Water Tank Capacity (Litres)</Label>
                                <Input
                                  type="number"
                                  value={item.capacity_litres}
                                  onChange={(e) => updateItemField(index, "capacity_litres", e.target.value)}
                                  className="mt-1"
                                  placeholder="e.g. 10500"
                                />
                              </div>
                            )}
                            <div>
                              <Label className="text-xs font-semibold">Quantity</Label>
                              <Input
                                type="number"
                                min="1"
                                value={item.qty}
                                onChange={(e) => updateItemField(index, "qty", e.target.value)}
                                className="mt-1 font-semibold"
                              />
                            </div>
                            <div>
                              <div className="flex items-center justify-between">
                                <Label className="text-xs font-semibold">
                                  Ex-Factory Unit Price (₹ / {item.product_category === "Water Tank" ? "Litre" : item.unit || "unit"})
                                </Label>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-6 px-1.5 text-xs text-primary hover:text-primary/80 hover:bg-primary/10 gap-1"
                                  onClick={() => {
                                    const isTank = item.product_category === "Water Tank";
                                    const cap = isTank ? Number(item.capacity_litres || 0) : 0;
                                    const targetUrl = `/configurator?product=${isTank ? "tank" : "wall"}&step=rates${form.id ? `&quote_id=${encodeURIComponent(form.id)}` : ""}${form.enquiry_id ? `&enquiry_id=${encodeURIComponent(form.enquiry_id)}` : ""}${cap > 0 ? `&capacity=${cap}` : ""}`;
                                    setOpen(false);
                                    window.location.href = targetUrl;
                                  }}
                                  title="View Rate Analysis in Configurator"
                                >
                                  <Eye className="h-3.5 w-3.5" /> Rate Analysis
                                </Button>
                              </div>
                              <Input
                                type="number"
                                step="0.01"
                                value={item.unit_rate}
                                onChange={(e) => updateItemField(index, "unit_rate", e.target.value)}
                                className="mt-1 font-mono font-bold text-primary"
                                placeholder="0.00"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={addNewItem}
                      className="w-full border-dashed border-primary/40 text-primary hover:bg-primary/5 hover:border-primary py-2.5 flex items-center justify-center gap-2 font-semibold text-xs"
                    >
                      <Plus className="h-4 w-4" /> + Add Another Product (e.g. Drains, Ducts, Another Tank, Chamber, Wall, Custom Product)
                    </Button>
                  </div>
                ) : (
                  /* Project Scope Form */
                  <div className="space-y-3">
                    <div className="grid md:grid-cols-3 gap-4">
                      <div className="md:col-span-2">
                        <Label className="text-xs font-semibold">Project Title / Scope Name</Label>
                        <Input
                          value={form.project_title || form.product_name}
                          onChange={(e) => setForm({ ...form, project_title: e.target.value, product_name: e.target.value })}
                          className="mt-1 font-medium"
                        />
                      </div>
                      <div>
                        <Label className="text-xs font-semibold">Pricing Mode / UOM</Label>
                        <Input
                          value={form.unit}
                          onChange={(e) => setForm({ ...form, unit: e.target.value })}
                          className="mt-1 font-medium"
                        />
                      </div>
                      <div>
                        <Label className="text-xs font-semibold">Quantity / Scope Units</Label>
                        <Input
                          type="number"
                          min="1"
                          value={form.qty}
                          onChange={(e) => setForm({ ...form, qty: e.target.value })}
                          className="mt-1 font-semibold"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <Label className="text-xs font-semibold">Base Supply / Ex-Factory Rate (₹ / {form.unit || "unit"})</Label>
                        <Input
                          type="number"
                          step="0.01"
                          value={form.unit_rate}
                          onChange={(e) => setForm({ ...form, unit_rate: e.target.value })}
                          className="mt-1 font-mono font-bold text-primary"
                        />
                      </div>
                      <div className="md:col-span-3">
                        <Label className="text-xs font-semibold">Specifications / Technical Scope Notes</Label>
                        <Input
                          value={form.dimensions}
                          onChange={(e) => setForm({ ...form, dimensions: e.target.value })}
                          className="mt-1"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Step 3: 3-Tier Delivery Scope Mode Selector */}
              <div className="space-y-4">
                {(() => {
                  const raData: any = (form as any).rate_analysis_data;
                  const isFromConfigurator = Boolean(raData);
                  const supplyFromRa = Number(raData?.supplyToSiteRatePerLtr || 0);
                  const erectionFromRa = Number(raData?.erectionRatePerLtr || 0);
                  const hasSupplyHighlight = supplyFromRa > 0;
                  const hasErectionHighlight = erectionFromRa > 0;
                  const showExFactoryRow = true;
                  const showSupplyRow = hasSupplyHighlight || form.quotation_type === "SUPPLY_TO_SITE" || form.quotation_type === "INCLUDING_ERECTION";
                  const showErectionRow = hasErectionHighlight || form.quotation_type === "INCLUDING_ERECTION";
                  const raCap =
                    form.requirement_type === "Project"
                      ? Math.max(1, parseFloat(form.qty) || 1)
                      : form.items.reduce((sum, it) => {
                          const isTank = it.product_category === "Water Tank" || (it.unit || "").toLowerCase().includes("litre");
                          const cap = isTank ? Math.max(1, parseFloat(String(it.capacity_litres)) || 1) : 1;
                          const q = Math.max(1, parseFloat(String(it.qty)) || 1);
                          return sum + cap * q;
                        }, 0) || Number(raData?.capacityOfTank || 1);
                  // Exact Configurator workout totals (same as the financial summary), not rate × litres
                  void raCap;
                  const previewSupplyCost = calc.ratesAllInclusive ? 0 : hasSupplyHighlight ? calc.raSupplyCost : calc.transportCost;
                  const previewErectionCost = calc.ratesAllInclusive ? 0 : hasErectionHighlight ? calc.raErectionCost : calc.erectionCost;
                  return (
                    <>
                    <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <Layers className="h-3.5 w-3.5 text-emerald-600" />{" "}
                      3. Delivery Scope (From Configurator)
                    </div>
                    <div className="rounded-lg border border-border overflow-hidden bg-card">
                      {calc.ratesAllInclusive && (
                        <div className="border-b border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                          All-inclusive rate per litre (set in the Configurator): supply to site{hasErectionHighlight ? " and erection are" : " is"} already inside the item rate, so no separate transportation / erection charges are added.
                        </div>
                      )}
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs border-collapse font-mono">
                          <thead>
                            <tr className="bg-muted/40 border-b border-border text-[10px] uppercase tracking-wider text-muted-foreground">
                              <th className="px-3 py-2 border-r border-border text-center w-14">Active</th>
                              <th className="px-3 py-2 border-r border-border text-left font-bold font-sans">Delivery Scope</th>
                              <th className="px-3 py-2 border-r border-border text-left font-bold font-sans">Details</th>
                              <th className="px-3 py-2 text-right font-bold">Total Amount (₹)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {showExFactoryRow && (
                            <tr className="bg-muted/30">
                              <td className="px-3 py-2.5 border-r border-border text-center">
                                <CheckCircle2 className="h-4 w-4 text-emerald-600 mx-auto" />
                              </td>
                              <td className="px-3 py-2.5 border-r border-border font-sans font-bold text-foreground">
                                1. Ex-Factory Cost
                              </td>
                              <td className="px-3 py-2.5 border-r border-border font-sans text-muted-foreground">
                                Plant gate
                              </td>
                              <td className="px-3 py-2.5 text-right font-bold text-blue-600 dark:text-blue-400">
                                {fmtExactINR(calc.exFactoryBase)}
                              </td>
                            </tr>
                            )}
                            {showSupplyRow && (
                            <tr className="bg-muted/30">
                              <td className="px-3 py-2.5 border-r border-border text-center">
                                <CheckCircle2 className="h-4 w-4 text-emerald-600 mx-auto" />
                              </td>
                              <td className="px-3 py-2.5 border-r border-border font-sans font-bold text-foreground">
                                2. Supply to Site (FOR)
                              </td>
                              <td className="px-3 py-2.5 border-r border-border font-sans text-muted-foreground">
                                {calc.totalTonnage.toFixed(2)} MT{Math.max(1, parseFloat(String(form.qty)) || 1) > 1 ? ` (${calc.unitWeightTonnes.toFixed(2)} MT/unit)` : ""}
                                {hasSupplyHighlight && (
                                  <span className="ml-2 inline-flex items-center gap-1 text-[11px] font-medium text-foreground">
                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                    Rate Analysis (+₹{supplyFromRa.toFixed(2)}/L)
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2.5 text-right font-bold text-foreground">
                                {fmtExactINR(calc.exFactoryBase + previewSupplyCost)}
                              </td>
                            </tr>
                            )}
                            {showErectionRow && (
                            <tr className="bg-muted/30">
                              <td className="px-3 py-2.5 border-r border-border text-center">
                                <CheckCircle2 className="h-4 w-4 text-emerald-600 mx-auto" />
                              </td>
                              <td className="px-3 py-2.5 border-r border-border font-sans font-bold text-foreground">
                                3. Including Erection (Turnkey)
                              </td>
                              <td className="px-3 py-2.5 border-r border-border font-sans text-muted-foreground">
                                {calc.craneSpecs.craneLabel}
                                {hasErectionHighlight && (
                                  <span className="ml-2 inline-flex items-center gap-1 text-[11px] font-medium text-foreground">
                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                    Rate Analysis (+₹{erectionFromRa.toFixed(2)}/L)
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2.5 text-right font-bold text-foreground">
                                {fmtExactINR(calc.exFactoryBase + previewSupplyCost + previewErectionCost)}
                              </td>
                            </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                    </>
                  );
                })()}

                {false && (<>
                {/* Sub-form for Mode 2 & 3: Transport Logistics Calculator */}
                {(form.quotation_type === "SUPPLY_TO_SITE" || form.quotation_type === "INCLUDING_ERECTION") && (() => {
                  let raCheck: any = (form as any).rate_analysis_data;
                  const supplyLockedByRa = Number(raCheck?.supplyToSiteRatePerLtr || 0) > 0;
                  // Worked out in the Configurator (Rate Analysis): show that grid read-only.
                  const raSupply: any = supplyLockedByRa ? raCheck?.supplyWorkout : null;
                  const shownMode: "PER_KM" | "FLAT_TRIP" = form.transport_rate_mode;
                  return (
                  <div className="rounded-lg border border-border overflow-hidden bg-card">
                    <div className="bg-amber-500/10 px-3 py-2 border-b border-border flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                        <Truck className="h-4 w-4 text-amber-600" /> Transportation &amp; Freight Logistics
                      </span>
                      <span className="text-xs font-mono font-bold text-amber-700 dark:text-amber-300">
                        Calculated Freight: {fmtExactINR(calc.transportCost)}
                      </span>
                    </div>

                    {supplyLockedByRa && (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                        <span>
                          {calc.ratesAllInclusive
                            ? <>Supply to Site worked out in the Configurator ({fmtExactINR(Number(raCheck?.supplyToSiteTotal) || 0)}) is included in the all-inclusive rate per litre — not charged separately.</>
                            : raSupply
                            ? <>Supply to Site worked out in the Configurator: {fmtExactINR(calc.transportCost)} (+₹{Number(raCheck.supplyToSiteRatePerLtr).toFixed(2)}/L). Change it in the Configurator.</>
                            : <>Supply to Site (+₹{Number(raCheck.supplyToSiteRatePerLtr).toFixed(2)}/L) is already included from Rate Analysis — page freight is ₹0 to prevent double-counting.</>}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const targetUrl = `/configurator?product=tank&step=rates${form.enquiry_id ? `&enquiry_id=${encodeURIComponent(form.enquiry_id)}` : ""}${Number(raCheck?.capacityOfTank) > 0 ? `&capacity=${Number(raCheck.capacityOfTank)}` : ""}`;
                            setOpen(false);
                            window.location.href = targetUrl;
                          }}
                          className="h-6 shrink-0 px-2 text-[11px] font-semibold cursor-pointer"
                        >
                          Edit in Configurator
                        </Button>
                      </div>
                    )}

                    {raSupply ? (
                      <div className="overflow-x-auto">
                        <table className="w-full table-fixed border-collapse text-xs">
                          <thead className="bg-muted/30 text-[10px] uppercase tracking-wide text-muted-foreground">
                            <tr>
                              <th className="w-12 border border-border px-2 py-1.5 text-center font-semibold">S.No</th>
                              <th className="border border-border px-2 py-1.5 text-left font-semibold">Description</th>
                              <th className="w-28 border border-border px-2 py-1.5 text-right font-semibold">Qty</th>
                              <th className="w-24 border border-border px-2 py-1.5 text-left font-semibold">Unit</th>
                              <th className="w-32 border border-border px-2 py-1.5 text-right font-semibold">Rate (₹)</th>
                              <th className="w-36 border border-border px-2 py-1.5 text-right font-semibold">Amount (₹)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(() => {
                              const wt = Number(raCheck?.totalWeightTonnes) || 0;
                              const sw = restoreSupplyWorkout(raSupply, wt);
                              const swCalc = { ...sw, enabled: true };
                              return (
                                <>
                                  {sw.lines.map((l, k) => {
                                    const q = supplyLineQty(l, sw, wt);
                                    return (
                                      <tr key={l.id}>
                                        <td className="border border-border px-2 py-1.5 text-center text-muted-foreground">{k + 1}</td>
                                        <td className="border border-border px-2 py-1.5 font-medium">{l.item || "—"}</td>
                                        <td className="border border-border px-2 py-1.5 text-right font-mono tabular-nums">
                                          {l.unit === "MT" ? q.toFixed(2) : q}
                                        </td>
                                        <td className="border border-border px-2 py-1.5 text-muted-foreground">{l.unit}</td>
                                        <td className="border border-border px-2 py-1.5 text-right font-mono tabular-nums">
                                          {Math.round(Number(l.rate) || 0).toLocaleString("en-IN")}
                                        </td>
                                        <td className="border border-border px-2 py-1.5 text-right font-mono tabular-nums">
                                          {supplyLineAmount(l, swCalc, wt).toLocaleString("en-IN")}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                  <tr className="bg-muted/30 font-semibold">
                                    <td colSpan={5} className="border border-border px-2 py-1.5 text-right">
                                      Total ({trailerCount(sw)} trailer{trailerCount(sw) > 1 ? "s" : ""} · {wt.toFixed(2)} MT)
                                    </td>
                                    <td className="border border-border px-2 py-1.5 text-right font-mono font-bold tabular-nums">
                                      {Math.round(Number(raCheck?.supplyToSiteTotal) || 0).toLocaleString("en-IN")}
                                    </td>
                                  </tr>
                                </>
                              );
                            })()}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border-collapse font-mono">
                        <thead>
                          <tr className="bg-muted/30 border-b border-border text-[10px] uppercase tracking-wider text-muted-foreground">
                            <th className="px-3 py-2 border-r border-border text-left font-bold font-sans">Head</th>
                            <th className="px-3 py-2 text-left font-bold font-sans">Value / Input</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          <tr>
                            <td className="px-3 py-2 border-r border-border font-sans font-semibold text-foreground">
                              Shipment Weight
                            </td>
                            <td className="px-3 py-2 font-bold text-foreground">
                              {raSupply && Number(raCheck?.totalWeightTonnes) > 0 ? Number(raCheck.totalWeightTonnes).toFixed(1) : calc.totalTonnage} MT
                            </td>
                          </tr>
                          <tr>
                            <td className="px-3 py-1.5 border-r border-border font-sans font-semibold text-foreground">
                              KM Range / Distance
                            </td>
                            <td className="p-1">
                              <Input
                                type="number"
                                disabled={supplyLockedByRa}
                                value={raSupply ? String(raSupply.km ?? "") : form.transport_km_range}
                                onChange={(e) => setForm({ ...form, transport_km_range: e.target.value })}
                                className="h-7 text-xs font-semibold bg-background disabled:opacity-50"
                              />
                            </td>
                          </tr>
                          <tr>
                            <td className="px-3 py-1.5 border-r border-border font-sans font-semibold text-foreground">
                              No. of Trucks / Trailers
                            </td>
                            <td className="p-1">
                              <Input
                                type="number"
                                min="1"
                                disabled={supplyLockedByRa}
                                value={raSupply ? String(raSupply.trucks ?? "") : form.transport_vehicle_count}
                                onChange={(e) => setForm({ ...form, transport_vehicle_count: e.target.value })}
                                className="h-7 text-xs font-semibold bg-background disabled:opacity-50"
                              />
                            </td>
                          </tr>
                          <tr>
                            <td className="px-3 py-1.5 border-r border-border font-sans font-semibold text-foreground">
                              Freight Mode
                            </td>
                            <td className="p-1">
                              <Select
                                disabled={supplyLockedByRa}
                                value={shownMode}
                                onValueChange={(v: "PER_KM" | "FLAT_TRIP") => setForm({ ...form, transport_rate_mode: v })}
                              >
                                <SelectTrigger className="h-7 text-xs bg-background disabled:opacity-50"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="PER_KM">Per KM per Vehicle (₹/km)</SelectItem>
                                  <SelectItem value="FLAT_TRIP">Fixed Flat per Vehicle (₹/trip)</SelectItem>
                                </SelectContent>
                              </Select>
                            </td>
                          </tr>
                          <tr>
                            <td className="px-3 py-1.5 border-r border-border font-sans font-semibold text-foreground">
                              {shownMode === "PER_KM" ? "Freight Rate (₹ / km / truck)" : "Flat Rate (₹ / truck)"}
                            </td>
                            <td className="p-1">
                              <Input
                                type="number"
                                disabled={supplyLockedByRa}
                                value={raSupply ? String(shownMode === "PER_KM" ? raSupply.ratePerKm ?? "" : raSupply.flatPerTruck ?? "") : form.transport_rate_mode === "PER_KM" ? form.transport_rate_per_km : form.transport_flat_per_vehicle}
                                onChange={(e) =>
                                  form.transport_rate_mode === "PER_KM"
                                    ? setForm({ ...form, transport_rate_per_km: e.target.value })
                                    : setForm({ ...form, transport_flat_per_vehicle: e.target.value })
                                }
                                className="h-7 text-xs font-semibold bg-background disabled:opacity-50"
                              />
                            </td>
                          </tr>
                          <tr>
                            <td className="px-3 py-1.5 border-r border-border font-sans font-semibold text-foreground">
                              Multi-Truck / Dispatch Notes
                            </td>
                            <td className="p-1">
                              <Input
                                placeholder="e.g. Truck 1: 6KL Tank | Truck 2: Precast Toilet + Wall Panels"
                                disabled={!!raSupply}
                                value={raSupply ? String(raSupply.notes || "") : (form as any).transport_notes || ""}
                                onChange={(e) => setForm({ ...form, transport_notes: e.target.value } as any)}
                                className="h-7 text-xs bg-background font-sans"
                              />
                            </td>
                          </tr>
                        </tbody>
                        <tfoot className="bg-amber-500/10 border-t-2 border-border font-bold">
                          <tr>
                            <td className="px-3 py-2 border-r border-border text-right font-sans text-foreground">
                              Calculated Freight Total:
                            </td>
                            <td className="px-3 py-2 text-right text-sm font-black text-amber-700 dark:text-amber-300">
                              {fmtExactINR(calc.transportCost)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                    )}
                  </div>
                  );
                })()}

                {/* Sub-form for Mode 3: Erection Cost Breakdown */}
                {form.quotation_type === "INCLUDING_ERECTION" && (() => {
                  let raCheck: any = (form as any).rate_analysis_data;
                  const erectionLockedByRa = Number(raCheck?.erectionRatePerLtr || 0) > 0;
                  // Worked out in the Configurator (Rate Analysis): list those lines read-only.
                  const raLines: typeof erectionLines | null =
                    erectionLockedByRa && Array.isArray(raCheck?.erectionWorkout?.lines) && raCheck.erectionWorkout.lines.length > 0
                      ? raCheck.erectionWorkout.lines.map((l: any, k: number) => ({ id: String(l.id || `ra-${k}`), item: String(l.item ?? ""), qty: String(l.qty ?? "0"), unit: String(l.unit ?? ""), rate: String(l.rate ?? "0") }))
                      : null;
                  const shownLines = raLines ?? erectionLines;
                  return (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5">
                        <HardHat className="h-4 w-4 text-emerald-600" /> Site Installation & Crane Erection Breakdown (Grid)
                      </span>
                      <div className="flex items-center gap-2 text-xs font-mono">
                        <span className="text-muted-foreground">Total: <strong className="text-foreground">{calc.totalTonnage} MT</strong></span>
                      </div>
                    </div>

                    {erectionLockedByRa && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                        <span>
                          {calc.ratesAllInclusive
                            ? <>Erection worked out in the Configurator ({fmtExactINR(Number(raCheck?.erectionTotal) || 0)}) is included in the all-inclusive rate per litre — not charged separately.</>
                            : raLines
                            ? <>Erection worked out in the Configurator: {fmtExactINR(calc.erectionCost)} (+₹{Number(raCheck.erectionRatePerLtr).toFixed(2)}/L). Change it in the Configurator.</>
                            : <>Including Erection (+₹{Number(raCheck.erectionRatePerLtr).toFixed(2)}/L) is already included from Rate Analysis — page erection is ₹0 to prevent double-counting.</>}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const targetUrl = `/configurator?product=tank&step=rates${form.enquiry_id ? `&enquiry_id=${encodeURIComponent(form.enquiry_id)}` : ""}${Number(raCheck?.capacityOfTank) > 0 ? `&capacity=${Number(raCheck.capacityOfTank)}` : ""}`;
                            setOpen(false);
                            window.location.href = targetUrl;
                          }}
                          className="h-6 shrink-0 px-2 text-[11px] font-semibold cursor-pointer"
                        >
                          Edit in Configurator
                        </Button>
                      </div>
                    )}

                    <div className="rounded-lg border border-border overflow-hidden bg-background">
                      <table className="w-full text-xs font-mono">
                        <thead className="bg-emerald-500/10 text-[10px] uppercase tracking-wider text-emerald-900 dark:text-emerald-300 border-b border-border">
                          <tr>
                            <th className="px-2 py-2 text-center w-8 border-r border-border">#</th>
                            <th className="px-3 py-2 text-left border-r border-border">Line Item (Crane / Shifts / Workers / Incidental)</th>
                            <th className="px-2 py-2 text-right w-24 border-r border-border">Qty / Shifts</th>
                            <th className="px-2 py-2 text-left w-24 border-r border-border">Unit</th>
                            <th className="px-2 py-2 text-right w-28 border-r border-border">Rate (₹)</th>
                            <th className="px-3 py-2 text-right w-28 border-r border-border">Amount (₹)</th>
                            <th className="px-2 py-2 text-center w-10">Del</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {shownLines.map((line, idx) => {
                            const amt = Math.round((Number(line.qty) || 0) * (Number(line.rate) || 0));
                            return (
                              <tr key={line.id} className="hover:bg-muted/20">
                                <td className="px-2 py-1.5 text-center text-muted-foreground border-r border-border">{idx + 1}</td>
                                <td className="p-1 border-r border-border">
                                  <Input
                                    disabled={erectionLockedByRa}
                                    value={line.item}
                                    onChange={(e) => {
                                      const next = erectionLines.map((l) => l.id === line.id ? { ...l, item: e.target.value } : l);
                                      syncErectionLinesToForm(next);
                                    }}
                                    placeholder="e.g. Crane Hire / No. of Shifts / Workers / Incidental"
                                    className="h-7 text-xs font-sans bg-background disabled:opacity-50"
                                  />
                                </td>
                                <td className="p-1 border-r border-border">
                                  <Input
                                    type="number"
                                    min={0}
                                    disabled={erectionLockedByRa}
                                    value={line.qty}
                                    onChange={(e) => {
                                      const next = erectionLines.map((l) => l.id === line.id ? { ...l, qty: e.target.value } : l);
                                      syncErectionLinesToForm(next);
                                    }}
                                    className="h-7 text-xs text-right font-semibold bg-background disabled:opacity-50"
                                  />
                                </td>
                                <td className="p-1 border-r border-border">
                                  <Input
                                    disabled={erectionLockedByRa}
                                    value={line.unit}
                                    onChange={(e) => {
                                      const next = erectionLines.map((l) => l.id === line.id ? { ...l, unit: e.target.value } : l);
                                      syncErectionLinesToForm(next);
                                    }}
                                    placeholder="shift/workers"
                                    className="h-7 text-xs font-sans bg-background disabled:opacity-50"
                                  />
                                </td>
                                <td className="p-1 border-r border-border">
                                  <Input
                                    type="number"
                                    min={0}
                                    disabled={erectionLockedByRa}
                                    value={line.rate}
                                    onChange={(e) => {
                                      const next = erectionLines.map((l) => l.id === line.id ? { ...l, rate: e.target.value } : l);
                                      syncErectionLinesToForm(next);
                                    }}
                                    className="h-7 text-xs text-right font-semibold bg-background disabled:opacity-50"
                                  />
                                </td>
                                <td className="px-3 py-1.5 text-right font-bold text-foreground border-r border-border">
                                  {fmtExactINR(amt)}
                                </td>
                                <td className="px-1 py-1 text-center">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    disabled={erectionLockedByRa || erectionLines.length <= 1}
                                    onClick={() => {
                                      const next = erectionLines.filter((l) => l.id !== line.id);
                                      syncErectionLinesToForm(next);
                                    }}
                                    className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                                  >
                                    ×
                                  </Button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot className="bg-emerald-500/10 border-t-2 border-border font-bold">
                          <tr>
                            <td colSpan={2} className="px-2 py-1.5 border-r border-border">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={erectionLockedByRa}
                                onClick={() => {
                                  const next = [
                                    ...erectionLines,
                                    { id: `incidental-${Date.now()}`, item: "Other Incidental Charges", qty: "1", unit: "lot", rate: "0" },
                                  ];
                                  syncErectionLinesToForm(next);
                                }}
                                className="h-6 text-[11px] px-2 font-sans"
                              >
                                + Add Line Item
                              </Button>
                            </td>
                            <td colSpan={3} className="px-3 py-2 border-r border-border text-right font-sans text-foreground">
                              Total Erection Cost:
                            </td>
                            <td className="px-3 py-2 text-right text-sm font-black text-emerald-700 dark:text-emerald-300 border-r border-border">
                              {fmtExactINR(calc.erectionCost)}
                            </td>
                            <td></td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                  );
                })()}
                </>)}
              </div>

              {/* Step 4: Summary of Values & GST */}
              <div className="p-4 rounded-lg bg-muted border border-border space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Commercial & Financial Summary</div>
                <div className="grid md:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Ex-Factory Base Value:</span>
                      <span className="font-semibold tabular">{fmtExactINR(calc.exFactoryBase)}</span>
                    </div>
                    {calc.transportCost > 0 && (
                      <div className="flex justify-between text-amber-700 dark:text-amber-400 font-medium">
                        <span>Transportation Charges ({supplyBasisLabel((form as any).rate_analysis_data?.supplyWorkout, Number((form as any).rate_analysis_data?.totalWeightTonnes) || 0) || `${form.transport_km_range} km`}):</span>
                        <span className="tabular">+{fmtExactINR(calc.transportCost)}</span>
                      </div>
                    )}
                    {calc.erectionCost > 0 && (
                      <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-medium">
                        <span>Erection Charges (Crane + Manpower + Civil):</span>
                        <span className="tabular">+{fmtExactINR(calc.erectionCost)}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-bold border-t border-border pt-1.5 text-foreground">
                      <span>Taxable Subtotal:</span>
                      <span className="tabular">{fmtExactINR(calc.taxableTotal)}</span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">GST @ 18%:</span>
                      <span className="tabular font-medium">{fmtExactINR(calc.gstAmount)}</span>
                    </div>
                    <div className="flex justify-between font-bold border-t border-border pt-1.5 text-base text-primary">
                      <span>Grand Total (incl. 18% GST):</span>
                      <span className="tabular">{fmtExactINR(calc.grandTotal)}</span>
                    </div>
                  </div>
                </div>

                <div className="text-[11px] font-medium text-muted-foreground border-t border-border/60 pt-2">
                  Amount in Words: <span className="font-semibold text-foreground italic">{calc.grandTotalWords} Only</span>
                </div>
              </div>

              {/* Extra terms and notes */}
              <div className="space-y-3">
                <div>
                  <Label className="text-xs font-semibold">Validity & Terms</Label>
                  <Input
                    value={form.terms_validity}
                    placeholder="e.g. 21 Working Days / Valid until date"
                    onChange={(e) => setForm({ ...form, terms_validity: e.target.value })}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs font-semibold">Special Notes & Commercial Conditions</Label>
                  <Textarea
                    rows={2}
                    value={form.notes && !form.notes.trim().startsWith("{") ? form.notes : ((form as any).special_notes || "")}
                    onChange={(e) => setForm({ ...form, notes: e.target.value, special_notes: e.target.value } as any)}
                    className="mt-1"
                  />
                </div>
              </div>
            </div>

            <DialogFooter className="gap-2 sm:gap-0 mt-4">
              <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button
                variant="outline"
                className="gap-1.5 border-primary/40 text-primary hover:bg-primary/10"
                onClick={openPreviewForForm}
              >
                <Eye className="h-4 w-4" /> Preview & Edit PDF
              </Button>
              <Button
                variant="secondary"
                className="gap-1.5"
                onClick={() => {
                  handleDownloadPDF({
                    ...form,
                    ex_factory_amount: calc.exFactoryBase,
                    transport_cost: calc.transportCost,
                    erection_cost: calc.erectionCost,
                    total_amount: calc.grandTotal,
                  });
                }}
              >
                <Download className="h-4 w-4" /> Download PDF
              </Button>
              <Button onClick={save} className="bg-primary text-primary-foreground font-semibold">
                Save Quotation
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Quotation Revision History Modal */}
        <Dialog open={!!revisionHistoryBaseNo} onOpenChange={(v) => !v && setRevisionHistoryBaseNo(null)}>
          <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-lg">
                <History className="h-5 w-5 text-blue-600" />
                Revision History — {revisionHistoryBaseNo}
              </DialogTitle>
            </DialogHeader>
            {(() => {
              const revisions = rows
                .filter((r: any) => getBaseQuoteNo(r.quote_no || "") === revisionHistoryBaseNo)
                .sort((a: any, b: any) => getQuoteRevNo(b.quote_no || "") - getQuoteRevNo(a.quote_no || ""));

              return (
                <div className="rounded-lg border border-border overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/40 border-b border-border text-[10px] uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 text-left">Quote # / Rev</th>
                        <th className="px-3 py-2 text-left">Date</th>
                        <th className="px-3 py-2 text-left">Status</th>
                        <th className="px-3 py-2 text-right">Margin (/L)</th>
                        <th className="px-3 py-2 text-right">Total Amount</th>
                        <th className="px-3 py-2 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {revisions.map((rev: any, idx: number) => {
                        let ra: any = null;
                        if (rev.notes) {
                          try {
                            const parsed = JSON.parse(rev.notes);
                            ra = parsed?.rate_analysis_data || parsed?.items?.[0]?.rate_analysis_data || null;
                          } catch {}
                        }
                        const marginRaw = ra?.marginPerLtr ?? ra?.marginRatePerLtr;
                        const marginVal = marginRaw != null ? `₹${Number(marginRaw).toFixed(2)}/L` : "—";
                        const totalVal = Number(rev.total_amount || rev.quote_amount || 0);
                        return (
                          <tr key={rev.id} className={idx === 0 ? "bg-muted/20 font-medium" : "hover:bg-muted/10"}>
                            <td className="px-3 py-2 font-mono font-semibold">
                              {rev.quote_no}
                              {idx === 0 && (
                                <Badge variant="outline" className="ml-2 text-[10px] border-emerald-500/40 text-emerald-700 dark:text-emerald-300">
                                  Latest
                                </Badge>
                              )}
                            </td>
                            <td className="px-3 py-2 text-muted-foreground">{rev.quote_date || "—"}</td>
                            <td className="px-3 py-2">
                              <Badge variant="secondary" className="text-[10px]">{rev.status || "Draft"}</Badge>
                            </td>
                            <td className="px-3 py-2 text-right font-mono">{marginVal}</td>
                            <td className="px-3 py-2 text-right font-mono font-bold">
                              ₹{totalVal.toLocaleString("en-IN")}
                            </td>
                            <td className="px-3 py-2 text-center">
                              <div className="flex items-center justify-center gap-1">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-6 text-[11px] px-2"
                                  onClick={() => {
                                    setRevisionHistoryBaseNo(null);
                                    openEdit(rev);
                                  }}
                                >
                                  Open
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-6 text-[11px] px-2"
                                  onClick={() => handleDownloadPDF(rev)}
                                  title="View / Download Quotation PDF"
                                >
                                  <Download className="h-3 w-3 mr-1" /> PDF
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-6 text-[11px] px-2"
                                  onClick={() => {
                                    setRevisionHistoryBaseNo(null);
                                    const isTank = rev.product_category === "Water Tank";
                                    const cap = isTank ? Number(rev.capacity_litres || 0) : 0;
                                    window.location.href = `/configurator?product=${isTank ? "tank" : "wall"}&step=rates&quote_id=${encodeURIComponent(rev.id)}${rev.enquiry_id ? `&enquiry_id=${encodeURIComponent(rev.enquiry_id)}` : ""}${cap > 0 ? `&capacity=${cap}` : ""}`;
                                  }}
                                  title="View Rate Analysis"
                                >
                                  <Calculator className="h-3 w-3" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </DialogContent>
        </Dialog>

        {/* Rate Analysis Breakdown Modal */}
        {rateAnalysisProduct && (
          <RateAnalysisModal
            open={rateAnalysisModalOpen}
            onOpenChange={setRateAnalysisModalOpen}
            product={rateAnalysisProduct}
            onApplyRate={(newRate) => {
              const newItems = form.items.map((it) => {
                if (it.selected_product_id === rateAnalysisProduct.id || it.product_name === rateAnalysisProduct.name) {
                  return { ...it, unit_rate: String(newRate) };
                }
                return it;
              });
              setForm((prev) => ({ ...prev, items: newItems, unit_rate: String(newRate) }));
              toast.success(`Applied Ex-Factory Rate of ₹${newRate.toFixed(2)} to quotation`);
              setRateAnalysisModalOpen(false);
            }}
          />
        )}

        {/* Quotation PDF Preview & Edit Modal */}
        {previewQuoteData && (
          <QuotePreviewModal
            open={previewModalOpen}
            onOpenChange={setPreviewModalOpen}
            quote={previewQuoteData}
            onDownload={() => handleDownloadPDF(previewQuoteData)}
            onSaveTerms={async (updatedQuote) => {
              setPreviewQuoteData(updatedQuote);
              if (open) {
                setForm((prev) => ({
                  ...prev,
                  terms_validity: updatedQuote.terms_validity,
                  terms_delivery: updatedQuote.terms_delivery,
                  payment_terms_advance: updatedQuote.payment_terms_advance,
                  payment_terms_balance: updatedQuote.payment_terms_balance,
                  material_concrete_grade: updatedQuote.material_concrete_grade,
                  material_steel_grade: updatedQuote.material_steel_grade,
                  scope_of_work: updatedQuote.scope_of_work,
                  notes: updatedQuote.special_notes || updatedQuote.notes,
                }));
              }
              if (updatedQuote.id) {
                const isExFactory = updatedQuote.quotation_type === "EX_FACTORY";
                const isTurnkey = updatedQuote.quotation_type === "INCLUDING_ERECTION";
                const metadata = {
                  user_notes: updatedQuote.notes || "",
                  special_notes: updatedQuote.special_notes || "",
                  items: updatedQuote.items || updatedQuote.items_requested || [],
                  items_requested: updatedQuote.items_requested || updatedQuote.items || [],
                  selected_product_id: updatedQuote.selected_product_id,
                  is_custom_product: updatedQuote.is_custom_product,
                  product_name: updatedQuote.product_name,
                  product_category: updatedQuote.product_category,
                  dimensions: updatedQuote.dimensions,
                  unit: updatedQuote.unit,
                  capacity_litres: parseFloat(updatedQuote.capacity_litres) || null,
                  qty: parseFloat(updatedQuote.qty) || 1,
                  unit_rate: parseFloat(updatedQuote.unit_rate) || 0,
                  quotation_type: updatedQuote.quotation_type,
                  transport_km_range: isExFactory ? 0 : Number(updatedQuote.transport_km_range || 0),
                  transport_vehicle_count: isExFactory ? 0 : Number(updatedQuote.transport_vehicle_count || 1),
                  transport_cost: isExFactory ? 0 : Number(updatedQuote.transport_cost || 0),
                  erection_crane_cost: isTurnkey ? Number(updatedQuote.erection_crane_cost || 0) : 0,
                  erection_manpower_cost: isTurnkey ? Number(updatedQuote.erection_manpower_cost || 0) : 0,
                  erection_other_cost: isTurnkey ? Number(updatedQuote.erection_other_cost || 0) : 0,
                  erection_cost: isTurnkey ? Number(updatedQuote.erection_cost || 0) : 0,
                  ex_factory_amount: Number(updatedQuote.ex_factory_amount || 0),
                  tax_amount: Number(updatedQuote.tax_amount || 0),
                  terms_validity: updatedQuote.terms_validity,
                  terms_delivery: updatedQuote.terms_delivery,
                  payment_terms_advance: updatedQuote.payment_terms_advance,
                  payment_terms_balance: updatedQuote.payment_terms_balance,
                  material_concrete_grade: updatedQuote.material_concrete_grade,
                  material_steel_grade: updatedQuote.material_steel_grade,
                  scope_of_work: updatedQuote.scope_of_work,
                  contact_person: updatedQuote.contact_person || "",
                  contact_salutation: updatedQuote.contact_salutation || "Mr.",
                  phone: updatedQuote.phone || "",
                  email: updatedQuote.email || "",
                  location: updatedQuote.location || "",
                  address_line1: updatedQuote.address_line1 || "",
                  address_line2: updatedQuote.address_line2 || "",
                  city: updatedQuote.city || "Chennai",
                  pincode: updatedQuote.pincode || "600001",
                  state: updatedQuote.state || "Tamil Nadu",
                  gst_no: updatedQuote.gst_no || "33AATFV6546M1ZB",
                  project_title: updatedQuote.project_title || "",
                  signatory_name: updatedQuote.signatory_name || "M Somasekar",
                  signatory_phone: updatedQuote.signatory_phone || "94443 94325",
                  signatory_company: updatedQuote.signatory_company || "VME PRECAST PRODUCTS",
                };

                const { error } = await (supabase as any)
                  .from("sales_quotes")
                  .update({
                    notes: JSON.stringify(metadata),
                    quote_no: updatedQuote.quote_no,
                    customer_name: updatedQuote.customer_name,
                  })
                  .eq("id", updatedQuote.id);

                if (error) toast.error(error.message);
                else {
                  toast.success("Quotation terms updated and saved successfully!");
                  qc.invalidateQueries({ queryKey: ["sales_quotes"] });
    qc.invalidateQueries({ queryKey: ["sales_quotes_for_sales_orders"] });
                }
              } else {
                toast.success("PDF terms updated for current quotation session");
              }
            }}
          />
        )}
      </div>
    </div>
  );
}

// ==============================================================================
// 1. RATE ANALYSIS BREAKDOWN MODAL (View-Only Table Line-by-Line Presentation)
// ==============================================================================
interface RateAnalysisModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: any;
  onApplyRate?: (rate: number) => void;
}

function RateAnalysisModal({ open, onOpenChange, product }: RateAnalysisModalProps) {
  const [modalViewTab, setModalViewTab] = useState<"MIX_DESIGN" | "COST_TABLE" | "OVERALL_MARGIN">("COST_TABLE");

  if (!product) return null;

  const isTank = product.category === "Tanks" || product.product_category === "Water Tank";
  const capLitres = Number(product.capacity_litres) > 0 ? Number(product.capacity_litres) : (isTank ? 10500 : 1);
  const tb = product.table_rate_breakdown;

  // Use exact quantities configured in table_rate_breakdown if present, else fallback to product specs
  const vol = Number(tb?.concreteQty) > 0
    ? Number(tb.concreteQty)
    : (Number(product.volume) > 0 ? Number(product.volume) : (isTank && capLitres === 10500 ? 7.2 : 2.45));

  // kg: the rate table's steel quantity is kg; product steel_weight is MT (see getProductSteelKg)
  const steelKg = Number(tb?.steelQty) > 0
    ? Number(tb.steelQty)
    : (getProductSteelKg(product) || (isTank && capLitres === 10500 ? 262 : 306.19));
  const steelMT = steelKg / 1000;

  const grade = product.concrete_grade || "M35";
  const currentQuotedRate = Number(product.current_unit_rate || product.price || 15.00);

  // 1. Align Steel Rate with Product Library (defaults to ₹55.00/kg = ₹55,000/MT)
  const effectiveSteelRateKg =
    product.steel_rate_per_kg ??
    tb?.steelRate ??
    (product.raw_rates?.steelRatePerTn ? product.raw_rates.steelRatePerTn / 1000 : 55.0);
  const effectiveSteelRateTn = effectiveSteelRateKg * 1000;

  // 2. Tab 1 & Tab 3 Data: Engineering Mix Design & Overall Production Cost Rollup
  const alignedRawRates = {
    ...DEFAULT_PRODUCT_RAW_RATES,
    ...product.raw_rates,
    steelRatePerTn: effectiveSteelRateTn,
  };

  const analysis: ProductRateAnalysisCalculation = calculateProductRateAnalysis(
    vol,
    steelMT,
    grade,
    capLitres,
    product.category || "Tanks",
    alignedRawRates,
    product.labour_rates
  );

  // Synchronize Concrete Unit Rate directly from Mix Design (e.g. ₹4,538/m³)
  const effectiveConcreteRateM3 = tb?.concreteRate ?? (analysis?.concreteCostPerM3 ? analysis.concreteCostPerM3 : 4538.0);

  // 3. Tab 2 Data: Standard Precast Cost Table (Exact values from Library Standard Cost Sheet)
  const tableData = {
    concreteQty: tb?.concreteQty !== undefined ? Number(tb.concreteQty) : vol,
    concreteRate: tb?.concreteRate !== undefined ? Number(tb.concreteRate) : effectiveConcreteRateM3,
    steelQty: tb?.steelQty !== undefined ? Number(tb.steelQty) : steelKg,
    steelRate: effectiveSteelRateKg,
    steelLabourQty: tb?.steelLabourQty !== undefined ? Number(tb.steelLabourQty) : (tb?.steelQty !== undefined ? Number(tb.steelQty) : steelKg),
    steelLabourRate: tb?.steelLabourRate !== undefined ? Number(tb.steelLabourRate) : 15.0,
    consumableQty: tb?.consumableQty !== undefined ? Number(tb.consumableQty) : vol,
    consumableRate: tb?.consumableRate !== undefined ? Number(tb.consumableRate) : 750.0,
    plantMachineryQty: tb?.plantMachineryQty !== undefined ? Number(tb.plantMachineryQty) : vol,
    plantMachineryRate: tb?.plantMachineryRate !== undefined ? Number(tb.plantMachineryRate) : 250.0,
    overheadsQty: tb?.overheadsQty !== undefined ? Number(tb.overheadsQty) : vol,
    overheadsRate: tb?.overheadsRate !== undefined ? Number(tb.overheadsRate) : 2000.0,
    mouldQty: tb?.mouldQty !== undefined ? Number(tb.mouldQty) : 1.0,
    mouldRate: tb?.mouldRate !== undefined ? Number(tb.mouldRate) : 3100.0,
    paintingQty: tb?.paintingQty !== undefined ? Number(tb.paintingQty) : 1.0,
    paintingRate: tb?.paintingRate !== undefined ? Number(tb.paintingRate) : 1000.0,
    manholeCoverQty: tb?.manholeCoverQty !== undefined ? Number(tb.manholeCoverQty) : 1.0,
    manholeCoverRate: tb?.manholeCoverRate !== undefined ? Number(tb.manholeCoverRate) : 1066.81,
    capacityOfTank: capLitres,
    quoteBasicRate: currentQuotedRate,
  };

  const rawCostTable = calculateTableRateBreakdown(tableData, {
    volume: vol,
    steelWeight: steelKg,
    capacity: capLitres,
    rate: currentQuotedRate,
    unit: product.unit || "Litres",
  });

  const costTableRows = (product.rate_analysis_rows && product.rate_analysis_rows.length > 0)
    ? product.rate_analysis_rows
    : rawCostTable.rows;

  const costTableTotalCost = (product.total_production_cost && Number(product.total_production_cost) > 0)
    ? Number(product.total_production_cost)
    : rawCostTable.totalCost;

  const costTableProductionRate = capLitres > 0 ? costTableTotalCost / capLitres : costTableTotalCost;
  const costTableMarginRate = currentQuotedRate - costTableProductionRate;

  const costTableBreakdown = {
    ...rawCostTable,
    rows: costTableRows,
    totalCost: costTableTotalCost,
    productionRatePerLtr: costTableProductionRate,
    marginRatePerLtr: costTableMarginRate,
  };

  // Tab 3 Commercial & Margin Calculations (Unified with Standard Cost Sheet / Library)
  const quotedRevenue = currentQuotedRate * capLitres;
  const productionCostTotal = costTableTotalCost;
  const productionRatePerUnit = costTableProductionRate;
  const netRealizedMarginAmount = quotedRevenue - productionCostTotal;
  const netRealizedMarginPerUnit = currentQuotedRate - productionRatePerUnit;
  const grossMarginPercent = quotedRevenue > 0 ? (netRealizedMarginAmount / quotedRevenue) * 100 : 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader className="border-b border-border/70 pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-indigo-100 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400">
                <Calculator className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-base sm:text-lg font-bold text-foreground">
                  Rate Analysis & Costing Breakdown
                </DialogTitle>
                <div className="text-xs text-muted-foreground flex items-center gap-2 mt-0.5">
                  <span className="font-semibold text-foreground">{product.name || "Precast Element"}</span>
                  {product.code && <Badge variant="outline" className="font-mono text-[11px] h-5">{product.code}</Badge>}
                  <Badge variant="secondary" className="text-[11px] h-5">Grade {grade}</Badge>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <Badge className="bg-indigo-600 text-white text-xs px-2.5 py-0.5">
                Quoted: ₹{currentQuotedRate.toFixed(2)} / {isTank ? "Ltr" : product.unit || "Unit"}
              </Badge>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          {/* Main Tabs Navigation: 3 Distinct Tabs as Requested */}
          <Tabs value={modalViewTab} onValueChange={(v: any) => setModalViewTab(v)} className="w-full">
            <TabsList className="grid grid-cols-3 w-full bg-muted/60 p-1">
              <TabsTrigger value="MIX_DESIGN" className="text-xs font-semibold gap-1.5 data-[state=active]:bg-background data-[state=active]:text-primary shadow-none">
                <Layers className="h-3.5 w-3.5" />
                <span>1. Mix Design</span>
              </TabsTrigger>
              <TabsTrigger value="COST_TABLE" className="text-xs font-semibold gap-1.5 data-[state=active]:bg-background data-[state=active]:text-primary shadow-none">
                <FileText className="h-3.5 w-3.5" />
                <span>2. Standard Cost Table</span>
              </TabsTrigger>
              <TabsTrigger value="OVERALL_MARGIN" className="text-xs font-semibold gap-1.5 data-[state=active]:bg-background data-[state=active]:text-primary shadow-none">
                <TrendingUp className="h-3.5 w-3.5" />
                <span>3. Overall Cost & Margin</span>
              </TabsTrigger>
            </TabsList>

            {/* ========================================================================= */}
            {/* TAB 1: MIX DESIGN (CONCRETE DESIGN MIX PROPORTIONS) */}
            {/* ========================================================================= */}
            <TabsContent value="MIX_DESIGN" className="space-y-3 pt-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-lg border border-border/80 bg-muted/30">
                <div className="flex items-center gap-2">
                  <Package className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <span className="text-xs font-bold text-foreground">
                    Concrete Mix Design Proportions (Grade {grade})
                  </span>
                  <Badge variant="outline" className="text-[11px] font-mono">
                    Volume: {vol.toFixed(2)} m³
                  </Badge>
                </div>
                <div className="text-xs font-bold text-blue-700 dark:text-blue-300">
                  Total Concrete Mix Cost: {fmtINR(analysis.totalConcreteCost)} ({fmtINR(analysis.concreteCostPerM3)} / m³)
                </div>
              </div>

              <div className="border border-border rounded-lg overflow-hidden shadow-sm">
                <Table className="border-collapse">
                  <TableHeader>
                    <TableRow className="bg-muted/70 text-xs border-b border-border">
                      <TableHead className="font-bold text-foreground">Mix Ingredient</TableHead>
                      <TableHead className="text-center font-bold text-foreground">Unit</TableHead>
                      <TableHead className="text-right font-bold text-foreground">Qty / m³</TableHead>
                      <TableHead className="text-right font-bold text-foreground">Total Qty ({vol.toFixed(2)} m³)</TableHead>
                      <TableHead className="text-right font-bold text-foreground">Unit Rate (₹)</TableHead>
                      <TableHead className="text-right font-bold text-foreground">Cost / m³ (₹)</TableHead>
                      <TableHead className="text-right font-bold text-foreground">Element Cost (₹)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="text-xs font-sans">
                    {analysis.mixConsumption.map((m, idx) => (
                      <TableRow key={idx} className="hover:bg-muted/30 border-b border-border/50">
                        <TableCell className="font-medium text-foreground py-2">{m.item}</TableCell>
                        <TableCell className="text-center text-muted-foreground py-2">{m.unit}</TableCell>
                        <TableCell className="text-right tabular font-mono text-muted-foreground py-2">{m.qtyPerM3}</TableCell>
                        <TableCell className="text-right tabular font-mono text-muted-foreground py-2">{m.totalQtyForProduct}</TableCell>
                        <TableCell className="text-right tabular font-mono text-muted-foreground py-2">₹{m.rate.toLocaleString("en-IN")}</TableCell>
                        <TableCell className="text-right tabular font-mono text-muted-foreground py-2">₹{m.amountPerM3.toFixed(2)}</TableCell>
                        <TableCell className="text-right tabular font-mono font-semibold text-foreground py-2">₹{m.totalAmount.toLocaleString("en-IN")}</TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="bg-muted/80 font-bold text-xs border-t-2 border-border">
                      <TableCell colSpan={5} className="py-2.5 font-bold uppercase tracking-wide">
                        Total Concrete Raw Material Cost
                      </TableCell>
                      <TableCell className="text-right font-mono py-2.5">₹{analysis.concreteCostPerM3.toLocaleString("en-IN")}</TableCell>
                      <TableCell className="text-right font-mono text-primary font-bold text-sm py-2.5">₹{Math.round(analysis.totalConcreteCost).toLocaleString("en-IN")}</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            </TabsContent>

            {/* ========================================================================= */}
            {/* TAB 2: STANDARD PRECAST COST TABLE (LINE BY LINE TABLE) */}
            {/* ========================================================================= */}
            <TabsContent value="COST_TABLE" className="space-y-3 pt-2">
              <div className="border border-border rounded-lg bg-card overflow-hidden shadow-sm">
                <Table className="border-collapse">
                  <TableHeader>
                    <TableRow className="bg-muted/80 border-b border-border">
                      <TableHead className="w-[38%] text-xs font-bold text-foreground">Item Description</TableHead>
                      <TableHead className="w-[20%] text-right text-xs font-bold text-foreground">Quantity / Vol</TableHead>
                      <TableHead className="w-[20%] text-right text-xs font-bold text-foreground">Unit Rate (₹)</TableHead>
                      <TableHead className="w-[22%] text-right text-xs font-bold text-foreground">Total Cost (₹)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="text-xs font-sans">
                    {costTableBreakdown.rows.map((row: any, idx: number) => (
                      <TableRow key={idx} className="hover:bg-muted/30 border-b border-border/50">
                        <TableCell className="font-semibold text-foreground py-2">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className={row.item === "Steel" ? "text-amber-900 dark:text-amber-300 font-bold" : ""}>
                              {row.item}
                            </span>
                            {row.item === "Concrete" && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-5 px-1.5 text-[10px] gap-1 border-indigo-200 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60"
                                onClick={() => setModalViewTab("MIX_DESIGN")}
                                title="View Concrete Chemical Mix Proportions in Tab 1"
                              >
                                <Eye className="h-3 w-3" /> Mix Details
                              </Button>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular font-mono text-muted-foreground py-2">
                          {row.qty.toFixed(2)} {row.uom}
                        </TableCell>
                        <TableCell className="text-right tabular font-mono text-muted-foreground py-2">
                          ₹{row.rate.toLocaleString("en-IN", { minimumFractionDigits: row.rate % 1 === 0 ? 0 : 2 })}
                        </TableCell>
                        <TableCell className="text-right tabular font-mono font-semibold text-foreground py-2">
                          {fmtExactINR(row.amount)}
                        </TableCell>
                      </TableRow>
                    ))}

                    {/* Total Production Cost Row */}
                    <TableRow className="border-t-2 border-border font-bold bg-muted/40">
                      <TableCell colSpan={3} className="text-right py-2 font-bold uppercase tracking-wider text-xs">
                        Total Production Cost (₹)
                      </TableCell>
                      <TableCell className="text-right font-mono font-bold text-sm text-foreground py-2">
                        {fmtExactINR(costTableBreakdown.totalCost)}
                      </TableCell>
                    </TableRow>

                    {/* Capacity of Tank Row */}
                    <TableRow className="border-t border-border/70">
                      <TableCell className="font-semibold text-foreground py-2">
                        Capacity of tank (Litres / Units)
                      </TableCell>
                      <TableCell colSpan={2} className="text-right py-2 text-muted-foreground">
                        {isTank ? `${(capLitres / 1000).toFixed(1)} KL` : "1 Unit"}
                      </TableCell>
                      <TableCell className="text-right font-mono font-bold py-2 text-blue-600 dark:text-blue-400">
                        {capLitres.toLocaleString()}
                      </TableCell>
                    </TableRow>

                    {/* Production Rate / ltr (HIGHLIGHTED IN SOFT GOLD) */}
                    <TableRow className="bg-[#FFF9C4] dark:bg-amber-950/60 font-black border-y-2 border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-200">
                      <TableCell className="font-black py-2.5 text-xs uppercase tracking-wide">
                        Production Rate / {isTank ? "ltr" : "unit"}
                      </TableCell>
                      <TableCell colSpan={2} className="text-right py-2.5 text-[11px] text-amber-800 dark:text-amber-300 font-medium">
                        (Total Cost ÷ Capacity = {fmtINR(costTableBreakdown.totalCost)} ÷ {capLitres.toLocaleString()})
                      </TableCell>
                      <TableCell className="text-right font-mono font-black text-sm py-2.5 text-amber-950 dark:text-amber-200">
                        ₹{costTableBreakdown.productionRatePerLtr.toFixed(2)}
                      </TableCell>
                    </TableRow>

                    {/* Quote Basic Rate Row */}
                    <TableRow className="hover:bg-muted/30 border-b border-border/70">
                      <TableCell className="font-bold text-foreground py-2">Quote Basic Rate</TableCell>
                      <TableCell colSpan={2} className="text-right py-2 text-[11px] text-muted-foreground">
                        Current Selling Rate on Quotation
                      </TableCell>
                      <TableCell className="text-right font-mono font-bold py-2 text-primary text-sm">
                        ₹{costTableBreakdown.quoteBasicRate.toFixed(2)}
                      </TableCell>
                    </TableRow>

                    {/* Margin Rate / ltr (HIGHLIGHTED IN SOFT GREEN) */}
                    <TableRow className="bg-emerald-50 dark:bg-emerald-950/50 font-black border-b-2 border-emerald-300 dark:border-emerald-700 text-emerald-950 dark:text-emerald-200">
                      <TableCell className="font-black py-2.5 text-xs uppercase tracking-wide">
                        Margin Rate / {isTank ? "ltr" : "unit"}
                      </TableCell>
                      <TableCell colSpan={2} className="text-right py-2.5 text-[11px] text-emerald-800 dark:text-emerald-300 font-medium">
                        (Quote Basic Rate − Production Rate = ₹{costTableBreakdown.quoteBasicRate.toFixed(2)} − ₹{costTableBreakdown.productionRatePerLtr.toFixed(2)})
                      </TableCell>
                      <TableCell className="text-right font-mono font-black text-sm py-2.5 text-emerald-700 dark:text-emerald-300">
                        +₹{costTableBreakdown.marginRatePerLtr.toFixed(2)}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>

              <div className="text-[11px] text-muted-foreground bg-muted/30 p-2.5 rounded-md border border-border/60 flex items-center gap-1.5">
                <Info className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span>This table represents the standard cost sheet configured for this element, with concrete rate synchronized from Mix Design.</span>
              </div>
            </TabsContent>

            {/* ========================================================================= */}
            {/* TAB 3: OVERALL COST FOR PRODUCTION AND MARGIN BREAKDOWN */}
            {/* ========================================================================= */}
            <TabsContent value="OVERALL_MARGIN" className="space-y-4 pt-2">
              {/* Summary Metric KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-lg border border-border bg-card shadow-sm space-y-1">
                  <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide flex items-center justify-between">
                    <span>Total Production Cost</span>
                    <Badge variant="secondary" className="text-[10px] h-4 px-1 font-mono">Factory Cost</Badge>
                  </div>
                  <div className="text-lg font-black text-foreground font-mono">
                    {fmtExactINR(productionCostTotal)}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    ₹{productionRatePerUnit.toFixed(2)} / {isTank ? "Litre" : "Unit"}
                  </div>
                </div>

                <div className="p-3 rounded-lg border border-border bg-card shadow-sm space-y-1">
                  <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide flex items-center justify-between">
                    <span>Quoted Selling Value</span>
                    <Badge variant="secondary" className="text-[10px] h-4 px-1 font-mono bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300">Quotation Rate</Badge>
                  </div>
                  <div className="text-lg font-black text-primary font-mono">
                    {fmtExactINR(quotedRevenue)}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    ₹{currentQuotedRate.toFixed(2)} / {isTank ? "Litre" : "Unit"}
                  </div>
                </div>

                <div className="p-3 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 shadow-sm space-y-1">
                  <div className="text-[11px] font-semibold text-emerald-900 dark:text-emerald-200 uppercase tracking-wide flex items-center justify-between">
                    <span>Realized Net Margin</span>
                    <Badge className="text-[10px] h-4 px-1 font-mono bg-emerald-600 text-white hover:bg-emerald-600">
                      {grossMarginPercent.toFixed(1)}% Margin
                    </Badge>
                  </div>
                  <div className="text-lg font-black text-emerald-700 dark:text-emerald-300 font-mono">
                    +{fmtExactINR(netRealizedMarginAmount)}
                  </div>
                  <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    +₹{netRealizedMarginPerUnit.toFixed(2)} / {isTank ? "Litre" : "Unit"}
                  </div>
                </div>
              </div>

              {/* Comprehensive Line-by-Line Overall Cost & Margin Ledger Table */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <TrendingUp className="h-3.5 w-3.5 text-emerald-600" /> Overall Production Cost & Commercial Margin Ledger
                  </span>
                  <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                    Line-by-Line Financial Rollup
                  </span>
                </div>

                <div className="border border-border rounded-lg overflow-hidden shadow-sm">
                  <Table className="border-collapse">
                    <TableHeader>
                      <TableRow className="bg-muted/70 text-xs border-b border-border">
                        <TableHead className="w-[38%] font-bold text-foreground">Item / Cost Component</TableHead>
                        <TableHead className="w-[32%] font-bold text-foreground">Basis / Formulation</TableHead>
                        <TableHead className="w-[15%] text-right font-bold text-foreground">Quantity / Spec</TableHead>
                        <TableHead className="w-[15%] text-right font-bold text-foreground">Amount (₹)</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody className="text-xs font-sans">
                      <TableRow className="hover:bg-muted/30 border-b border-border/50">
                        <TableCell className="font-bold text-foreground py-2 pl-4">
                          1. Quoted Basic Selling Rate
                        </TableCell>
                        <TableCell className="text-muted-foreground py-2 text-[11px]">
                          Active billing rate in quotation
                        </TableCell>
                        <TableCell className="text-right font-mono tabular text-muted-foreground py-2">
                          Per {isTank ? "Ltr" : "Unit"}
                        </TableCell>
                        <TableCell className="text-right font-mono font-bold text-primary py-2">
                          ₹{currentQuotedRate.toFixed(2)}
                        </TableCell>
                      </TableRow>

                      <TableRow className="hover:bg-muted/30 border-b border-border/50">
                        <TableCell className="font-medium text-foreground py-2 pl-4">
                          2. Total Quoted Contract Revenue
                        </TableCell>
                        <TableCell className="text-muted-foreground py-2 text-[11px]">
                          {capLitres.toLocaleString()} {isTank ? "Litres" : "Units"} × ₹{currentQuotedRate.toFixed(2)}
                        </TableCell>
                        <TableCell className="text-right font-mono tabular text-muted-foreground py-2">
                          Contract Value
                        </TableCell>
                        <TableCell className="text-right font-mono font-bold text-foreground py-2">
                          {fmtExactINR(quotedRevenue)}
                        </TableCell>
                      </TableRow>

                      <TableRow className="hover:bg-muted/30 border-b border-border/50">
                        <TableCell className="font-medium text-foreground py-2 pl-4">
                          3. Less: Total Production Cost
                        </TableCell>
                        <TableCell className="text-muted-foreground py-2 text-[11px]">
                          Direct Materials + Direct Labour
                        </TableCell>
                        <TableCell className="text-right font-mono tabular text-muted-foreground py-2">
                          Total Incurred
                        </TableCell>
                        <TableCell className="text-right font-mono font-medium text-rose-600 dark:text-rose-400 py-2">
                          −{fmtExactINR(productionCostTotal)}
                        </TableCell>
                      </TableRow>

                      {/* NET REALIZED MARGIN ROW */}
                      <TableRow className="bg-emerald-100/70 dark:bg-emerald-950/80 font-black border-y-2 border-emerald-400 dark:border-emerald-700 text-emerald-950 dark:text-emerald-200">
                        <TableCell className="py-2.5 font-black uppercase tracking-wider text-xs">
                          NET REALIZED MARGIN AMOUNT
                        </TableCell>
                        <TableCell className="text-xs text-emerald-900 dark:text-emerald-200 font-semibold py-2.5">
                          Quoted Revenue − Production Cost
                        </TableCell>
                        <TableCell className="text-right text-xs text-emerald-900 dark:text-emerald-200 font-mono py-2.5">
                          Net Profit
                        </TableCell>
                        <TableCell className="text-right font-mono font-black text-base text-emerald-700 dark:text-emerald-300 py-2.5">
                          +{fmtExactINR(netRealizedMarginAmount)}
                        </TableCell>
                      </TableRow>

                      {/* NET REALIZED MARGIN PER LITRE/UNIT */}
                      <TableRow className="bg-emerald-50 dark:bg-emerald-950/50 font-black border-b-2 border-emerald-300 dark:border-emerald-600 text-emerald-950 dark:text-emerald-200">
                        <TableCell className="py-2.5 font-black uppercase tracking-wide text-xs">
                          NET REALIZED MARGIN / {isTank ? "LTR" : "UNIT"}
                        </TableCell>
                        <TableCell className="text-xs text-emerald-900 dark:text-emerald-200 font-semibold py-2.5">
                          Quoted Rate (₹{currentQuotedRate.toFixed(2)}) − Production Rate (₹{productionRatePerUnit.toFixed(2)})
                        </TableCell>
                        <TableCell className="text-right text-xs text-emerald-900 dark:text-emerald-200 font-mono py-2.5">
                          Margin Rate
                        </TableCell>
                        <TableCell className="text-right font-mono font-black text-sm text-emerald-700 dark:text-emerald-300 py-2.5">
                          +₹{netRealizedMarginPerUnit.toFixed(2)} / {isTank ? "Ltr" : "Unit"}
                        </TableCell>
                      </TableRow>

                      {/* GROSS MARGIN PERCENTAGE ROW */}
                      <TableRow className="bg-muted/40 font-bold border-b border-border">
                        <TableCell className="py-2 pl-4 text-foreground uppercase tracking-wide text-[11px]">
                          Gross Profit Margin Percentage
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground font-normal py-2">
                          (Net Margin ÷ Quoted Revenue) × 100
                        </TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground font-mono py-2">
                          Margin %
                        </TableCell>
                        <TableCell className="text-right font-mono font-bold text-sm text-emerald-600 dark:text-emerald-400 py-2">
                          {grossMarginPercent.toFixed(1)}%
                        </TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </div>

        {/* Clean, single-button footer (Non-editable view modal) */}
        <DialogFooter className="mt-4 border-t border-border/70 pt-3 flex justify-end">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ==============================================================================
// 2. INSTANT-LOADING & DIRECTLY EDITABLE QUOTATION PDF STUDIO (PAGES 1 – 7)
// ==============================================================================
interface QuotePreviewModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  quote: any;
  onDownload?: () => void;
  onSaveTerms: (updatedQuote: any) => Promise<void>;
}

function QuotePreviewModal({ open, onOpenChange, quote, onSaveTerms }: QuotePreviewModalProps) {
  const [editableQuote, setEditableQuote] = useState<any>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);

  useEffect(() => {
    if (quote) {
      setEditableQuote(normalizeQuoteForPreview(quote));
    }
  }, [quote]);

  // Financial summary recalculation engine (real-time live GST & Grand Total)
  const financialSummary = useMemo(() => {
    if (!editableQuote) {
      return {
        subTotal: 0,
        transport: 0,
        erection: 0,
        taxableTotal: 0,
        gstAmount: 0,
        cgstAmount: 0,
        sgstAmount: 0,
        grandTotal: 0,
        totalInWords: "Zero",
      };
    }

    const items = editableQuote.items_requested || [];
    let subTotal = 0;

    items.forEach((item: any) => {
      const isTank = (item.unit || "").toLowerCase().includes("litre") || (editableQuote.product_category === "Water Tank");
      const cap = item.capacity_litres ? Number(item.capacity_litres) : (isTank ? 10500 : undefined);
      const qty = Number(item.qty) || 1;
      const rate = Number(item.rate_per_unit || item.price || 0);

      let itemTaxable = Number(item.taxable_amount);
      if (!itemTaxable || isNaN(itemTaxable)) {
        itemTaxable = cap ? qty * cap * rate : qty * rate;
      }
      subTotal += itemTaxable;
    });

    if (items.length === 0) {
      const isTank = editableQuote.product_category === "Water Tank" || (editableQuote.unit || "").toLowerCase().includes("litre");
      const cap = isTank ? Number(editableQuote.capacity_litres || 10500) : undefined;
      const qty = Number(editableQuote.qty || 1);
      const rate = Number(editableQuote.unit_rate || 15.82);
      subTotal = cap ? qty * cap * rate : qty * rate;
    }

    const isExFactory = editableQuote.quotation_type === "EX_FACTORY";
    const isTurnkey = editableQuote.quotation_type === "INCLUDING_ERECTION";

    const allIn = editableQuote.rates_all_inclusive === true;
    const transport = isExFactory || allIn ? 0 : Number(editableQuote.transport_charges ?? editableQuote.transport_cost ?? 0);
    const rawErection = Number(editableQuote.erection_charges ?? editableQuote.erection_cost ?? 0);
    const erection = allIn ? 0 : isTurnkey ? (rawErection > 0 ? rawErection : 40000) : 0;

    const taxableTotal = Math.round(subTotal + transport + erection);
    const gstAmount = Math.round(taxableTotal * 0.18);
    const cgstAmount = Math.round(gstAmount / 2);
    const sgstAmount = Math.round(gstAmount / 2);
    const grandTotal = taxableTotal + gstAmount;
    const totalInWords = numberToIndianWords(grandTotal);

    return {
      subTotal,
      transport,
      erection,
      taxableTotal,
      gstAmount,
      cgstAmount,
      sgstAmount,
      grandTotal,
      totalInWords,
    };
  }, [editableQuote]);

  if (!quote || !editableQuote) return null;

  const isExFactory = editableQuote.quotation_type === "EX_FACTORY";
  const isTurnkey = editableQuote.quotation_type === "INCLUDING_ERECTION";

  const scrollToPage = (pageId: string) => {
    const el = document.getElementById(pageId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleQuotationTypeChange = (newType: QuotationScopeType) => {
    setEditableQuote((prev: any) => {
      let newTransport = prev.transport_charges ?? prev.transport_cost ?? 0;
      let newErection = prev.erection_charges ?? prev.erection_cost ?? 0;

      if (newType === "EX_FACTORY") {
        newTransport = 0;
        newErection = 0;
      } else if (newType === "SUPPLY_TO_SITE") {
        if (newTransport === 0) newTransport = 15000;
        newErection = 0;
      } else if (newType === "INCLUDING_ERECTION") {
        if (newTransport === 0) newTransport = 15000;
        if (newErection === 0) newErection = 40000;
      }

      return {
        ...prev,
        quotation_type: newType,
        transport_charges: newTransport,
        transport_cost: newTransport,
        erection_charges: newErection,
        erection_cost: newErection,
        terms_delivery: getDeliveryTermsForQuotationType(newType),
        scope_of_work: getScopeOfWorkForQuotationType(newType),
      };
    });
  };

  const handleUpdateItemInPreview = (index: number, field: string, value: any) => {
    setEditableQuote((prev: any) => {
      const items = [...(prev.items_requested || [])];
      if (!items[index]) return prev;

      const item = { ...items[index], [field]: value };
      if (field === "qty" || field === "rate_per_unit" || field === "unit") {
        const isTank = (item.unit || "").toLowerCase().includes("litre") || (prev.product_category === "Water Tank");
        const cap = item.capacity_litres ? Number(item.capacity_litres) : (isTank ? 10500 : undefined);
        const qty = field === "qty" ? Number(value) || 0 : Number(item.qty) || 1;
        const rate = field === "rate_per_unit" ? Number(value) || 0 : Number(item.rate_per_unit) || 0;
        item.taxable_amount = cap ? qty * cap * rate : qty * rate;
      }
      items[index] = item;

      return {
        ...prev,
        items_requested: items,
        ...(index === 0 && field === "qty" ? { qty: value } : {}),
        ...(index === 0 && field === "rate_per_unit" ? { unit_rate: value } : {}),
        ...(index === 0 && field === "unit" ? { unit: value } : {}),
        ...(index === 0 && field === "description" ? { product_name: String(value).split("\n")[0] } : {}),
      };
    });
  };

  const handleResetScope = () => {
    setEditableQuote((prev: any) => ({
      ...prev,
      scope_of_work: getScopeOfWorkForQuotationType(prev.quotation_type || "EX_FACTORY"),
    }));
  };

  const handleAddScopeRow = () => {
    setEditableQuote((prev: any) => ({
      ...prev,
      scope_of_work: [
        ...(prev.scope_of_work || []),
        { item: "Custom site activity / element supply", inclusion: true, exclusion: false },
      ],
    }));
  };

  const handleUpdateScopeItem = (index: number, field: "item" | "inclusion" | "exclusion", value: any) => {
    setEditableQuote((prev: any) => {
      const list = [...(prev.scope_of_work || [])];
      if (field === "inclusion") {
        list[index] = { ...list[index], inclusion: value, exclusion: !value };
      } else if (field === "exclusion") {
        list[index] = { ...list[index], exclusion: value, inclusion: !value };
      } else {
        list[index] = { ...list[index], [field]: value };
      }
      return { ...prev, scope_of_work: list };
    });
  };

  const handleRemoveScopeRow = (index: number) => {
    setEditableQuote((prev: any) => ({
      ...prev,
      scope_of_work: (prev.scope_of_work || []).filter((_: any, i: number) => i !== index),
    }));
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const updated = {
        ...editableQuote,
        sub_total: financialSummary.subTotal,
        transport_charges: financialSummary.transport,
        transport_cost: financialSummary.transport,
        erection_charges: financialSummary.erection,
        erection_cost: financialSummary.erection,
        quote_amount: financialSummary.taxableTotal,
        taxable_amount: financialSummary.taxableTotal,
        tax_amount: financialSummary.gstAmount,
        total_amount: financialSummary.grandTotal,
        signatory_name: editableQuote.signatory_name || "M Somasekar",
        signatory_phone: editableQuote.signatory_phone || "94443 94325",
        signatory_company: editableQuote.signatory_company || "VME PRECAST PRODUCTS",
      };
      await onSaveTerms(updated);
      toast.success("Quotation changes saved successfully");
    } catch (err: any) {
      toast.error(err?.message || "Failed to save changes");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownloadCompletePDF = async () => {
    const pdfData = {
      ...editableQuote,
      items: formItemsRequested,
      items_requested: formItemsRequested,
      sub_total: financialSummary.subTotal,
      transport_charges: financialSummary.transport,
      transport_cost: financialSummary.transport,
      erection_charges: financialSummary.erection,
      erection_cost: financialSummary.erection,
      gst_amount: financialSummary.gstAmount,
      grand_total: financialSummary.grandTotal,
      total_amount: financialSummary.grandTotal,
      quote_amount: financialSummary.taxableTotal,
      signatory_name: editableQuote.signatory_name || "M Somasekar",
      signatory_phone: editableQuote.signatory_phone || "94443 94325",
      signatory_company: editableQuote.signatory_company || "VME PRECAST PRODUCTS",
    };
    const toastId = toast.loading("Generating Official Quotation PDF (Pages 1 – 7)...");
    try {
      await generateCustomerEnquiryPDF(pdfData);
      toast.success(`Official quotation PDF downloaded for ${editableQuote.quote_no || "Quotation"}`, { id: toastId });
    } catch (err: any) {
      console.error(err);
      toast.error(`Failed to export quotation PDF: ${err.message}`, { id: toastId });
    }
  };

  const handlePrintQuotation = async () => {
    setIsPrinting(true);
    const pdfData = {
      ...editableQuote,
      items: formItemsRequested,
      items_requested: formItemsRequested,
      sub_total: financialSummary.subTotal,
      transport_charges: financialSummary.transport,
      transport_cost: financialSummary.transport,
      erection_charges: financialSummary.erection,
      erection_cost: financialSummary.erection,
      gst_amount: financialSummary.gstAmount,
      grand_total: financialSummary.grandTotal,
      total_amount: financialSummary.grandTotal,
      quote_amount: financialSummary.taxableTotal,
      signatory_name: editableQuote.signatory_name || "M Somasekar",
      signatory_phone: editableQuote.signatory_phone || "94443 94325",
      signatory_company: editableQuote.signatory_company || "VME PRECAST PRODUCTS",
    };
    const toastId = toast.loading("Preparing print document (all 7 pages)...");
    try {
      const { blobUrl } = await buildCustomerEnquiryPDFBlob(pdfData);

      let iframe = document.getElementById("quotation-print-frame") as HTMLIFrameElement;
      if (!iframe) {
        iframe = document.createElement("iframe");
        iframe.id = "quotation-print-frame";
        iframe.style.position = "fixed";
        iframe.style.right = "0";
        iframe.style.bottom = "0";
        iframe.style.width = "0";
        iframe.style.height = "0";
        iframe.style.border = "none";
        document.body.appendChild(iframe);
      }

      iframe.src = blobUrl;
      iframe.onload = () => {
        setTimeout(() => {
          try {
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
            toast.dismiss(toastId);
          } catch (e) {
            window.open(blobUrl, "_blank");
            toast.dismiss(toastId);
          } finally {
            setIsPrinting(false);
          }
        }, 400);
      };
    } catch (err: any) {
      console.error(err);
      toast.error(`Print failed: ${err.message}`, { id: toastId });
      setIsPrinting(false);
    }
  };

  const formScopeOfWork = editableQuote.scope_of_work || [];
  const formItemsRequested = editableQuote.items_requested || [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl sm:max-w-6xl w-full max-h-[96vh] p-0 overflow-hidden flex flex-col bg-slate-900 border border-slate-800 text-slate-100 shadow-2xl rounded-xl print:max-h-none print:overflow-visible print:border-none print:bg-white print:p-0 print:shadow-none">
        <style>{`
          @media print {
            body, html {
              background: white !important;
              color: black !important;
              height: auto !important;
              overflow: visible !important;
            }
            header, nav, aside, [role="navigation"], .no-print, [data-radix-focus-guard], .print-hidden {
              display: none !important;
            }
            div[role="dialog"] {
              position: static !important;
              max-height: none !important;
              height: auto !important;
              width: 100% !important;
              max-width: 100% !important;
              overflow: visible !important;
              box-shadow: none !important;
              border: none !important;
              background: white !important;
              inset: auto !important;
              transform: none !important;
              padding: 0 !important;
              margin: 0 !important;
            }
            .document-studio-scroll-area {
              overflow: visible !important;
              height: auto !important;
              max-height: none !important;
              background: white !important;
              padding: 0 !important;
              margin: 0 !important;
            }
            .sales-pdf-page-container {
              page-break-after: always !important;
              break-after: page !important;
              page-break-inside: avoid !important;
              break-inside: avoid !important;
              box-shadow: none !important;
              border: none !important;
              margin-bottom: 0 !important;
              padding: 16px !important;
              width: 100% !important;
              max-width: 100% !important;
              background: white !important;
              min-height: 1000px !important;
            }
            input, textarea, select {
              border: none !important;
              background: transparent !important;
              box-shadow: none !important;
              outline: none !important;
              color: black !important;
            }
          }
        `}</style>

        {/* ========================================================================= */}
        {/* TOP CONTROLS & NAVIGATION BAR */}
        {/* ========================================================================= */}
        <div className="bg-slate-950/95 backdrop-blur-md border-b border-slate-800 px-6 py-3 shrink-0 z-30 shadow-xl print:hidden">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0">
                <FileText className="h-5 w-5 text-blue-400" />
              </div>
              <div>
                <h1 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <span>{editableQuote.quote_no || "Quotation"}</span>
                  {editableQuote.customer_name && (
                    <span className="text-xs font-normal text-slate-400 truncate">
                      — {editableQuote.customer_name}
                    </span>
                  )}
                </h1>
                <p className="text-[11px] text-slate-400">
                  Directly editable 7-page PDF document with live GST calculations.
                </p>
              </div>
            </div>

            {/* QUICK PAGE JUMP PILLS & ACTION BUTTONS */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center bg-slate-900 px-2 py-1 rounded-lg border border-slate-800 text-[11px] text-slate-300 gap-1 overflow-x-auto">
                <span className="font-semibold text-slate-400 mr-1">Jump:</span>
                {[
                  { id: "sales-pdf-page-1", label: "Pg 1: Quote" },
                  { id: "sales-pdf-page-2", label: "Pg 2: Specs" },
                  { id: "sales-pdf-page-3", label: "Pg 3: Terms" },
                  { id: "sales-pdf-page-4", label: "Pg 4: Poster" },
                  { id: "sales-pdf-page-5", label: "Pg 5: Sizes" },
                  { id: "sales-pdf-page-6", label: "Pg 6: Steps" },
                  { id: "sales-pdf-page-7", label: "Pg 7: Photos" },
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => scrollToPage(p.id)}
                    className="px-2 py-0.5 rounded hover:bg-slate-800 hover:text-white font-medium transition-colors"
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <Button
                type="button"
                onClick={handleSave}
                disabled={isSaving}
                variant="outline"
                className="gap-1.5 text-xs border-slate-700 bg-slate-850 hover:bg-slate-800 text-slate-200 h-8.5 font-semibold"
              >
                <Check className="h-3.5 w-3.5 text-blue-400" />
                {isSaving ? "Saving..." : "Save Changes"}
              </Button>

              <Button
                type="button"
                onClick={handlePrintQuotation}
                disabled={isPrinting}
                variant="outline"
                className="gap-1.5 text-xs border-slate-700 bg-slate-850 hover:bg-slate-800 text-slate-200 h-8.5 font-semibold"
              >
                <Printer className="h-3.5 w-3.5 text-slate-400" />
                {isPrinting ? "Printing..." : "Print"}
              </Button>

              <Button
                type="button"
                onClick={handleDownloadCompletePDF}
                className="gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-md h-8.5"
              >
                <Download className="h-3.5 w-3.5" />
                Download PDF
              </Button>

              <div className="h-4 w-px bg-slate-800 mx-0.5" />

              <Button
                variant="ghost"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="h-8 w-8 p-0 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* DOCUMENT CONTAINER - CLEAN WHITE A4 PDF SHEETS STACKED */}
        {/* ========================================================================= */}
        <div className="flex-1 overflow-y-auto px-4 py-8 space-y-12 bg-slate-950 document-studio-scroll-area print:p-0 print:space-y-0 print:bg-white print:overflow-visible">
          <div className="max-w-4xl mx-auto space-y-12 print:space-y-0 print:max-w-none">
            
            {/* ========================================================================= */}
            {/* PAGE 1 OF 7: COMMERCIAL QUOTATION SHEET (EXACT A4 PAPER WITH IN-PLACE EDITING) */}
            {/* ========================================================================= */}
            <div id="sales-pdf-page-1" className="space-y-2 sales-pdf-page-container">
              <div className="flex items-center justify-between px-2 text-xs text-slate-400 font-mono print:hidden">
                <span className="flex items-center gap-1.5 font-bold text-sky-400">
                  <FileText className="h-3.5 w-3.5" /> Page 1 of 7 — Commercial Quotation
                </span>
                <span>Doc Ref: {editableQuote.quote_no || "QUO/26-27/001/1"}</span>
              </div>

              <div className="bg-white text-slate-900 rounded-lg shadow-2xl p-8 sm:p-12 border border-slate-300 font-sans min-h-[1050px] relative flex flex-col justify-between">
                <div>
                  {/* 1. VME HEADER */}
                  <div className="flex items-start justify-between border-b-2 border-slate-800 pb-4 mb-6">
                    <div className="flex items-center gap-3.5">
                      <img
                        src="/vme-logo.png"
                        alt="VME Precast"
                        className="h-12 w-auto object-contain shrink-0"
                        onError={(e) => {
                          (e.target as any).style.display = "none";
                        }}
                      />
                      <div>
                        <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[#153e75] uppercase leading-none">
                          VME Precast Products
                        </h1>
                        <p className="text-[11px] text-slate-700 font-medium leading-tight mt-1">
                          124, Eraiyur Road, Vallam (A) Village, Sriperumbudur, Kanchipuram - 602105, Tamil Nadu, India
                        </p>
                        <p className="text-[10.5px] text-slate-600 font-medium mt-0.5">
                          Tel: +91 94443 94325 | Email: marketing@vmeprecast.co.in | <span className="font-bold text-slate-900 font-mono">GSTIN: 33AATFV6546M1ZB</span>
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <h2 className="text-2xl font-black text-[#153e75] tracking-wider uppercase">
                        QUOTATION
                      </h2>
                    </div>
                  </div>

                  {/* 2. QUOTE TO & METADATA SECTION */}
                  <div className="grid grid-cols-12 gap-6 mb-6">
                    {/* Left: Quote to */}
                    <div className="col-span-12 sm:col-span-7 space-y-1 text-xs">
                      <div className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                        Quote to :
                      </div>
                      <div>
                        <input
                          type="text"
                          value={editableQuote.customer_name || ""}
                          onChange={(e) => setEditableQuote({ ...editableQuote, customer_name: e.target.value })}
                          placeholder="ENTER CUSTOMER / COMPANY NAME"
                          className="w-full font-bold text-sm text-slate-900 border-b border-transparent hover:border-slate-300 focus:border-blue-600 focus:bg-blue-50/40 outline-none py-0.5 transition-colors"
                        />
                      </div>
                      <div>
                        <input
                          type="text"
                          value={editableQuote.address_line1 || ""}
                          onChange={(e) => setEditableQuote({ ...editableQuote, address_line1: e.target.value })}
                          placeholder="Address Line 1"
                          className="w-full text-xs text-slate-700 border-b border-transparent hover:border-slate-300 focus:border-blue-600 focus:bg-blue-50/40 outline-none py-0.5 transition-colors"
                        />
                      </div>
                      <div>
                        <input
                          type="text"
                          value={editableQuote.address_line2 || ""}
                          onChange={(e) => setEditableQuote({ ...editableQuote, address_line2: e.target.value })}
                          placeholder="Address Line 2"
                          className="w-full text-xs text-slate-700 border-b border-transparent hover:border-slate-300 focus:border-blue-600 focus:bg-blue-50/40 outline-none py-0.5 transition-colors"
                        />
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={editableQuote.city || ""}
                          onChange={(e) => setEditableQuote({ ...editableQuote, city: e.target.value })}
                          placeholder="City"
                          className="w-1/3 text-xs text-slate-700 border-b border-transparent hover:border-slate-300 focus:border-blue-600 focus:bg-blue-50/40 outline-none py-0.5 transition-colors"
                        />
                        <input
                          type="text"
                          value={editableQuote.pincode || ""}
                          onChange={(e) => setEditableQuote({ ...editableQuote, pincode: e.target.value })}
                          placeholder="Pin Code"
                          className="w-1/3 text-xs text-slate-700 border-b border-transparent hover:border-slate-300 focus:border-blue-600 focus:bg-blue-50/40 outline-none py-0.5 transition-colors"
                        />
                        <input
                          type="text"
                          value={editableQuote.state || ""}
                          onChange={(e) => setEditableQuote({ ...editableQuote, state: e.target.value })}
                          placeholder="State"
                          className="w-1/3 text-xs text-slate-700 border-b border-transparent hover:border-slate-300 focus:border-blue-600 focus:bg-blue-50/40 outline-none py-0.5 transition-colors"
                        />
                      </div>
                      <div className="pt-1.5 text-xs text-slate-800 flex items-center gap-1">
                        <span className="font-semibold">Dear</span>
                        <select
                          value={editableQuote.contact_salutation || "Mr."}
                          onChange={(e) => setEditableQuote({ ...editableQuote, contact_salutation: e.target.value })}
                          className="text-xs bg-slate-100 rounded px-1 py-0.5 font-medium border border-slate-300 outline-none"
                        >
                          <option value="Mr.">Mr.</option>
                          <option value="Ms.">Ms.</option>
                          <option value="Mrs.">Mrs.</option>
                          <option value="Dr.">Dr.</option>
                          <option value="Er.">Er.</option>
                        </select>
                        <input
                          type="text"
                          value={editableQuote.contact_person || ""}
                          onChange={(e) => setEditableQuote({ ...editableQuote, contact_person: e.target.value })}
                          placeholder="Contact Person Name"
                          className="flex-1 font-semibold text-slate-900 border-b border-transparent hover:border-slate-300 focus:border-blue-600 focus:bg-blue-50/40 outline-none py-0.5 transition-colors"
                        />
                      </div>
                    </div>

                    {/* Right: Quote Metadata */}
                    <div className="col-span-12 sm:col-span-5 bg-slate-50 p-3.5 rounded-lg border border-slate-200 text-xs space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-600">Quote No :</span>
                        <input
                          type="text"
                          readOnly
                          value={editableQuote.quote_no || ""}
                          className="font-mono font-bold text-slate-800 text-right bg-slate-100 border border-slate-300 rounded px-2 py-0.5 w-40 cursor-not-allowed select-none outline-none"
                        />
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-600">Quote Date :</span>
                        <input
                          type="date"
                          value={editableQuote.quote_date || ""}
                          onChange={(e) => setEditableQuote({ ...editableQuote, quote_date: e.target.value })}
                          className="font-mono text-slate-800 text-right bg-white border border-slate-300 rounded px-2 py-0.5 w-40 focus:border-blue-500 outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 3. GOODS TABLE (EXACT CYAN HEADER #b4e3f8) */}
                  <div className="border border-slate-800 rounded-sm overflow-hidden mb-4">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-[#b4e3f8] text-slate-900 font-bold border-b border-slate-800">
                          <th className="py-2 px-2 text-center border-r border-slate-800 w-10">SNo</th>
                          <th className="py-2 px-3 text-left border-r border-slate-800">Description of Goods</th>
                          <th className="py-2 px-2 text-center border-r border-slate-800 w-20">HSN/SAC</th>
                          <th className="py-2 px-2 text-center border-r border-slate-800 w-16">UOM</th>
                          <th className="py-2 px-2 text-center border-r border-slate-800 w-14">Qty</th>
                          <th className="py-2 px-2 text-right border-r border-slate-800 w-20">Price</th>
                          <th className="py-2 px-3 text-right w-28">Taxable Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-300 text-slate-800">
                        {formItemsRequested.map((item: any, idx: number) => (
                          <tr key={idx} className="hover:bg-blue-50/40 transition-colors">
                            <td className="py-2.5 px-2 text-center font-bold border-r border-slate-300 align-top">
                              {idx + 1}
                            </td>
                            <td className="py-2.5 px-3 border-r border-slate-300 align-top">
                              <textarea
                                rows={2}
                                value={item.description || item.product_name || ""}
                                onChange={(e) => handleUpdateItemInPreview(idx, "description", e.target.value)}
                                className="w-full text-xs font-semibold text-slate-900 bg-transparent border-none focus:bg-white focus:ring-1 focus:ring-blue-500 rounded p-1 resize-none outline-none leading-relaxed"
                              />
                            </td>
                            <td className="py-2.5 px-2 text-center font-mono border-r border-slate-300 align-top">
                              <input
                                type="text"
                                value={item.hsn_sac || "68109100"}
                                onChange={(e) => handleUpdateItemInPreview(idx, "hsn_sac", e.target.value)}
                                className="w-full text-center font-mono text-xs bg-transparent focus:bg-white border-none rounded p-1 outline-none"
                              />
                            </td>
                            <td className="py-2.5 px-2 text-center font-medium border-r border-slate-300 align-top">
                              <input
                                type="text"
                                value={item.unit || "Litres"}
                                onChange={(e) => handleUpdateItemInPreview(idx, "unit", e.target.value)}
                                className="w-full text-center text-xs bg-transparent focus:bg-white border-none rounded p-1 outline-none"
                              />
                            </td>
                            <td className="py-2.5 px-2 text-center font-bold border-r border-slate-300 align-top">
                              <input
                                type="number"
                                min="1"
                                value={item.qty || 1}
                                onChange={(e) => handleUpdateItemInPreview(idx, "qty", parseFloat(e.target.value) || 1)}
                                className="w-full text-center font-bold font-mono text-xs bg-transparent focus:bg-white border-none rounded p-1 outline-none"
                              />
                            </td>
                            <td className="py-2.5 px-2 text-right font-bold border-r border-slate-300 align-top">
                              <input
                                type="number"
                                step="0.5"
                                value={item.rate_per_unit || item.price || 15}
                                onChange={(e) => handleUpdateItemInPreview(idx, "rate_per_unit", parseFloat(e.target.value) || 0)}
                                className="w-full text-right font-bold font-mono text-xs bg-transparent focus:bg-white border-none rounded p-1 outline-none text-emerald-700"
                              />
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold font-mono text-slate-900 align-top">
                              ₹ {Number(item.taxable_amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                          </tr>
                        ))}

                        {formItemsRequested.length === 0 && (
                          <tr>
                            <td colSpan={7} className="py-8 text-center text-slate-400 italic">
                              No line items in quotation. Configure products in the form.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* 4. TOTALS SUMMARY TABLE */}
                  <div className="border border-slate-800 rounded-sm overflow-hidden mb-4">
                    <div className="divide-y divide-slate-300 text-xs">
                      {/* Sub Total */}
                      <div className="flex justify-between items-center py-2 px-4 bg-slate-50">
                        <span className="font-bold text-slate-700">Sub Total</span>
                        <span className="font-mono font-bold text-slate-900 text-sm">
                          ₹ {financialSummary.subTotal.toLocaleString("en-IN")}
                        </span>
                      </div>

                      {editableQuote.rates_all_inclusive === true && (
                        <div className="py-1.5 px-4 bg-emerald-50 text-[11px] font-semibold text-emerald-800">
                          {editableQuote.rate_inclusion_note || "Rate inclusive of transportation to site & erection"} — all-inclusive rate per litre, no separate charges.
                        </div>
                      )}

                      {/* Transportation Charges */}
                      {editableQuote.rates_all_inclusive !== true && (
                      <div className="flex justify-between items-center py-1.5 px-4 bg-white">
                        <span className="font-semibold text-slate-700">Transportation Charges</span>
                        <div className="flex items-center gap-1">
                          <span className="text-slate-400 font-mono">₹</span>
                          <input
                            type="number"
                            value={editableQuote.transport_charges ?? editableQuote.transport_cost ?? 0}
                            onChange={(e) =>
                              setEditableQuote({
                                ...editableQuote,
                                transport_charges: parseFloat(e.target.value) || 0,
                                transport_cost: parseFloat(e.target.value) || 0,
                              })
                            }
                            placeholder="0"
                            className="font-mono text-right font-semibold text-xs border border-slate-300 rounded px-2 py-0.5 w-28 outline-none focus:border-blue-500"
                          />
                        </div>
                      </div>

                      )}

                      {/* Erection & Site Installation Charges */}
                      {editableQuote.rates_all_inclusive !== true && (isTurnkey || financialSummary.erection > 0 || editableQuote.quotation_type === "INCLUDING_ERECTION") && (
                        <div className="flex justify-between items-center py-1.5 px-4 bg-slate-50 border-t border-slate-200">
                          <span className="font-semibold text-slate-700">Erection & Installation Charges</span>
                          <div className="flex items-center gap-1">
                            <span className="text-slate-400 font-mono">₹</span>
                            <input
                              type="number"
                              value={editableQuote.erection_charges ?? editableQuote.erection_cost ?? financialSummary.erection ?? 0}
                              onChange={(e) =>
                                setEditableQuote({
                                  ...editableQuote,
                                  erection_charges: parseFloat(e.target.value) || 0,
                                  erection_cost: parseFloat(e.target.value) || 0,
                                })
                              }
                              placeholder="0"
                              className="font-mono text-right font-semibold text-xs border border-slate-300 rounded px-2 py-0.5 w-28 outline-none focus:border-blue-500"
                            />
                          </div>
                        </div>
                      )}

                      {/* GST @ 18% */}
                      <div className="flex justify-between items-center py-2 px-4 bg-slate-50">
                        <div>
                          <span className="font-bold text-slate-700">GST @ 18%</span>
                        </div>
                        <span className="font-mono font-bold text-slate-900 text-sm">
                          ₹ {financialSummary.gstAmount.toLocaleString("en-IN")}
                        </span>
                      </div>

                      {/* Grand Total */}
                      <div className="flex justify-between items-center py-2.5 px-4 bg-sky-50/80 border-t-2 border-slate-800">
                        <span className="font-black text-slate-900 text-sm uppercase tracking-wide">
                          Total Amount (INR)
                        </span>
                        <span className="font-mono font-black text-slate-900 text-base">
                          ₹ {financialSummary.grandTotal.toLocaleString("en-IN")}.00
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 5. TOTAL IN WORDS */}
                  <div className="border border-slate-800 rounded-sm p-3 mb-6 bg-slate-50 flex items-start gap-2 text-xs">
                    <span className="font-bold text-slate-900 whitespace-nowrap">Total (in words):</span>
                    <span className="font-semibold text-slate-800 capitalize">
                      {financialSummary.totalInWords} Only
                    </span>
                  </div>

                  {/* 6. TERMS, GREETING & SIGN-OFF */}
                  <div className="grid grid-cols-12 gap-6 text-xs text-slate-800 mb-6">
                    <div className="col-span-12 sm:col-span-6 space-y-1">
                      <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wider">
                        Terms & Conditions
                      </h4>
                      <p className="text-[11px] text-slate-600">Thanks for your valuable enquiry,</p>
                      <p className="text-[11px] text-slate-600">With regards,</p>
                      <div className="pt-2 space-y-1">
                        <div>
                          <input
                            type="text"
                            value={editableQuote.signatory_name ?? "M Somasekar"}
                            onChange={(e) => setEditableQuote({ ...editableQuote, signatory_name: e.target.value })}
                            placeholder="Signatory Name"
                            className="font-bold text-slate-900 border-b border-transparent hover:border-slate-300 focus:border-blue-600 focus:bg-blue-50/40 outline-none w-full max-w-[260px] text-xs py-0.5"
                          />
                        </div>
                        <div className="font-bold text-[#153e75] text-xs">
                          {editableQuote.signatory_company || "VME PRECAST PRODUCTS"}
                        </div>
                        <div className="flex items-center gap-1 text-[11px] text-slate-600">
                          <span className="font-medium text-slate-700">Phone:</span>
                          <input
                            type="text"
                            value={editableQuote.signatory_phone ?? "94443 94325"}
                            onChange={(e) => setEditableQuote({ ...editableQuote, signatory_phone: e.target.value })}
                            placeholder="Phone Number"
                            className="font-medium text-slate-800 border-b border-transparent hover:border-slate-300 focus:border-blue-600 focus:bg-blue-50/40 outline-none w-40 text-[11px] py-0.5"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="col-span-12 sm:col-span-6 bg-slate-50 p-3 rounded border border-slate-200 space-y-2">
                      <div>
                        <label className="text-[10px] font-bold text-slate-600 uppercase">Quote Validity</label>
                        <input
                          type="text"
                          value={editableQuote.terms_validity || "21 Working Days"}
                          onChange={(e) => setEditableQuote({ ...editableQuote, terms_validity: e.target.value })}
                          className="w-full text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded px-2 py-0.5 mt-0.5 focus:border-blue-500 outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-600 uppercase">Delivery Time</label>
                        <textarea
                          rows={2}
                          value={editableQuote.terms_delivery || getDeliveryTermsForQuotationType(editableQuote.quotation_type)}
                          onChange={(e) => setEditableQuote({ ...editableQuote, terms_delivery: e.target.value })}
                          className="w-full text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded px-2 py-0.5 mt-0.5 resize-none leading-relaxed focus:border-blue-500 outline-none"
                        />
                      </div>
                      {(editableQuote.special_notes || editableQuote.special_notes === "") && (
                        <div>
                          <label className="text-[10px] font-bold text-slate-600 uppercase">Special Notes &amp; Commercial Conditions</label>
                          <textarea
                            rows={2}
                            value={editableQuote.special_notes || ""}
                            placeholder="Optional special notes / commercial conditions"
                            onChange={(e) => setEditableQuote({ ...editableQuote, special_notes: e.target.value })}
                            className="w-full text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded px-2 py-0.5 mt-0.5 resize-none leading-relaxed focus:border-blue-500 outline-none"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* 7. OFFICIAL FOOTER */}
                <div className="pt-4 border-t border-slate-400 text-center text-[10px] text-slate-600 space-y-0.5">
                  <p className="font-medium">
                    124, Eraiyur Road, Vallam (A) Village, Sriperumbudur, Kanchipuram - 602105, Tamil Nadu, India
                  </p>
                  <p>
                    Tel: +91 94443 94325 | E-mail: marketing@vmeprecast.co.in | Website: www.vmeprecast.co.in
                  </p>
                  <p className="text-[9px] text-slate-400 italic">
                    This is a system generated quote hence signature is not required.
                  </p>
                </div>
              </div>
            </div>

            {/* ========================================================================= */}
            {/* PAGE 2 OF 7: GENERAL MATERIAL SPEC & SCOPE OF WORK (INCLUSIONS/EXCLUSIONS)*/}
            {/* ========================================================================= */}
            <div id="sales-pdf-page-2" className="space-y-2 sales-pdf-page-container">
              <div className="flex items-center justify-between px-2 text-xs text-slate-400 font-mono print:hidden">
                <span className="flex items-center gap-1.5 font-bold text-sky-400">
                  <FileText className="h-3.5 w-3.5" /> Page 2 of 7 — Material Specifications & Scope of Work
                </span>
                <span>Doc Ref: {editableQuote.quote_no || "QUO/26-27/001/1"}</span>
              </div>

              <div className="bg-white text-slate-900 rounded-lg shadow-2xl p-8 sm:p-12 border border-slate-300 font-sans min-h-[1050px] flex flex-col justify-between">
                <div>
                  {/* Header */}
                  <div className="flex items-center justify-between border-b-2 border-slate-800 pb-3 mb-6">
                    <div className="flex items-center gap-3">
                      <img src="/vme-logo.png" alt="VME Precast" className="h-10 w-auto object-contain" />
                      <h2 className="text-xl font-bold text-[#153e75]">VME PRECAST PRODUCTS</h2>
                    </div>
                    <h3 className="text-lg font-bold text-[#153e75]">QUOTATION - PAGE 2</h3>
                  </div>

                  <div className="space-y-4 text-xs text-slate-800 leading-relaxed">
                    {/* Taxes */}
                    <div>
                      <span className="font-bold text-slate-900">Taxes - </span>
                      <span className="text-slate-700">
                        GST % is as per the current government norms. If there is any increase in tax or levies proposed by the state or central government subsequent to the date of our quote and during the contract period and extended period if any the same shall be paid to as per the actual.
                      </span>
                    </div>

                    {/* General Material Specification */}
                    <div className="bg-slate-50 p-3 rounded border border-slate-200 space-y-1.5">
                      <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px]">
                        General Material Specification (Editable)
                      </h4>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-700">• Concrete:</span>
                          <input
                            type="text"
                            value={editableQuote.material_concrete_grade || "Concrete – M40 to M60 Grade (High durability watertight mix)"}
                            onChange={(e) => setEditableQuote({ ...editableQuote, material_concrete_grade: e.target.value })}
                            className="flex-1 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded px-2 py-0.5 outline-none focus:border-blue-500"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-700">• Steel:</span>
                          <input
                            type="text"
                            value={editableQuote.material_steel_grade || "Steel – Fe500 / Fe550 Grade thermo-mechanically treated rebar"}
                            onChange={(e) => setEditableQuote({ ...editableQuote, material_steel_grade: e.target.value })}
                            className="flex-1 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded px-2 py-0.5 outline-none focus:border-blue-500"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Payment Terms */}
                    <div className="bg-slate-50 p-3 rounded border border-slate-200 space-y-1.5">
                      <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px]">
                        Payment Terms (Editable)
                      </h4>
                      <div className="space-y-1">
                        <input
                          type="text"
                          value={editableQuote.payment_terms_advance || "a.  75% advance along with work order."}
                          onChange={(e) => setEditableQuote({ ...editableQuote, payment_terms_advance: e.target.value })}
                          className="w-full text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded px-2 py-0.5 outline-none focus:border-blue-500"
                        />
                        <input
                          type="text"
                          value={editableQuote.payment_terms_balance || "b.  Balance 25% amount to be released on the readiness of goods."}
                          onChange={(e) => setEditableQuote({ ...editableQuote, payment_terms_balance: e.target.value })}
                          className="w-full text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded px-2 py-0.5 outline-none focus:border-blue-500"
                        />
                      </div>
                    </div>

                    {/* Specifications */}
                    <div>
                      <span className="font-bold text-slate-900">Specifications – </span>
                      <span className="text-slate-700 font-medium">
                        refer the &quot;Tank Brochure&quot; attached along with this quote.
                      </span>
                    </div>

                    {/* Scope of Work Table */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <div>
                          <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px]">
                            Scope of Work (Inclusion / Exclusion Matrix):
                          </h4>
                          <p className="text-[11px] text-slate-600">
                            Click buttons to toggle Inclusion / Exclusion:
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={handleResetScope}
                            className="h-6 text-[10px] gap-1 px-2 text-slate-600 border-slate-300 hover:bg-slate-100"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Reset
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            onClick={handleAddScopeRow}
                            className="h-6 text-[10px] gap-1 px-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                          >
                            <Plus className="h-3 w-3" />
                            Add Row
                          </Button>
                        </div>
                      </div>

                      <div className="border border-slate-800 rounded-sm overflow-hidden shadow-xs">
                        <table className="w-full text-[11px] border-collapse">
                          <thead>
                            <tr className="bg-slate-100 text-slate-900 font-bold border-b border-slate-800">
                              <th className="py-2 px-2 text-center border-r border-slate-800 w-10">SNo</th>
                              <th className="py-2 px-3 text-left border-r border-slate-800">Scope Item Description</th>
                              <th className="py-2 px-2 text-center border-r border-slate-800 w-24">Inclusion</th>
                              <th className="py-2 px-2 text-center border-r border-slate-800 w-24">Exclusion</th>
                              <th className="py-2 px-1 text-center w-10">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-300">
                            {formScopeOfWork.map((row: any, i: number) => (
                              <tr key={i} className="hover:bg-blue-50/30 transition-colors">
                                <td className="py-1.5 px-2 text-center font-mono font-medium text-slate-600 border-r border-slate-300 align-middle">
                                  {i + 1}
                                </td>
                                <td className="py-1 px-2 border-r border-slate-300 align-middle">
                                  <input
                                    type="text"
                                    value={row.item}
                                    onChange={(e) => handleUpdateScopeItem(i, "item", e.target.value)}
                                    className="w-full text-xs font-medium text-slate-900 bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-blue-400 rounded px-1.5 py-0.5 outline-none transition-colors"
                                    placeholder="Enter scope item..."
                                  />
                                </td>
                                <td className="py-1 px-2 text-center border-r border-slate-300 align-middle">
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateScopeItem(i, "inclusion", !row.inclusion)}
                                    className={`w-full py-0.5 px-1.5 rounded text-xs font-bold transition-all ${
                                      row.inclusion
                                        ? "bg-emerald-100 text-emerald-800 border border-emerald-300 shadow-xs"
                                        : "bg-slate-100 text-slate-400 border border-slate-200 hover:text-emerald-700 hover:bg-emerald-50"
                                    }`}
                                    title="Toggle Inclusion"
                                  >
                                    {row.inclusion ? "✓ Yes" : "—"}
                                  </button>
                                </td>
                                <td className="py-1 px-2 text-center border-r border-slate-300 align-middle">
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateScopeItem(i, "exclusion", !row.exclusion)}
                                    className={`w-full py-0.5 px-1.5 rounded text-xs font-bold transition-all ${
                                      row.exclusion
                                        ? "bg-rose-100 text-rose-800 border border-rose-300 shadow-xs"
                                        : "bg-slate-100 text-slate-400 border border-slate-200 hover:text-rose-700 hover:bg-rose-50"
                                    }`}
                                    title="Toggle Exclusion"
                                  >
                                    {row.exclusion ? "✓ Yes" : "—"}
                                  </button>
                                </td>
                                <td className="py-1 px-1 text-center align-middle">
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveScopeRow(i)}
                                    className="p-1 text-slate-400 hover:text-rose-600 rounded hover:bg-rose-50 transition-colors"
                                    title="Delete scope row"
                                  >
                                    <Trash2 className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Notes */}
                    <div className="space-y-1 text-[11px] text-slate-700">
                      <p className="font-bold text-slate-900">Note:</p>
                      <p>a. Apart from the above points, production will commence upon signing the drawing and spec sheet.</p>
                      <p>b. If there are any special requirements, the same has to be mentioned in the spec sheet.</p>
                      <p>c. Any additions subsequent to the signing of the spec sheet and commencement of production will not be entertained.</p>
                    </div>

                    {/* Terms when VME does transport */}
                    <div className="space-y-1 text-[11px] text-slate-700">
                      <p className="font-bold text-slate-900">Terms and conditions when VME does the transport and erection:</p>
                      <p>a. If the truck idles at site on account of the client, actual idling charges claimed by the transporter will be passed on.</p>
                      <p>b. Erection of all the Tanks have to be done at one time, to avoid high crane costs.</p>
                      <p>c. If any delay on account of the client, then additional shift charges claimed by crane vendor shall be paid by client.</p>
                      <p>d. Quoted rate is based on considering two 20 tonne capacity crane for one shift. Extra charges borne by client.</p>
                    </div>
                  </div>
                </div>

                {/* Footer */}
                <div className="pt-4 border-t border-slate-400 text-center text-[10px] text-slate-600">
                  <p>124, Eraiyur Road, Vallam (A) Village, Sriperumbudur, Kanchipuram - 602105, Tamil Nadu | www.vmeprecast.co.in</p>
                </div>
              </div>
            </div>

            {/* ========================================================================= */}
            {/* PAGE 3 OF 7: ADDITIONAL TERMS, DELAYS & JURISDICTION                      */}
            {/* ========================================================================= */}
            <div id="sales-pdf-page-3" className="space-y-2 sales-pdf-page-container">
              <div className="flex items-center justify-between px-2 text-xs text-slate-400 font-mono print:hidden">
                <span className="flex items-center gap-1.5 font-bold text-sky-400">
                  <FileText className="h-3.5 w-3.5" /> Page 3 of 7 — Additional Terms & Site Conditions
                </span>
                <span>Doc Ref: {editableQuote.quote_no || "QUO/26-27/001/1"}</span>
              </div>

              <div className="bg-white text-slate-900 rounded-lg shadow-2xl p-8 sm:p-12 border border-slate-300 font-sans min-h-[1050px] flex flex-col justify-between">
                <div>
                  {/* Header */}
                  <div className="flex items-center justify-between border-b-2 border-slate-800 pb-3 mb-6">
                    <div className="flex items-center gap-3">
                      <img src="/vme-logo.png" alt="VME Precast" className="h-10 w-auto object-contain" />
                      <h2 className="text-xl font-bold text-[#153e75]">VME PRECAST PRODUCTS</h2>
                    </div>
                    <h3 className="text-lg font-bold text-[#153e75]">QUOTATION - PAGE 3</h3>
                  </div>

                  <div className="space-y-4 text-xs text-slate-800 leading-relaxed">
                    {/* Delays */}
                    <div className="space-y-1">
                      <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px]">Delays:</h4>
                      <p>
                        Any delay in providing drawing clearances, delay in issuing Work Order, Site not being ready, delay in clearing payments as per payment terms will directly affect the project schedule and VME shall not be responsible for any damages or penalties due to such delays.
                      </p>
                    </div>

                    {/* Quality & Warranty */}
                    <div className="space-y-1">
                      <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px]">Quality & Warranty:</h4>
                      <p>
                        All elements are cast in state-of-the-art precision steel moulds with M40/M60 grade concrete and Fe500/550 steel rebars. Water tanks are manufactured under strict QA/QC compliance. Standard manufacturer warranty of 10 years applies to structural integrity when installed and backfilled as per VME technical engineering manuals.
                      </p>
                    </div>

                    {/* Force Majeure */}
                    <div className="space-y-1">
                      <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px]">Force Majeure:</h4>
                      <p>
                        VME shall not be liable for failure to perform its obligations if such failure is as a result of Acts of God (including fire, flood, earthquake, storm, or other natural disaster), war, invasion, act of foreign enemies, civil war, rebellion, revolution, terrorist activities, nationalization, government sanction, blockage, embargo, labor dispute, strike, lockout or interruption or failure of electricity or telephone service.
                      </p>
                    </div>

                    {/* Dispute Resolution & Jurisdiction */}
                    <div className="space-y-1">
                      <h4 className="font-bold text-slate-900 uppercase tracking-wider text-[11px]">Dispute Resolution & Jurisdiction:</h4>
                      <p>
                        Any dispute arising out of or in connection with this contract shall be subject to the exclusive jurisdiction of the competent courts in Sriperumbudur / Chennai, Tamil Nadu.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Footer */}
                <div className="pt-4 border-t border-slate-400 text-center text-[10px] text-slate-600">
                  <p>124, Eraiyur Road, Vallam (A) Village, Sriperumbudur, Kanchipuram - 602105, Tamil Nadu | www.vmeprecast.co.in</p>
                </div>
              </div>
            </div>

            {/* ========================================================================= */}
            {/* PAGE 4 OF 7: OFFICIAL MARKETING POSTER & ADVANTAGES COVER                */}
            {/* ========================================================================= */}
            <div id="sales-pdf-page-4" className="space-y-2 sales-pdf-page-container">
              <div className="flex items-center justify-between px-2 text-xs text-slate-400 font-mono print:hidden">
                <span className="flex items-center gap-1.5 font-bold text-amber-400">
                  <BookOpen className="h-3.5 w-3.5" /> Page 4 of 7 — Official Brochure Cover & Advantages
                </span>
                <span>VME Precast Water Tanks</span>
              </div>

              <div className="bg-white rounded-lg shadow-2xl p-4 sm:p-6 border border-slate-300">
                <div className="rounded-lg overflow-hidden border border-slate-200 bg-slate-50 flex items-center justify-center">
                  <img
                    src={brochureCoverImg}
                    alt="VME Precast Water Tanks Official Poster"
                    className="w-full h-auto object-contain max-h-[1050px] shadow-sm rounded"
                  />
                </div>
              </div>
            </div>

            {/* ========================================================================= */}
            {/* PAGE 5 OF 7: ABOUT VME TANKS & CAPACITIES / SIZES DIAGRAM SHEET           */}
            {/* ========================================================================= */}
            <div id="sales-pdf-page-5" className="space-y-2 sales-pdf-page-container">
              <div className="flex items-center justify-between px-2 text-xs text-slate-400 font-mono print:hidden">
                <span className="flex items-center gap-1.5 font-bold text-amber-400">
                  <BookOpen className="h-3.5 w-3.5" /> Page 5 of 7 — Capacities, Sizes & Engineering Dimensions Diagram
                </span>
                <span>Water Tanks Capacity Matrix</span>
              </div>

              <div className="bg-white rounded-lg shadow-2xl p-4 sm:p-6 border border-slate-300">
                <div className="rounded-lg overflow-hidden border border-slate-200 bg-slate-50 flex items-center justify-center">
                  <img
                    src={dimensionsDiagramImg}
                    alt="Capacities & Dimension Diagrams"
                    className="w-full h-auto object-contain max-h-[1050px] shadow-sm rounded"
                  />
                </div>
              </div>
            </div>

            {/* ========================================================================= */}
            {/* PAGE 6 OF 7: 3-STEPS INSTALLATION PROCESS & MATERIAL SPECIFICATIONS       */}
            {/* ========================================================================= */}
            <div id="sales-pdf-page-6" className="space-y-2 sales-pdf-page-container">
              <div className="flex items-center justify-between px-2 text-xs text-slate-400 font-mono print:hidden">
                <span className="flex items-center gap-1.5 font-bold text-amber-400">
                  <BookOpen className="h-3.5 w-3.5" /> Page 6 of 7 — 3 Steps Installation Guidelines & Technical Specs
                </span>
                <span>Installation & Quality Standards</span>
              </div>

              <div className="bg-white rounded-lg shadow-2xl p-4 sm:p-6 border border-slate-300">
                <div className="rounded-lg overflow-hidden border border-slate-200 bg-slate-50 flex items-center justify-center">
                  <img
                    src={installationStepsImg}
                    alt="3 STEPS Hassle Free Installation & Technical Specs"
                    className="w-full h-auto object-contain max-h-[1050px] shadow-sm rounded"
                  />
                </div>
              </div>
            </div>

            {/* ========================================================================= */}
            {/* PAGE 7 OF 7: REAL TANK INSTALLATION GALLERY & PRECAST BENEFITS            */}
            {/* ========================================================================= */}
            <div id="sales-pdf-page-7" className="space-y-2 sales-pdf-page-container">
              <div className="flex items-center justify-between px-2 text-xs text-slate-400 font-mono print:hidden">
                <span className="flex items-center gap-1.5 font-bold text-amber-400">
                  <BookOpen className="h-3.5 w-3.5" /> Page 7 of 7 — Real Tank Projects Showcase Gallery & Benefits
                </span>
                <span>9-Panel Real Photo Showcase</span>
              </div>

              <div className="bg-white rounded-lg shadow-2xl p-4 sm:p-6 border border-slate-300">
                <div className="rounded-lg overflow-hidden border border-slate-200 bg-slate-50 flex items-center justify-center">
                  <img
                    src={galleryBenefitsImg}
                    alt="Real Tank Installation Showcase Gallery & Benefits"
                    className="w-full h-auto object-contain max-h-[1050px] shadow-sm rounded"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
