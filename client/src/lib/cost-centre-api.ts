import { DEFAULT_ACCOUNTING_HEADS, PRECAST_INDUSTRY_TEMPLATES, AccountingHeadMasterItem, PrecastIndustryTemplate } from "./precast-templates-data";

export type CostCentreType = "PROFIT_CENTRE" | "COST_CENTRE";
export type AllocationBasis = "EQUAL_SPLIT" | "BY_QUANTITY" | "BY_VALUE" | "BY_MANUAL_RATIO" | "BY_AREA";
export type VoucherType = "EXPENSE" | "PURCHASE" | "PAYROLL" | "CLIENT_RA_INVOICE" | "JOURNAL" | "ALLOCATION";
export type TransactionType = "DEBIT" | "CREDIT";

export interface CostCentreNode {
  id: string;
  code: string; // e.g. "WO-APOLLO", "GT", "GT-PROD", "GT-PROD-WALL"
  name: string;
  parent_id: string | null;
  work_order_id: string; // Root reference
  client_name?: string;
  level: number; // 0 = Root/WorkOrder, 1 = ProfitCentre/Tower, 2 = Stage, 3 = Element
  path: string; // Materialized path, e.g. "/WO-APOLLO/GT/PROD/WALL"
  centre_type: CostCentreType;
  is_leaf: boolean;
  is_allocation_pool: boolean;
  allocation_basis?: AllocationBasis;
  base_budget: number;
  revised_budget: number;
  status: "ACTIVE" | "LOCKED" | "CLOSED";
  accounting_head_id?: string;
  description?: string;
  quantity?: number; // for quantity/area basis allocations (e.g. 4500 m2 / 1200 MT)
  created_at: string;
}

export interface BudgetRevision {
  id: string;
  cost_centre_id: string;
  cost_centre_name: string;
  work_order_id: string;
  revision_no: number;
  revision_date: string;
  old_amount: number;
  new_amount: number;
  variance: number;
  reason: string;
  approved_by: string;
  created_at: string;
}

export interface AllocationSplit {
  target_cost_centre_id: string;
  target_cost_centre_name: string;
  target_path: string;
  ratio_percentage: number;
  allocated_amount: number;
}

export interface CostAllocationBatch {
  id: string;
  batch_no: string;
  run_date: string;
  work_order_id: string;
  pool_cost_centre_id: string;
  pool_name: string;
  pool_path: string;
  total_pool_amount: number;
  allocation_basis: AllocationBasis;
  splits: AllocationSplit[];
  status: "POSTED" | "REVERSED";
  notes?: string;
  created_at: string;
}

export interface CostLedgerTransaction {
  id: string;
  date: string;
  cost_centre_id: string;
  cost_centre_name: string;
  cost_centre_path: string;
  work_order_id: string;
  accounting_head_id: string;
  accounting_head_name: string;
  accounting_head_category: string;
  voucher_no: string;
  voucher_type: VoucherType;
  transaction_type: TransactionType; // DEBIT = Expense, CREDIT = Revenue/Offset
  amount: number;
  notes: string;
  allocation_batch_id?: string;
  created_at: string;
}

export interface ComputedNodeMetrics {
  total_revenue: number;
  total_expense: number;
  net_profit_loss: number;
  margin_percentage: number;
  total_budget: number;
  spent_percentage: number;
  budget_variance: number; // budget - actual expense (positive = under budget)
  rag_status: "GREEN" | "AMBER" | "RED";
  direct_transaction_count: number;
  total_subtree_transactions: number;
}

export interface CostCentreTreeNode extends CostCentreNode {
  children: CostCentreTreeNode[];
  metrics: ComputedNodeMetrics;
}

const STORAGE_KEYS = {
  NODES: "pff_cost_centre_nodes_v2",
  TRANSACTIONS: "pff_cost_ledger_transactions_v2",
  ALLOCATIONS: "pff_cost_allocations_v2",
  REVISIONS: "pff_budget_revisions_v2",
  ACCOUNTING_HEADS: "pff_accounting_heads_v2",
};

// --- INITIAL PRE-POPULATED SEED DATA ---
// High fidelity Precast Company Data for Apollo Hospitals (Girls Tower + Boys Tower)
const INITIAL_NODES: CostCentreNode[] = [
  // LEVEL 0: Work Order (Root)
  {
    id: "wo-apollo-001",
    code: "WO-APOLLO-001",
    name: "Apollo Hospitals - Hostel Campus Infrastructure",
    parent_id: null,
    work_order_id: "wo-apollo-001",
    client_name: "Apollo Hospitals Enterprise Ltd",
    level: 0,
    path: "/WO-APOLLO-001",
    centre_type: "PROFIT_CENTRE",
    is_leaf: false,
    is_allocation_pool: false,
    base_budget: 18500000,
    revised_budget: 19200000,
    status: "ACTIVE",
    description: "Turnkey Precast Design, Supply & Erection for 2 Hostel Towers (G+8) & Common Amenities",
    created_at: "2026-01-10T10:00:00.000Z",
  },

  // Level 1: Shared Cost Allocation Pool (Common Site Overheads)
  {
    id: "cc-shared-pool",
    code: "POOL-SHARED",
    name: "Common Site Overheads & Mobilisation Pool",
    parent_id: "wo-apollo-001",
    work_order_id: "wo-apollo-001",
    level: 1,
    path: "/WO-APOLLO-001/POOL-SHARED",
    centre_type: "COST_CENTRE",
    is_leaf: false,
    is_allocation_pool: true,
    allocation_basis: "BY_VALUE",
    base_budget: 1200000,
    revised_budget: 1250000,
    status: "ACTIVE",
    description: "Shared overhead pool to be apportioned to Girls Tower and Boys Tower",
    created_at: "2026-01-10T10:05:00.000Z",
  },
  {
    id: "cc-shared-mob",
    code: "POOL-MOB",
    name: "Site Mobilisation, Roadways & Setup",
    parent_id: "cc-shared-pool",
    work_order_id: "wo-apollo-001",
    level: 2,
    path: "/WO-APOLLO-001/POOL-SHARED/POOL-MOB",
    centre_type: "COST_CENTRE",
    is_leaf: true,
    is_allocation_pool: false,
    base_budget: 700000,
    revised_budget: 720000,
    status: "ACTIVE",
    accounting_head_id: "ah-ovh-mob",
    created_at: "2026-01-10T10:06:00.000Z",
  },
  {
    id: "cc-shared-sup",
    code: "POOL-SUP",
    name: "Site Engineering QA/QC & PM Supervision",
    parent_id: "cc-shared-pool",
    work_order_id: "wo-apollo-001",
    level: 2,
    path: "/WO-APOLLO-001/POOL-SHARED/POOL-SUP",
    centre_type: "COST_CENTRE",
    is_leaf: true,
    is_allocation_pool: false,
    base_budget: 500000,
    revised_budget: 530000,
    status: "ACTIVE",
    accounting_head_id: "ah-ovh-sup",
    created_at: "2026-01-10T10:07:00.000Z",
  },

  // LEVEL 1: Profit Centre 1 — Girls Tower (GT)
  {
    id: "pc-girls-tower",
    code: "GT",
    name: "Girls Tower (G+8 Precast Hostel)",
    parent_id: "wo-apollo-001",
    work_order_id: "wo-apollo-001",
    level: 1,
    path: "/WO-APOLLO-001/GT",
    centre_type: "PROFIT_CENTRE",
    is_leaf: false,
    is_allocation_pool: false,
    base_budget: 9500000,
    revised_budget: 9800000,
    quantity: 5800, // 5800 m2
    status: "ACTIVE",
    description: "Girls Hostel Tower with 180 Modular Precast Rooms",
    created_at: "2026-01-10T10:10:00.000Z",
  },

  // GT Level 2: Stages
  {
    id: "gt-prod",
    code: "GT-PROD",
    name: "GT - Yard Manufacturing & Casting",
    parent_id: "pc-girls-tower",
    work_order_id: "wo-apollo-001",
    level: 2,
    path: "/WO-APOLLO-001/GT/GT-PROD",
    centre_type: "COST_CENTRE",
    is_leaf: false,
    is_allocation_pool: false,
    base_budget: 4500000,
    revised_budget: 4650000,
    status: "ACTIVE",
    created_at: "2026-01-10T10:11:00.000Z",
  },
  {
    id: "gt-prod-wall",
    code: "GT-PROD-WALL",
    name: "GT Walls (150mm Solid Precast)",
    parent_id: "gt-prod",
    work_order_id: "wo-apollo-001",
    level: 3,
    path: "/WO-APOLLO-001/GT/GT-PROD/GT-PROD-WALL",
    centre_type: "COST_CENTRE",
    is_leaf: true,
    is_allocation_pool: false,
    base_budget: 2400000,
    revised_budget: 2500000,
    status: "ACTIVE",
    accounting_head_id: "ah-mat-cem",
    created_at: "2026-01-10T10:12:00.000Z",
  },
  {
    id: "gt-prod-slab",
    code: "GT-PROD-SLAB",
    name: "GT Slabs (200mm Hollow Core & Solid)",
    parent_id: "gt-prod",
    work_order_id: "wo-apollo-001",
    level: 3,
    path: "/WO-APOLLO-001/GT/GT-PROD/GT-PROD-SLAB",
    centre_type: "COST_CENTRE",
    is_leaf: true,
    is_allocation_pool: false,
    base_budget: 1500000,
    revised_budget: 1550000,
    status: "ACTIVE",
    accounting_head_id: "ah-mat-stl",
    created_at: "2026-01-10T10:13:00.000Z",
  },
  {
    id: "gt-prod-mould",
    code: "GT-PROD-MOULD",
    name: "GT Mould Making & Tooling Amortisation",
    parent_id: "gt-prod",
    work_order_id: "wo-apollo-001",
    level: 3,
    path: "/WO-APOLLO-001/GT/GT-PROD/GT-PROD-MOULD",
    centre_type: "COST_CENTRE",
    is_leaf: true,
    is_allocation_pool: false,
    base_budget: 600000,
    revised_budget: 600000,
    status: "ACTIVE",
    accounting_head_id: "ah-ovh-mld",
    created_at: "2026-01-10T10:14:00.000Z",
  },

  {
    id: "gt-log",
    code: "GT-LOG",
    name: "GT - Logistics & Trailer Freight",
    parent_id: "pc-girls-tower",
    work_order_id: "wo-apollo-001",
    level: 2,
    path: "/WO-APOLLO-001/GT/GT-LOG",
    centre_type: "COST_CENTRE",
    is_leaf: false,
    is_allocation_pool: false,
    base_budget: 1400000,
    revised_budget: 1450000,
    status: "ACTIVE",
    created_at: "2026-01-10T10:15:00.000Z",
  },
  {
    id: "gt-log-freight",
    code: "GT-LOG-FREIGHT",
    name: "GT Trailer Transit & Diesel",
    parent_id: "gt-log",
    work_order_id: "wo-apollo-001",
    level: 3,
    path: "/WO-APOLLO-001/GT/GT-LOG/GT-LOG-FREIGHT",
    centre_type: "COST_CENTRE",
    is_leaf: true,
    is_allocation_pool: false,
    base_budget: 1400000,
    revised_budget: 1450000,
    status: "ACTIVE",
    accounting_head_id: "ah-trn-trl",
    created_at: "2026-01-10T10:16:00.000Z",
  },

  {
    id: "gt-erect",
    code: "GT-ERECT",
    name: "GT - Site Erection & Joint Grouting",
    parent_id: "pc-girls-tower",
    work_order_id: "wo-apollo-001",
    level: 2,
    path: "/WO-APOLLO-001/GT/GT-ERECT",
    centre_type: "COST_CENTRE",
    is_leaf: false,
    is_allocation_pool: false,
    base_budget: 3600000,
    revised_budget: 3700000,
    status: "ACTIVE",
    created_at: "2026-01-10T10:17:00.000Z",
  },
  {
    id: "gt-erect-crane",
    code: "GT-ERECT-CRN",
    name: "GT Heavy 80T Crane Operation & Rigging",
    parent_id: "gt-erect",
    work_order_id: "wo-apollo-001",
    level: 3,
    path: "/WO-APOLLO-001/GT/GT-ERECT/GT-ERECT-CRN",
    centre_type: "COST_CENTRE",
    is_leaf: true,
    is_allocation_pool: false,
    base_budget: 2200000,
    revised_budget: 2250000,
    status: "ACTIVE",
    accounting_head_id: "ah-eqp-crn",
    created_at: "2026-01-10T10:18:00.000Z",
  },
  {
    id: "gt-erect-grout",
    code: "GT-ERECT-GRT",
    name: "GT Joint Grouting & Stitching",
    parent_id: "gt-erect",
    work_order_id: "wo-apollo-001",
    level: 3,
    path: "/WO-APOLLO-001/GT/GT-ERECT/GT-ERECT-GRT",
    centre_type: "COST_CENTRE",
    is_leaf: true,
    is_allocation_pool: false,
    base_budget: 1400000,
    revised_budget: 1450000,
    status: "ACTIVE",
    accounting_head_id: "ah-sub-jnt",
    created_at: "2026-01-10T10:19:00.000Z",
  },

  // LEVEL 1: Profit Centre 2 — Boys Tower (BT)
  {
    id: "pc-boys-tower",
    code: "BT",
    name: "Boys Tower (G+8 Precast Hostel)",
    parent_id: "wo-apollo-001",
    work_order_id: "wo-apollo-001",
    level: 1,
    path: "/WO-APOLLO-001/BT",
    centre_type: "PROFIT_CENTRE",
    is_leaf: false,
    is_allocation_pool: false,
    base_budget: 7800000,
    revised_budget: 8150000,
    quantity: 4700, // 4700 m2
    status: "ACTIVE",
    description: "Boys Hostel Tower with 150 Modular Precast Rooms",
    created_at: "2026-01-10T10:20:00.000Z",
  },

  // BT Level 2: Stages
  {
    id: "bt-prod",
    code: "BT-PROD",
    name: "BT - Yard Manufacturing & Casting",
    parent_id: "pc-boys-tower",
    work_order_id: "wo-apollo-001",
    level: 2,
    path: "/WO-APOLLO-001/BT/BT-PROD",
    centre_type: "COST_CENTRE",
    is_leaf: false,
    is_allocation_pool: false,
    base_budget: 3700000,
    revised_budget: 3850000,
    status: "ACTIVE",
    created_at: "2026-01-10T10:21:00.000Z",
  },
  {
    id: "bt-prod-wall",
    code: "BT-PROD-WALL",
    name: "BT Walls (150mm Solid Precast)",
    parent_id: "bt-prod",
    work_order_id: "wo-apollo-001",
    level: 3,
    path: "/WO-APOLLO-001/BT/BT-PROD/BT-PROD-WALL",
    centre_type: "COST_CENTRE",
    is_leaf: true,
    is_allocation_pool: false,
    base_budget: 2000000,
    revised_budget: 2100000,
    status: "ACTIVE",
    accounting_head_id: "ah-mat-cem",
    created_at: "2026-01-10T10:22:00.000Z",
  },
  {
    id: "bt-prod-slab",
    code: "BT-PROD-SLAB",
    name: "BT Slabs (200mm Hollow Core & Solid)",
    parent_id: "bt-prod",
    work_order_id: "wo-apollo-001",
    level: 3,
    path: "/WO-APOLLO-001/BT/BT-PROD/BT-PROD-SLAB",
    centre_type: "COST_CENTRE",
    is_leaf: true,
    is_allocation_pool: false,
    base_budget: 1200000,
    revised_budget: 1250000,
    status: "ACTIVE",
    accounting_head_id: "ah-mat-stl",
    created_at: "2026-01-10T10:23:00.000Z",
  },
  {
    id: "bt-prod-mould",
    code: "BT-PROD-MOULD",
    name: "BT Mould Tooling & Amortisation",
    parent_id: "bt-prod",
    work_order_id: "wo-apollo-001",
    level: 3,
    path: "/WO-APOLLO-001/BT/BT-PROD/BT-PROD-MOULD",
    centre_type: "COST_CENTRE",
    is_leaf: true,
    is_allocation_pool: false,
    base_budget: 500000,
    revised_budget: 500000,
    status: "ACTIVE",
    accounting_head_id: "ah-ovh-mld",
    created_at: "2026-01-10T10:24:00.000Z",
  },

  {
    id: "bt-log",
    code: "BT-LOG",
    name: "BT - Logistics & Trailer Freight",
    parent_id: "pc-boys-tower",
    work_order_id: "wo-apollo-001",
    level: 2,
    path: "/WO-APOLLO-001/BT/BT-LOG",
    centre_type: "COST_CENTRE",
    is_leaf: false,
    is_allocation_pool: false,
    base_budget: 1200000,
    revised_budget: 1250000,
    status: "ACTIVE",
    created_at: "2026-01-10T10:25:00.000Z",
  },
  {
    id: "bt-log-freight",
    code: "BT-LOG-FREIGHT",
    name: "BT Trailer Transit & Diesel",
    parent_id: "bt-log",
    work_order_id: "wo-apollo-001",
    level: 3,
    path: "/WO-APOLLO-001/BT/BT-LOG/BT-LOG-FREIGHT",
    centre_type: "COST_CENTRE",
    is_leaf: true,
    is_allocation_pool: false,
    base_budget: 1200000,
    revised_budget: 1250000,
    status: "ACTIVE",
    accounting_head_id: "ah-trn-trl",
    created_at: "2026-01-10T10:26:00.000Z",
  },

  {
    id: "bt-erect",
    code: "BT-ERECT",
    name: "BT - Site Erection & Joint Grouting",
    parent_id: "pc-boys-tower",
    work_order_id: "wo-apollo-001",
    level: 2,
    path: "/WO-APOLLO-001/BT/BT-ERECT",
    centre_type: "COST_CENTRE",
    is_leaf: false,
    is_allocation_pool: false,
    base_budget: 2900000,
    revised_budget: 3050000,
    status: "ACTIVE",
    created_at: "2026-01-10T10:27:00.000Z",
  },
  {
    id: "bt-erect-crane",
    code: "BT-ERECT-CRN",
    name: "BT Heavy Crane Erection Rig",
    parent_id: "bt-erect",
    work_order_id: "wo-apollo-001",
    level: 3,
    path: "/WO-APOLLO-001/BT/BT-ERECT/BT-ERECT-CRN",
    centre_type: "COST_CENTRE",
    is_leaf: true,
    is_allocation_pool: false,
    base_budget: 1800000,
    revised_budget: 1900000,
    status: "ACTIVE",
    accounting_head_id: "ah-eqp-crn",
    created_at: "2026-01-10T10:28:00.000Z",
  },
  {
    id: "bt-erect-grout",
    code: "BT-ERECT-GRT",
    name: "BT Joint Grouting & Stitching",
    parent_id: "bt-erect",
    work_order_id: "wo-apollo-001",
    level: 3,
    path: "/WO-APOLLO-001/BT/BT-ERECT/BT-ERECT-GRT",
    centre_type: "COST_CENTRE",
    is_leaf: true,
    is_allocation_pool: false,
    base_budget: 1100000,
    revised_budget: 1150000,
    status: "ACTIVE",
    accounting_head_id: "ah-sub-jnt",
    created_at: "2026-01-10T10:29:00.000Z",
  },
];

// Sample ledger transactions with Revenue (Client RA Invoices) & Expenses
const INITIAL_TRANSACTIONS: CostLedgerTransaction[] = [
  // Revenue Postings to Profit Centres
  {
    id: "tx-rev-gt-01",
    date: "2026-02-15",
    cost_centre_id: "pc-girls-tower",
    cost_centre_name: "Girls Tower (G+8 Precast Hostel)",
    cost_centre_path: "/WO-APOLLO-001/GT",
    work_order_id: "wo-apollo-001",
    accounting_head_id: "ah-rev-bil",
    accounting_head_name: "Client RA Progress Billing",
    accounting_head_category: "REVENUE_BILLING",
    voucher_no: "RA-INV/2026/001",
    voucher_type: "CLIENT_RA_INVOICE",
    transaction_type: "CREDIT",
    amount: 6200000,
    notes: "RA Bill 01: Casting & Erection milestone up to Level 4 - Girls Tower",
    created_at: "2026-02-15T14:30:00.000Z",
  },
  {
    id: "tx-rev-gt-02",
    date: "2026-03-01",
    cost_centre_id: "pc-girls-tower",
    cost_centre_name: "Girls Tower (G+8 Precast Hostel)",
    cost_centre_path: "/WO-APOLLO-001/GT",
    work_order_id: "wo-apollo-001",
    accounting_head_id: "ah-rev-bil",
    accounting_head_name: "Client RA Progress Billing",
    accounting_head_category: "REVENUE_BILLING",
    voucher_no: "RA-INV/2026/004",
    voucher_type: "CLIENT_RA_INVOICE",
    transaction_type: "CREDIT",
    amount: 4500000,
    notes: "RA Bill 02: Level 5 to Level 8 structural completion - Girls Tower",
    created_at: "2026-03-01T11:00:00.000Z",
  },
  {
    id: "tx-rev-bt-01",
    date: "2026-02-28",
    cost_centre_id: "pc-boys-tower",
    cost_centre_name: "Boys Tower (G+8 Precast Hostel)",
    cost_centre_path: "/WO-APOLLO-001/BT",
    work_order_id: "wo-apollo-001",
    accounting_head_id: "ah-rev-bil",
    accounting_head_name: "Client RA Progress Billing",
    accounting_head_category: "REVENUE_BILLING",
    voucher_no: "RA-INV/2026/002",
    voucher_type: "CLIENT_RA_INVOICE",
    transaction_type: "CREDIT",
    amount: 8100000,
    notes: "RA Bill 01: Foundation embed anchors + Casting milestone - Boys Tower",
    created_at: "2026-02-28T16:00:00.000Z",
  },

  // Shared Pool Initial Expenses
  {
    id: "tx-pool-01",
    date: "2026-01-18",
    cost_centre_id: "cc-shared-mob",
    cost_centre_name: "Site Mobilisation, Roadways & Setup",
    cost_centre_path: "/WO-APOLLO-001/POOL-SHARED/POOL-MOB",
    work_order_id: "wo-apollo-001",
    accounting_head_id: "ah-ovh-mob",
    accounting_head_name: "Site Mobilisation & Setup",
    accounting_head_category: "SITE_OVERHEADS",
    voucher_no: "EXP/2026/012",
    voucher_type: "EXPENSE",
    transaction_type: "DEBIT",
    amount: 480000,
    notes: "Precast crane runway preparation, yard compacting, barricades & site office",
    created_at: "2026-01-18T09:30:00.000Z",
  },
  {
    id: "tx-pool-02",
    date: "2026-02-05",
    cost_centre_id: "cc-shared-sup",
    cost_centre_name: "Site Engineering QA/QC & PM Supervision",
    cost_centre_path: "/WO-APOLLO-001/POOL-SHARED/POOL-SUP",
    work_order_id: "wo-apollo-001",
    accounting_head_id: "ah-ovh-sup",
    accounting_head_name: "Site Engineers & QA Supervision",
    accounting_head_category: "SITE_OVERHEADS",
    voucher_no: "PAY/2026/088",
    voucher_type: "PAYROLL",
    transaction_type: "DEBIT",
    amount: 320000,
    notes: "Project engineering & safety officers salary allocation - Jan/Feb",
    created_at: "2026-02-05T12:00:00.000Z",
  },

  // Direct Leaf Expenses for Girls Tower (GT)
  {
    id: "tx-gt-w-01",
    date: "2026-01-22",
    cost_centre_id: "gt-prod-wall",
    cost_centre_name: "GT Walls (150mm Solid Precast)",
    cost_centre_path: "/WO-APOLLO-001/GT/GT-PROD/GT-PROD-WALL",
    work_order_id: "wo-apollo-001",
    accounting_head_id: "ah-mat-cem",
    accounting_head_name: "Cement (OPC 53 / PPC)",
    accounting_head_category: "DIRECT_MATERIAL",
    voucher_no: "PUR/2026/304",
    voucher_type: "PURCHASE",
    transaction_type: "DEBIT",
    amount: 1150000,
    notes: "UltraTech OPC 53 Grade bulk tankers - 110 MT for GT Wall panels",
    created_at: "2026-01-22T10:00:00.000Z",
  },
  {
    id: "tx-gt-w-02",
    date: "2026-01-28",
    cost_centre_id: "gt-prod-wall",
    cost_centre_name: "GT Walls (150mm Solid Precast)",
    cost_centre_path: "/WO-APOLLO-001/GT/GT-PROD/GT-PROD-WALL",
    work_order_id: "wo-apollo-001",
    accounting_head_id: "ah-mat-stl",
    accounting_head_name: "Reinforcement Steel (TMT Rebar / Strands)",
    accounting_head_category: "DIRECT_MATERIAL",
    voucher_no: "PUR/2026/322",
    voucher_type: "PURCHASE",
    transaction_type: "DEBIT",
    amount: 720000,
    notes: "Tata Tiscon Fe550D 8mm, 10mm & 12mm rebars for GT wall cages",
    created_at: "2026-01-28T15:10:00.000Z",
  },
  {
    id: "tx-gt-s-01",
    date: "2026-02-02",
    cost_centre_id: "gt-prod-slab",
    cost_centre_name: "GT Slabs (200mm Hollow Core & Solid)",
    cost_centre_path: "/WO-APOLLO-001/GT/GT-PROD/GT-PROD-SLAB",
    work_order_id: "wo-apollo-001",
    accounting_head_id: "ah-mat-stl",
    accounting_head_name: "Reinforcement Steel (TMT Rebar / Strands)",
    accounting_head_category: "DIRECT_MATERIAL",
    voucher_no: "PUR/2026/356",
    voucher_type: "PURCHASE",
    transaction_type: "DEBIT",
    amount: 680000,
    notes: "High tensile pre-stressing strands 9.5mm & 12.7mm for GT Hollow Core",
    created_at: "2026-02-02T11:45:00.000Z",
  },
  {
    id: "tx-gt-m-01",
    date: "2026-01-15",
    cost_centre_id: "gt-prod-mould",
    cost_centre_name: "GT Mould Making & Tooling Amortisation",
    cost_centre_path: "/WO-APOLLO-001/GT/GT-PROD/GT-PROD-MOULD",
    work_order_id: "wo-apollo-001",
    accounting_head_id: "ah-ovh-mld",
    accounting_head_name: "Mould Making & Amortisation",
    accounting_head_category: "FACTORY_OVERHEADS",
    voucher_no: "JRN/2026/045",
    voucher_type: "JOURNAL",
    transaction_type: "DEBIT",
    amount: 450000,
    notes: "Amortisation of 6 sets of heavy steel battery moulds for GT room walls",
    created_at: "2026-01-15T18:00:00.000Z",
  },
  {
    id: "tx-gt-l-01",
    date: "2026-02-10",
    cost_centre_id: "gt-log-freight",
    cost_centre_name: "GT Trailer Transit & Diesel",
    cost_centre_path: "/WO-APOLLO-001/GT/GT-LOG/GT-LOG-FREIGHT",
    work_order_id: "wo-apollo-001",
    accounting_head_id: "ah-trn-trl",
    accounting_head_name: "Flatbed Trailer Freight",
    accounting_head_category: "TRANSPORT_LOGISTICS",
    voucher_no: "EXP/2026/110",
    voucher_type: "EXPENSE",
    transaction_type: "DEBIT",
    amount: 880000,
    notes: "34 trailer trips from Chengalpattu casting plant to Apollo site",
    created_at: "2026-02-10T16:20:00.000Z",
  },
  {
    id: "tx-gt-e-01",
    date: "2026-02-18",
    cost_centre_id: "gt-erect-crane",
    cost_centre_name: "GT Heavy 80T Crane Operation & Rigging",
    cost_centre_path: "/WO-APOLLO-001/GT/GT-ERECT/GT-ERECT-CRN",
    work_order_id: "wo-apollo-001",
    accounting_head_id: "ah-eqp-crn",
    accounting_head_name: "Heavy Crane Hire & Operation (Yard/Site)",
    accounting_head_category: "EQUIPMENT_PLANT",
    voucher_no: "EXP/2026/135",
    voucher_type: "EXPENSE",
    transaction_type: "DEBIT",
    amount: 1450000,
    notes: "Terex Demag 80T telescopic crane monthly hire & fuel",
    created_at: "2026-02-18T17:00:00.000Z",
  },
  {
    id: "tx-gt-e-02",
    date: "2026-02-25",
    cost_centre_id: "gt-erect-grout",
    cost_centre_name: "GT Joint Grouting & Stitching",
    cost_centre_path: "/WO-APOLLO-001/GT/GT-ERECT/GT-ERECT-GRT",
    work_order_id: "wo-apollo-001",
    accounting_head_id: "ah-sub-jnt",
    accounting_head_name: "Subcontract Joint Grouting & Stitching",
    accounting_head_category: "SUBCONTRACT",
    voucher_no: "PUR/2026/410",
    voucher_type: "PURCHASE",
    transaction_type: "DEBIT",
    amount: 760000,
    notes: "Fosroc Conbextra GP grout bags (350 bags) + specialist application crew",
    created_at: "2026-02-25T13:15:00.000Z",
  },

  // Direct Leaf Expenses for Boys Tower (BT)
  {
    id: "tx-bt-w-01",
    date: "2026-01-25",
    cost_centre_id: "bt-prod-wall",
    cost_centre_name: "BT Walls (150mm Solid Precast)",
    cost_centre_path: "/WO-APOLLO-001/BT/BT-PROD/BT-PROD-WALL",
    work_order_id: "wo-apollo-001",
    accounting_head_id: "ah-mat-cem",
    accounting_head_name: "Cement (OPC 53 / PPC)",
    accounting_head_category: "DIRECT_MATERIAL",
    voucher_no: "PUR/2026/310",
    voucher_type: "PURCHASE",
    transaction_type: "DEBIT",
    amount: 980000,
    notes: "Chettinad Cement OPC 53 Bulk supply - 90 MT for BT Wall panels",
    created_at: "2026-01-25T14:10:00.000Z",
  },
  {
    id: "tx-bt-s-01",
    date: "2026-02-04",
    cost_centre_id: "bt-prod-slab",
    cost_centre_name: "BT Slabs (200mm Hollow Core & Solid)",
    cost_centre_path: "/WO-APOLLO-001/BT/BT-PROD/BT-PROD-SLAB",
    work_order_id: "wo-apollo-001",
    accounting_head_id: "ah-mat-stl",
    accounting_head_name: "Reinforcement Steel (TMT Rebar / Strands)",
    accounting_head_category: "DIRECT_MATERIAL",
    voucher_no: "PUR/2026/362",
    voucher_type: "PURCHASE",
    transaction_type: "DEBIT",
    amount: 590000,
    notes: "Rebar Fe500 mesh & pre-stressing strands for BT floor slabs",
    created_at: "2026-02-04T09:00:00.000Z",
  },
  {
    id: "tx-bt-l-01",
    date: "2026-02-14",
    cost_centre_id: "bt-log-freight",
    cost_centre_name: "BT Trailer Transit & Diesel",
    cost_centre_path: "/WO-APOLLO-001/BT/BT-LOG/BT-LOG-FREIGHT",
    work_order_id: "wo-apollo-001",
    accounting_head_id: "ah-trn-trl",
    accounting_head_name: "Flatbed Trailer Freight",
    accounting_head_category: "TRANSPORT_LOGISTICS",
    voucher_no: "EXP/2026/122",
    voucher_type: "EXPENSE",
    transaction_type: "DEBIT",
    amount: 690000,
    notes: "28 trailer trips to site for BT precast components",
    created_at: "2026-02-14T11:00:00.000Z",
  },
  {
    id: "tx-bt-e-01",
    date: "2026-02-22",
    cost_centre_id: "bt-erect-crane",
    cost_centre_name: "BT Heavy Crane Erection Rig",
    cost_centre_path: "/WO-APOLLO-001/BT/BT-ERECT/BT-ERECT-CRN",
    work_order_id: "wo-apollo-001",
    accounting_head_id: "ah-eqp-crn",
    accounting_head_name: "Heavy Crane Hire & Operation (Yard/Site)",
    accounting_head_category: "EQUIPMENT_PLANT",
    voucher_no: "EXP/2026/142",
    voucher_type: "EXPENSE",
    transaction_type: "DEBIT",
    amount: 1120000,
    notes: "Grove 70T All-Terrain mobile crane erection shift billing",
    created_at: "2026-02-22T15:40:00.000Z",
  },
  {
    id: "tx-bt-e-02",
    date: "2026-02-27",
    cost_centre_id: "bt-erect-grout",
    cost_centre_name: "BT Joint Grouting & Stitching",
    cost_centre_path: "/WO-APOLLO-001/BT/BT-ERECT/BT-ERECT-GRT",
    work_order_id: "wo-apollo-001",
    accounting_head_id: "ah-sub-jnt",
    accounting_head_name: "Subcontract Joint Grouting & Stitching",
    accounting_head_category: "SUBCONTRACT",
    voucher_no: "PUR/2026/418",
    voucher_type: "PURCHASE",
    transaction_type: "DEBIT",
    amount: 540000,
    notes: "Grouting labor contract and non-shrink compound - Level 1 to 4",
    created_at: "2026-02-27T17:20:00.000Z",
  },
];

// Sample Budget Revisions History
const INITIAL_REVISIONS: BudgetRevision[] = [
  {
    id: "rev-01",
    cost_centre_id: "gt-prod-wall",
    cost_centre_name: "GT Walls (150mm Solid Precast)",
    work_order_id: "wo-apollo-001",
    revision_no: 1,
    revision_date: "2026-02-01",
    old_amount: 2400000,
    new_amount: 2500000,
    variance: 100000,
    reason: "Client requested additional architectural reveal grooves on exterior facade",
    approved_by: "S. Ramanathan (VP Projects)",
    created_at: "2026-02-01T10:00:00.000Z",
  },
  {
    id: "rev-02",
    cost_centre_id: "bt-erect-crane",
    cost_centre_name: "BT Heavy Crane Erection Rig",
    work_order_id: "wo-apollo-001",
    revision_no: 1,
    revision_date: "2026-02-12",
    old_amount: 1800000,
    new_amount: 1900000,
    variance: 100000,
    reason: "Night shift crane erection permits and halogen floodlighting additions",
    approved_by: "K. Murali (Chief Operating Officer)",
    created_at: "2026-02-12T14:30:00.000Z",
  }
];

// Sample Cost Allocation Batches
const INITIAL_ALLOCATIONS: CostAllocationBatch[] = [];

// --- REPOSITORY CLASS / CONTROLLER ---
class CostCentreService {
  private memoryStore = new Map<string, any>();

  private getStorage<T>(key: string, fallback: T): T {
    if (this.memoryStore.has(key)) {
      return this.memoryStore.get(key) as T;
    }
    return fallback;
  }

  private setStorage<T>(key: string, value: T): void {
    this.memoryStore.set(key, value);
  }

  // --- NODES ---
  getNodes(): CostCentreNode[] {
    return this.getStorage<CostCentreNode[]>(STORAGE_KEYS.NODES, INITIAL_NODES);
  }

  saveNodes(nodes: CostCentreNode[]): void {
    this.setStorage(STORAGE_KEYS.NODES, nodes);
  }

  addNode(node: Omit<CostCentreNode, "id" | "created_at">): CostCentreNode {
    const nodes = this.getNodes();
    const id = `cc-node-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    
    // Determine level & path
    let level = 0;
    let path = `/${node.code.toUpperCase()}`;
    if (node.parent_id) {
      const parent = nodes.find(n => n.id === node.parent_id);
      if (parent) {
        level = parent.level + 1;
        path = `${parent.path}/${node.code.toUpperCase()}`;
        // If parent was leaf, update parent to not leaf
        if (parent.is_leaf) {
          parent.is_leaf = false;
        }
      }
    }

    const newNode: CostCentreNode = {
      ...node,
      id,
      level,
      path,
      created_at: new Date().toISOString()
    };

    nodes.push(newNode);
    this.saveNodes(nodes);
    return newNode;
  }

  updateNode(id: string, updates: Partial<CostCentreNode>): CostCentreNode | null {
    const nodes = this.getNodes();
    const idx = nodes.findIndex(n => n.id === id);
    if (idx === -1) return null;

    nodes[idx] = { ...nodes[idx], ...updates };
    this.saveNodes(nodes);
    return nodes[idx];
  }

  deleteNode(id: string): { success: boolean; message?: string } {
    const nodes = this.getNodes();
    const target = nodes.find(n => n.id === id);
    if (!target) return { success: false, message: "Node not found" };

    // Check if node has children
    const hasChildren = nodes.some(n => n.parent_id === id);
    if (hasChildren) {
      return { success: false, message: "Cannot delete a node that has child cost centres. Delete children first." };
    }

    // Check if node has ledger transactions
    const txs = this.getTransactions().filter(t => t.cost_centre_id === id);
    if (txs.length > 0) {
      return { success: false, message: `Cannot delete node with ${txs.length} posted financial transactions.` };
    }

    const updated = nodes.filter(n => n.id !== id);
    
    // Check if parent still has children, if not set parent to leaf
    if (target.parent_id) {
      const parentHasOtherChildren = updated.some(n => n.parent_id === target.parent_id);
      if (!parentHasOtherChildren) {
        const parent = updated.find(n => n.id === target.parent_id);
        if (parent && parent.level > 0) {
          parent.is_leaf = true;
        }
      }
    }

    this.saveNodes(updated);
    return { success: true };
  }

  // --- ACCOUNTING HEADS ---
  getAccountingHeads(): AccountingHeadMasterItem[] {
    return this.getStorage<AccountingHeadMasterItem[]>(STORAGE_KEYS.ACCOUNTING_HEADS, DEFAULT_ACCOUNTING_HEADS);
  }

  saveAccountingHeads(heads: AccountingHeadMasterItem[]): void {
    this.setStorage(STORAGE_KEYS.ACCOUNTING_HEADS, heads);
  }

  // --- TRANSACTIONS & POSTINGS ---
  getTransactions(): CostLedgerTransaction[] {
    return this.getStorage<CostLedgerTransaction[]>(STORAGE_KEYS.TRANSACTIONS, INITIAL_TRANSACTIONS);
  }

  saveTransactions(txs: CostLedgerTransaction[]): void {
    this.setStorage(STORAGE_KEYS.TRANSACTIONS, txs);
  }

  postTransaction(tx: Omit<CostLedgerTransaction, "id" | "created_at">): { success: boolean; tx?: CostLedgerTransaction; error?: string } {
    const nodes = this.getNodes();
    const targetNode = nodes.find(n => n.id === tx.cost_centre_id);

    if (!targetNode) {
      return { success: false, error: "Cost Centre not found." };
    }

    // Leaf posting rule: Transactions must only be tagged to leaf nodes (or Profit Centre for client revenue)
    if (!targetNode.is_leaf && !(tx.transaction_type === "CREDIT" && targetNode.centre_type === "PROFIT_CENTRE")) {
      return { 
        success: false, 
        error: `Leaf Node Posting Rule Violation: "${targetNode.name}" is a parent folder node. Direct transactions must be tagged to active leaf elements.` 
      };
    }

    if (tx.transaction_type === "CREDIT" && tx.voucher_type === "CLIENT_RA_INVOICE" && targetNode.centre_type !== "PROFIT_CENTRE" && !targetNode.path.includes("PROFIT")) {
      // If posting client revenue, warning if not profit centre
    }

    const newTx: CostLedgerTransaction = {
      ...tx,
      id: `tx-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      created_at: new Date().toISOString()
    };

    const all = this.getTransactions();
    all.unshift(newTx);
    this.saveTransactions(all);
    return { success: true, tx: newTx };
  }

  // --- BUDGET REVISIONS ---
  getRevisions(): BudgetRevision[] {
    return this.getStorage<BudgetRevision[]>(STORAGE_KEYS.REVISIONS, INITIAL_REVISIONS);
  }

  saveRevisions(revs: BudgetRevision[]): void {
    this.setStorage(STORAGE_KEYS.REVISIONS, revs);
  }

  recordBudgetRevision(nodeId: string, newAmount: number, reason: string, approvedBy: string): { success: boolean; revision?: BudgetRevision; error?: string } {
    const nodes = this.getNodes();
    const node = nodes.find(n => n.id === nodeId);
    if (!node) return { success: false, error: "Node not found." };

    const oldAmount = node.revised_budget || node.base_budget;
    const variance = newAmount - oldAmount;

    // Get current revision count for this node
    const existingRevs = this.getRevisions().filter(r => r.cost_centre_id === nodeId);
    const revNo = existingRevs.length + 1;

    const revision: BudgetRevision = {
      id: `rev-${Date.now()}`,
      cost_centre_id: nodeId,
      cost_centre_name: node.name,
      work_order_id: node.work_order_id,
      revision_no: revNo,
      revision_date: new Date().toISOString().split("T")[0],
      old_amount: oldAmount,
      new_amount: newAmount,
      variance,
      reason,
      approved_by: approvedBy || "Authorized Project Director",
      created_at: new Date().toISOString()
    };

    // Update node's revised budget
    node.revised_budget = newAmount;
    this.saveNodes(nodes);

    const allRevs = this.getRevisions();
    allRevs.unshift(revision);
    this.saveRevisions(allRevs);

    return { success: true, revision };
  }

  // --- COST ALLOCATION ENGINE ---
  getAllocations(): CostAllocationBatch[] {
    return this.getStorage<CostAllocationBatch[]>(STORAGE_KEYS.ALLOCATIONS, INITIAL_ALLOCATIONS);
  }

  saveAllocations(batches: CostAllocationBatch[]): void {
    this.setStorage(STORAGE_KEYS.ALLOCATIONS, batches);
  }

  runAllocation(
    poolNodeId: string,
    targetNodeIds: string[],
    basis: AllocationBasis,
    amountToAllocate: number,
    notes?: string,
    customRatios?: Record<string, number>
  ): { success: boolean; batch?: CostAllocationBatch; error?: string } {
    const nodes = this.getNodes();
    const poolNode = nodes.find(n => n.id === poolNodeId);
    if (!poolNode) return { success: false, error: "Allocation pool cost centre not found." };
    if (targetNodeIds.length === 0) return { success: false, error: "Please select at least one target profit/cost centre." };

    const targets = nodes.filter(n => targetNodeIds.includes(n.id));
    if (targets.length === 0) return { success: false, error: "No valid target nodes found." };

    // Calculate splits
    const splits: AllocationSplit[] = [];
    const batchNo = `ALLOC-RUN-${Date.now().toString().slice(-6)}`;
    const batchId = `alloc-batch-${Date.now()}`;

    if (basis === "EQUAL_SPLIT") {
      const splitAmount = Math.round((amountToAllocate / targets.length) * 100) / 100;
      const ratio = 100 / targets.length;
      targets.forEach(t => {
        splits.push({
          target_cost_centre_id: t.id,
          target_cost_centre_name: t.name,
          target_path: t.path,
          ratio_percentage: ratio,
          allocated_amount: splitAmount
        });
      });
    } else if (basis === "BY_VALUE" || basis === "BY_AREA" || basis === "BY_QUANTITY") {
      // Sum up basis measure
      let totalBasisMeasure = 0;
      targets.forEach(t => {
        const val = t.quantity || t.revised_budget || t.base_budget || 1;
        totalBasisMeasure += val;
      });

      targets.forEach(t => {
        const val = t.quantity || t.revised_budget || t.base_budget || 1;
        const ratio = totalBasisMeasure > 0 ? (val / totalBasisMeasure) * 100 : (100 / targets.length);
        const allocated = Math.round((amountToAllocate * (ratio / 100)) * 100) / 100;
        splits.push({
          target_cost_centre_id: t.id,
          target_cost_centre_name: t.name,
          target_path: t.path,
          ratio_percentage: Math.round(ratio * 100) / 100,
          allocated_amount: allocated
        });
      });
    } else if (basis === "BY_MANUAL_RATIO" && customRatios) {
      targets.forEach(t => {
        const ratio = customRatios[t.id] || 0;
        const allocated = Math.round((amountToAllocate * (ratio / 100)) * 100) / 100;
        splits.push({
          target_cost_centre_id: t.id,
          target_cost_centre_name: t.name,
          target_path: t.path,
          ratio_percentage: ratio,
          allocated_amount: allocated
        });
      });
    }

    const batch: CostAllocationBatch = {
      id: batchId,
      batch_no: batchNo,
      run_date: new Date().toISOString().split("T")[0],
      work_order_id: poolNode.work_order_id,
      pool_cost_centre_id: poolNode.id,
      pool_name: poolNode.name,
      pool_path: poolNode.path,
      total_pool_amount: amountToAllocate,
      allocation_basis: basis,
      splits,
      status: "POSTED",
      notes: notes || `Shared Overheads Distributed via ${basis.replace(/_/g, ' ')}`,
      created_at: new Date().toISOString()
    };

    // Generate Journal Entries: CREDIT to the Pool, and DEBIT to each Target
    const transactions = this.getTransactions();
    
    // Credit Pool
    transactions.unshift({
      id: `tx-alloc-cr-${Date.now()}`,
      date: batch.run_date,
      cost_centre_id: poolNode.id,
      cost_centre_name: poolNode.name,
      cost_centre_path: poolNode.path,
      work_order_id: poolNode.work_order_id,
      accounting_head_id: "ah-ovh-sup",
      accounting_head_name: "Common Overhead Shared Pool Offset",
      accounting_head_category: "SITE_OVERHEADS",
      voucher_no: batchNo,
      voucher_type: "ALLOCATION",
      transaction_type: "CREDIT",
      amount: amountToAllocate,
      notes: `Pool Absorption Offset to ${targets.length} target centres`,
      allocation_batch_id: batchId,
      created_at: new Date().toISOString()
    });

    // Debit each target
    splits.forEach((s, idx) => {
      transactions.unshift({
        id: `tx-alloc-dr-${Date.now()}-${idx}`,
        date: batch.run_date,
        cost_centre_id: s.target_cost_centre_id,
        cost_centre_name: s.target_cost_centre_name,
        cost_centre_path: s.target_path,
        work_order_id: poolNode.work_order_id,
        accounting_head_id: "ah-ovh-sup",
        accounting_head_name: "Shared Site Overheads Apportionment",
        accounting_head_category: "SITE_OVERHEADS",
        voucher_no: batchNo,
        voucher_type: "ALLOCATION",
        transaction_type: "DEBIT",
        amount: s.allocated_amount,
        notes: `Apportioned from ${poolNode.name} (${s.ratio_percentage}% share)`,
        allocation_batch_id: batchId,
        created_at: new Date().toISOString()
      });
    });

    this.saveTransactions(transactions);

    const allBatches = this.getAllocations();
    allBatches.unshift(batch);
    this.saveAllocations(allBatches);

    return { success: true, batch };
  }

  reverseAllocation(batchId: string): { success: boolean; message?: string } {
    const batches = this.getAllocations();
    const batch = batches.find(b => b.id === batchId);
    if (!batch) return { success: false, message: "Batch not found." };
    if (batch.status === "REVERSED") return { success: false, message: "Batch has already been reversed." };

    // Update batch status
    batch.status = "REVERSED";
    this.saveAllocations(batches);

    // Remove or cancel the transactions linked to this batch
    const transactions = this.getTransactions().filter(t => t.allocation_batch_id !== batchId);
    this.saveTransactions(transactions);

    return { success: true, message: `Batch ${batch.batch_no} reversed successfully. All associated ledger debit/credit postings removed.` };
  }

  // --- TEMPLATE CLONING BLUEPRINT ENGINE ---
  cloneTemplateToWorkOrder(
    templateId: string,
    workOrderCode: string,
    workOrderName: string,
    clientName: string,
    towerNames: string[],
    totalBudget: number
  ): { success: boolean; workOrderId?: string; error?: string } {
    const template = PRECAST_INDUSTRY_TEMPLATES.find(t => t.id === templateId);
    if (!template) return { success: false, error: "Template not found." };

    const nodes = this.getNodes();
    const rootId = `wo-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const rootPath = `/${workOrderCode.toUpperCase()}`;

    // Root node
    const rootNode: CostCentreNode = {
      id: rootId,
      code: workOrderCode.toUpperCase(),
      name: workOrderName,
      parent_id: null,
      work_order_id: rootId,
      client_name: clientName,
      level: 0,
      path: rootPath,
      centre_type: "PROFIT_CENTRE",
      is_leaf: false,
      is_allocation_pool: false,
      base_budget: totalBudget,
      revised_budget: totalBudget,
      status: "ACTIVE",
      description: template.description,
      created_at: new Date().toISOString()
    };

    const newNodes: CostCentreNode[] = [rootNode];

    // Find shared pools in template
    const sharedPools = template.nodes.filter(n => n.is_allocation_pool);
    const functionalStages = template.nodes.filter(n => !n.is_allocation_pool);

    // 1. Create Shared Pools under Root
    sharedPools.forEach(pool => {
      const poolId = `pool-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
      const poolPath = `${rootPath}/${pool.segment_code}`;
      const poolBudget = totalBudget * ((pool.default_budget_percentage || 5) / 100);

      const poolNode: CostCentreNode = {
        id: poolId,
        code: pool.segment_code,
        name: pool.name,
        parent_id: rootId,
        work_order_id: rootId,
        level: 1,
        path: poolPath,
        centre_type: "COST_CENTRE",
        is_leaf: !pool.children || pool.children.length === 0,
        is_allocation_pool: true,
        allocation_basis: pool.allocation_basis || "BY_VALUE",
        base_budget: poolBudget,
        revised_budget: poolBudget,
        status: "ACTIVE",
        created_at: new Date().toISOString()
      };
      newNodes.push(poolNode);

      if (pool.children) {
        pool.children.forEach(child => {
          const childId = `pool-c-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
          const childPath = `${poolPath}/${child.segment_code}`;
          const childBudget = Math.round(poolBudget / pool.children!.length);
          newNodes.push({
            id: childId,
            code: child.segment_code,
            name: child.name,
            parent_id: poolId,
            work_order_id: rootId,
            level: 2,
            path: childPath,
            centre_type: "COST_CENTRE",
            is_leaf: true,
            is_allocation_pool: false,
            base_budget: childBudget,
            revised_budget: childBudget,
            status: "ACTIVE",
            created_at: new Date().toISOString()
          });
        });
      }
    });

    // 2. Replicate Towers / Profit Centres
    const towersToCreate = towerNames.length > 0 ? towerNames : template.default_towers;
    const towerBudgetShare = (totalBudget * 0.95) / (towersToCreate.length || 1);

    towersToCreate.forEach((towerName, towerIdx) => {
      const towerCode = `T${towerIdx + 1}_${towerName.replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase()}`;
      const towerId = `pc-${Date.now()}-${towerIdx}-${Math.random().toString(36).substring(2, 6)}`;
      const towerPath = `${rootPath}/${towerCode}`;

      const towerNode: CostCentreNode = {
        id: towerId,
        code: towerCode,
        name: towerName,
        parent_id: rootId,
        work_order_id: rootId,
        level: 1,
        path: towerPath,
        centre_type: "PROFIT_CENTRE",
        is_leaf: false,
        is_allocation_pool: false,
        base_budget: towerBudgetShare,
        revised_budget: towerBudgetShare,
        status: "ACTIVE",
        created_at: new Date().toISOString()
      };
      newNodes.push(towerNode);

      // Replicate Stages under this Tower
      functionalStages.forEach(stage => {
        const stageId = `stg-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
        const stagePath = `${towerPath}/${stage.segment_code}`;
        const stageBudget = towerBudgetShare * ((stage.default_budget_percentage || 30) / 100);

        const stageNode: CostCentreNode = {
          id: stageId,
          code: `${towerCode}-${stage.segment_code}`,
          name: `${towerName} - ${stage.name}`,
          parent_id: towerId,
          work_order_id: rootId,
          level: 2,
          path: stagePath,
          centre_type: "COST_CENTRE",
          is_leaf: !stage.children || stage.children.length === 0,
          is_allocation_pool: false,
          base_budget: stageBudget,
          revised_budget: stageBudget,
          status: "ACTIVE",
          created_at: new Date().toISOString()
        };
        newNodes.push(stageNode);

        // Replicate Elements under this Stage
        if (stage.children) {
          const elementBudget = Math.round(stageBudget / stage.children.length);
          stage.children.forEach(element => {
            const elemId = `elem-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
            const elemPath = `${stagePath}/${element.segment_code}`;

            newNodes.push({
              id: elemId,
              code: `${towerCode}-${stage.segment_code}-${element.segment_code}`,
              name: `${towerName} - ${element.name}`,
              parent_id: stageId,
              work_order_id: rootId,
              level: 3,
              path: elemPath,
              centre_type: "COST_CENTRE",
              is_leaf: true,
              is_allocation_pool: false,
              base_budget: elementBudget,
              revised_budget: elementBudget,
              status: "ACTIVE",
              created_at: new Date().toISOString()
            });
          });
        }
      });
    });

    const combined = [...nodes, ...newNodes];
    this.saveNodes(combined);
    return { success: true, workOrderId: rootId };
  }

  // --- ROLLUPS & TREE BUILDING ENGINE ---
  buildHierarchyTree(workOrderId?: string): CostCentreTreeNode[] {
    const allNodes = this.getNodes();
    const allTransactions = this.getTransactions();

    // Filter by work order if provided
    const filteredNodes = workOrderId ? allNodes.filter(n => n.work_order_id === workOrderId || n.id === workOrderId) : allNodes;

    // Fast map of node -> direct transactions
    const txByNode = new Map<string, CostLedgerTransaction[]>();
    allTransactions.forEach(tx => {
      const list = txByNode.get(tx.cost_centre_id) || [];
      list.push(tx);
      txByNode.set(tx.cost_centre_id, list);
    });

    // Helper to compute node subtree metrics using materialized path prefix matching
    const computeSubtreeMetrics = (node: CostCentreNode): ComputedNodeMetrics => {
      let revenue = 0;
      let expense = 0;
      let subtreeTxCount = 0;
      let directCount = (txByNode.get(node.id) || []).length;

      // Find all transactions whose cost_centre_path starts with this node's path
      allTransactions.forEach(tx => {
        if (tx.cost_centre_path.startsWith(node.path)) {
          subtreeTxCount++;
          if (tx.transaction_type === "CREDIT") {
            revenue += tx.amount;
          } else {
            expense += tx.amount;
          }
        }
      });

      const netProfitLoss = revenue - expense;
      const marginPercentage = revenue > 0 ? (netProfitLoss / revenue) * 100 : 0;
      const totalBudget = node.revised_budget || node.base_budget || 0;
      const spentPercentage = totalBudget > 0 ? (expense / totalBudget) * 100 : 0;
      const budgetVariance = totalBudget - expense;

      let ragStatus: "GREEN" | "AMBER" | "RED" = "GREEN";
      if (spentPercentage > 100) {
        ragStatus = "RED";
      } else if (spentPercentage >= 85) {
        ragStatus = "AMBER";
      }

      return {
        total_revenue: revenue,
        total_expense: expense,
        net_profit_loss: netProfitLoss,
        margin_percentage: Math.round(marginPercentage * 10) / 10,
        total_budget: totalBudget,
        spent_percentage: Math.round(spentPercentage * 10) / 10,
        budget_variance: budgetVariance,
        rag_status: ragStatus,
        direct_transaction_count: directCount,
        total_subtree_transactions: subtreeTxCount
      };
    };

    // Build hierarchical tree
    const nodeMap = new Map<string, CostCentreTreeNode>();
    filteredNodes.forEach(n => {
      nodeMap.set(n.id, {
        ...n,
        children: [],
        metrics: computeSubtreeMetrics(n)
      });
    });

    const roots: CostCentreTreeNode[] = [];
    nodeMap.forEach(node => {
      if (!node.parent_id || !nodeMap.has(node.parent_id)) {
        roots.push(node);
      } else {
        const parent = nodeMap.get(node.parent_id);
        if (parent) {
          parent.children.push(node);
        }
      }
    });

    return roots;
  }

  // Reset demo data to factory defaults
  resetToDefaultSeed(): void {
    this.memoryStore.clear();
  }
}

export const costCentreApi = new CostCentreService();
