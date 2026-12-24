// Precast Industry Templates and Master Cost Elements for Cost Centre Hierarchy

export interface AccountingHeadMasterItem {
  id: string;
  code: string;
  name: string;
  category: 
    | "DIRECT_MATERIAL"
    | "DIRECT_LABOUR"
    | "SUBCONTRACT"
    | "EQUIPMENT_PLANT"
    | "TRANSPORT_LOGISTICS"
    | "SITE_OVERHEADS"
    | "FACTORY_OVERHEADS"
    | "DEPRECIATION"
    | "REVENUE_BILLING";
  description: string;
  is_active: boolean;
}

export interface TemplateNode {
  segment_code: string;
  name: string;
  centre_type: "PROFIT_CENTRE" | "COST_CENTRE";
  is_allocation_pool?: boolean;
  allocation_basis?: "EQUAL_SPLIT" | "BY_QUANTITY" | "BY_VALUE" | "BY_MANUAL_RATIO" | "BY_AREA";
  default_budget_percentage?: number; // % of total project budget
  children?: TemplateNode[];
}

export interface PrecastIndustryTemplate {
  id: string;
  name: string;
  description: string;
  project_type: "HOSTEL_RESIDENTIAL" | "COMMERCIAL_BUILDING" | "INFRASTRUCTURE_TANKS" | "CUSTOM";
  default_towers: string[];
  nodes: TemplateNode[];
}

// 1. STANDARD GLOBAL ACCOUNTING HEADS (Cost Elements Master)
export const DEFAULT_ACCOUNTING_HEADS: AccountingHeadMasterItem[] = [
  // Direct Materials
  { id: "ah-mat-cem", code: "AH-MAT-CEMENT", name: "Cement (OPC 53 / PPC)", category: "DIRECT_MATERIAL", description: "Standard Portland Cement for precast mix design", is_active: true },
  { id: "ah-mat-agg", code: "AH-MAT-AGGREGATES", name: "Aggregates (10mm, 20mm, M-Sand)", category: "DIRECT_MATERIAL", description: "Fine & coarse aggregates for casting mix", is_active: true },
  { id: "ah-mat-stl", code: "AH-MAT-STEEL", name: "Reinforcement Steel (TMT Rebar / Strands)", category: "DIRECT_MATERIAL", description: "Fe500/Fe550 rebars and HT strands", is_active: true },
  { id: "ah-mat-adm", code: "AH-MAT-ADMIXTURES", name: "Chemical Admixtures & Plasticizers", category: "DIRECT_MATERIAL", description: "High-range water reducers, retarders & accelerators", is_active: true },
  { id: "ah-mat-con", code: "AH-MAT-CONSUMABLES", name: "Grout, Sealants & Shims", category: "DIRECT_MATERIAL", description: "Non-shrink grout, waterproofing sealants, EPDM gaskets", is_active: true },
  
  // Direct Labour
  { id: "ah-lab-cst", code: "AH-LAB-CASTING", name: "Casting Yard Production Labour", category: "DIRECT_LABOUR", description: "Direct casting, pouring, vibrating & finishing team", is_active: true },
  { id: "ah-lab-rbr", code: "AH-LAB-REBAR-TYING", name: "Rebar Bending & Cage Tying Labour", category: "DIRECT_LABOUR", description: "Steel fabrication and cage placement crew", is_active: true },
  { id: "ah-lab-ere", code: "AH-LAB-ERECTION", name: "Site Erection Riggers & Labour", category: "DIRECT_LABOUR", description: "Crane rigging, element alignment & fixing at site", is_active: true },
  
  // Subcontract
  { id: "ah-sub-cst", code: "AH-SUB-CASTING", name: "Subcontract Casting Piece-rate", category: "SUBCONTRACT", description: "Third-party piece-rate production contractor", is_active: true },
  { id: "ah-sub-ere", code: "AH-SUB-ERECTION", name: "Subcontract Crane Erection", category: "SUBCONTRACT", description: "Specialized turnkey erection contractor", is_active: true },
  { id: "ah-sub-jnt", code: "AH-SUB-JOINTING", name: "Subcontract Joint Grouting & Stitching", category: "SUBCONTRACT", description: "Specialist post-erection grouting service", is_active: true },
  
  // Equipment & Plant
  { id: "ah-eqp-crn", code: "AH-EQP-CRANE", name: "Heavy Crane Hire & Operation (Yard/Site)", category: "EQUIPMENT_PLANT", description: "Mobile cranes, crawler cranes and gantries", is_active: true },
  { id: "ah-eqp-btp", code: "AH-EQP-BATCHING", name: "Batching Plant & Concrete Pumps", category: "EQUIPMENT_PLANT", description: "Concrete batching and automated transit mixer operation", is_active: true },
  { id: "ah-eqp-gen", code: "AH-EQP-DG-POWER", name: "DG Generator & Power Supply", category: "EQUIPMENT_PLANT", description: "Diesel generators and site electrification", is_active: true },
  
  // Transport & Logistics
  { id: "ah-trn-trl", code: "AH-TRN-TRAILER", name: "Flatbed Trailer Freight", category: "TRANSPORT_LOGISTICS", description: "Heavy multi-axle trailer transport from yard to site", is_active: true },
  { id: "ah-trn-ful", code: "AH-TRN-FUEL", name: "Transport Diesel & Fuel", category: "TRANSPORT_LOGISTICS", description: "Fuel charges for logistic prime movers", is_active: true },
  { id: "ah-trn-tol", code: "AH-TRN-TOLLS", name: "Toll, Escort & Transit Permits", category: "TRANSPORT_LOGISTICS", description: "Highway tolls and over-dimensional cargo permits", is_active: true },
  
  // Site & Yard Overheads
  { id: "ah-ovh-sup", code: "AH-OVH-SUPERVISION", name: "Site Engineers & QA Supervision", category: "SITE_OVERHEADS", description: "Project management, QA/QC engineers and safety officers", is_active: true },
  { id: "ah-ovh-mob", code: "AH-OVH-MOBILISATION", name: "Site Mobilisation & Setup", category: "SITE_OVERHEADS", description: "Temporary site office, storage yard, barricades and safety nets", is_active: true },
  { id: "ah-ovh-mld", code: "AH-OVH-MOULD-AMORT", name: "Mould Making & Amortisation", category: "FACTORY_OVERHEADS", description: "Steel shuttering mould fabrication and wear amortisation", is_active: true },
  { id: "ah-ovh-wst", code: "AH-OVH-WASTAGE", name: "Quality Rejection & Concrete Wastage", category: "FACTORY_OVERHEADS", description: "Cube failure rejections, chipping and honeycombing repairs", is_active: true },
  
  // Revenue / Billing
  { id: "ah-rev-bil", code: "AH-REV-CLIENT-BILL", name: "Client RA Progress Billing", category: "REVENUE_BILLING", description: "Running account tax invoices raised to client", is_active: true },
  { id: "ah-rev-adv", code: "AH-REV-ADVANCE", name: "Mobilisation Advance Receipt", category: "REVENUE_BILLING", description: "Initial work order advance received from client", is_active: true },
  { id: "ah-rev-ret", code: "AH-REV-RETENTION", name: "Retention Money Release", category: "REVENUE_BILLING", description: "Final retention and defect liability release", is_active: true },
];

// 2. PRECAST INDUSTRY TEMPLATES (Cloneable Blueprints)
export const PRECAST_INDUSTRY_TEMPLATES: PrecastIndustryTemplate[] = [
  {
    id: "tpl-hostel-residential",
    name: "Standard Precast Hostel / Residential Towers",
    description: "Ideal for multi-tower institutional hostels and apartments (e.g. Apollo Girls & Boys Towers). Models Towers as Profit Centres with Production, Logistics, and Site Erection stages.",
    project_type: "HOSTEL_RESIDENTIAL",
    default_towers: ["Girls Tower (GT)", "Boys Tower (BT)"],
    nodes: [
      // Shared Project Level Overhead Pool
      {
        segment_code: "POOL-SHARED",
        name: "Common Site Overheads & Mobilisation Pool",
        centre_type: "COST_CENTRE",
        is_allocation_pool: true,
        allocation_basis: "BY_VALUE",
        default_budget_percentage: 5,
        children: [
          { segment_code: "MOB", name: "Site Mobilisation & Crane Setup", centre_type: "COST_CENTRE" },
          { segment_code: "SUP", name: "Project Management & Supervision", centre_type: "COST_CENTRE" },
          { segment_code: "SAF", name: "Site Safety Harness & Scaffolding", centre_type: "COST_CENTRE" },
        ]
      },
      // Functional Stage Template replicated for each Tower
      {
        segment_code: "PROD",
        name: "Casting Yard Production",
        centre_type: "COST_CENTRE",
        default_budget_percentage: 45,
        children: [
          { segment_code: "WALL", name: "Precast Solid & Cavity Walls", centre_type: "COST_CENTRE" },
          { segment_code: "SLAB", name: "Precast Hollow Core / Solid Slabs", centre_type: "COST_CENTRE" },
          { segment_code: "BEAM", name: "Precast Beams & Lintels", centre_type: "COST_CENTRE" },
          { segment_code: "STAIR", name: "Precast Staircase Flights & Landings", centre_type: "COST_CENTRE" },
          { segment_code: "MOULD", name: "Mould Making & Shuttering Amortisation", centre_type: "COST_CENTRE" },
          { segment_code: "WASTE", name: "Quality Rejection & Repair Wastage", centre_type: "COST_CENTRE" },
        ]
      },
      {
        segment_code: "LOG",
        name: "Logistics & Yard Transport",
        centre_type: "COST_CENTRE",
        default_budget_percentage: 15,
        children: [
          { segment_code: "LOAD", name: "Loading at Casting Yard", centre_type: "COST_CENTRE" },
          { segment_code: "TRANS", name: "Trailer Freight & Diesel Expenses", centre_type: "COST_CENTRE" },
          { segment_code: "UNLOAD", name: "Unloading & Stacking at Site", centre_type: "COST_CENTRE" },
        ]
      },
      {
        segment_code: "ERECT",
        name: "Site Erection & Jointing",
        centre_type: "COST_CENTRE",
        default_budget_percentage: 35,
        children: [
          { segment_code: "CRN-ERECT", name: "Crane Rigging & Erection", centre_type: "COST_CENTRE" },
          { segment_code: "GROUT", name: "Vertical & Horizontal Grouting (Conbextra)", centre_type: "COST_CENTRE" },
          { segment_code: "WELD", name: "Structural Embed Welding & Stitching", centre_type: "COST_CENTRE" },
          { segment_code: "DEMOB", name: "Demobilisation & Pit Cleanup", centre_type: "COST_CENTRE" },
        ]
      }
    ]
  },
  {
    id: "tpl-commercial-building",
    name: "Commercial & Industrial Precast Building",
    description: "Heavy structural precast elements: Heavy Columns, Long-span Beams, Prestressed Slabs, and Architectural Facade Panels.",
    project_type: "COMMERCIAL_BUILDING",
    default_towers: ["Main Commercial Block (MCB)"],
    nodes: [
      {
        segment_code: "PROD",
        name: "Yard Manufacturing",
        centre_type: "COST_CENTRE",
        default_budget_percentage: 50,
        children: [
          { segment_code: "COL", name: "Heavy Multi-storey Columns", centre_type: "COST_CENTRE" },
          { segment_code: "BM", name: "Prestressed Long Span Beams", centre_type: "COST_CENTRE" },
          { segment_code: "HCS", name: "Hollow Core Slab Extrusion", centre_type: "COST_CENTRE" },
          { segment_code: "FAC", name: "Architectural Facade Panels", centre_type: "COST_CENTRE" },
        ]
      },
      {
        segment_code: "LOG",
        name: "Heavy Transit Logistics",
        centre_type: "COST_CENTRE",
        default_budget_percentage: 18,
        children: [
          { segment_code: "PERMIT", name: "Over-dimensional Transit Permits", centre_type: "COST_CENTRE" },
          { segment_code: "ESCORT", name: "Trailer Freight & Escort Vehicles", centre_type: "COST_CENTRE" },
        ]
      },
      {
        segment_code: "ERECT",
        name: "Specialized Erection & Assembly",
        centre_type: "COST_CENTRE",
        default_budget_percentage: 32,
        children: [
          { segment_code: "CRANE-HVY", name: "100T Mobile Crane Erection", centre_type: "COST_CENTRE" },
          { segment_code: "ALIGN", name: "Laser Alignment & Shimming", centre_type: "COST_CENTRE" },
          { segment_code: "POST-TENS", name: "Post-tensioning & Grouting", centre_type: "COST_CENTRE" },
        ]
      }
    ]
  },
  {
    id: "tpl-infrastructure-tanks",
    name: "Precast Modular Water Tanks & Drains Infrastructure",
    description: "Modular precast water tanks (6 KL to 50 KL), U-Drains, Culverts, and Heavy Duty Chamber Covers.",
    project_type: "INFRASTRUCTURE_TANKS",
    default_towers: ["Modular Water Tank Package"],
    nodes: [
      {
        segment_code: "PROD",
        name: "Tank Casting & Waterproof Mix",
        centre_type: "COST_CENTRE",
        default_budget_percentage: 55,
        children: [
          { segment_code: "BASE", name: "Tank Base Slab Module (Watertight M50)", centre_type: "COST_CENTRE" },
          { segment_code: "WALL", name: "Interlocking Tank Wall Segments", centre_type: "COST_CENTRE" },
          { segment_code: "COVER", name: "Heavy Duty Top Cover Slab with Manhole", centre_type: "COST_CENTRE" },
          { segment_code: "CURING", name: "Steam Curing & Ponding Test", centre_type: "COST_CENTRE" },
        ]
      },
      {
        segment_code: "LOG",
        name: "Flatbed Delivery to Site",
        centre_type: "COST_CENTRE",
        default_budget_percentage: 15,
        children: [
          { segment_code: "TRANSP", name: "Dedicated 40ft Trailer Transport", centre_type: "COST_CENTRE" },
        ]
      },
      {
        segment_code: "SITE",
        name: "Pit Lowering & Hydro-testing",
        centre_type: "COST_CENTRE",
        default_budget_percentage: 30,
        children: [
          { segment_code: "CRN-LOWER", name: "20T Crane Pit Lowering", centre_type: "COST_CENTRE" },
          { segment_code: "SEAL", name: "Elastomeric Joint Sealing & Grout", centre_type: "COST_CENTRE" },
          { segment_code: "HYDRO", name: "Water Tightness Hydrostatic Test", centre_type: "COST_CENTRE" },
        ]
      }
    ]
  }
];
