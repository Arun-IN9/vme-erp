import { createFileRoute, useRouterState, useNavigate } from "@tanstack/react-router";
import { salesOrderPrefix, nextSalesOrderNo, isAutoSalesOrderNo, salesOrderSortKey } from "@/lib/sales-order-number";
import { useState, useMemo, useEffect, useCallback, Fragment } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import {
  Plus, ArrowLeft, Save, Trash2, CalendarDays, Briefcase, FileText,
  RefreshCw, Edit3, Info, Eye, ClipboardList, CheckCircle, AlertCircle, Printer, Users, CheckSquare, Square,
  Search, Filter, Truck, Layers, Grid, ShoppingBag, ShoppingCart, Pencil, Sparkles, Check, RotateCcw, PackageCheck
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError, throwIfSaveFailed } from "@/lib/db-errors";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { fmtExactINR, fmtINR } from "@/lib/mock";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";
import {
  getAllConfiguratorProducts,
  fetchConfiguratorCustomTanks,
  buildTankAssemblyPieces,
  type TankAssemblyPieceSpec,
  StandardProduct,
  SALES_PRODUCT_CATEGORIES,
  SalesProductCategory,
  mapLibraryCategoryToSalesCategory,
} from "@/lib/product-library";
import { PartyMasterDialog, PartyMasterData, ClientAddress, ClientContact } from "@/components/PartyMasterDialog";
import { ENQUIRIES_UPDATED_EVENT } from "@/lib/topography-survey-db";
import { syncTankSalesOrdersToTanksDivision } from "@/lib/tanks-management";
import { ensureOrderUnits, tankDemandFromSalesOrder } from "@/lib/tank-units";
import { detectSalesOrderDivision, resolveDivisionProject } from "@/lib/division-routing";

export const Route = createFileRoute("/sales/orders")({
  head: () => ({
    meta: [
      { title: "Sales Orders · VME Precast ERP" },
      { name: "description", content: "Create and track customer sales orders, product line items, delivery schedules, and budgets." }
    ]
  }),
  component: SalesOrdersPage,
});

const STATUS_OPTIONS = [
  "Active",
  "Approved",
  "Cancelled",
  "Closed",
  "Inactive",
  "Payment Pending",
  "Pending",
  "Retention Pending",
];

const INITIAL_ADDRESS_OPTIONS = [
  "Purchase",
  "HO Chennai",
  "Factory Yard",
  "Site Location A",
  "Site Location B",
  "Billing & Delivery Tank 12.5 KLD 3 NOS",
];

const INITIAL_CONTACT_OPTIONS = [
  "Omji",
  "Purushothaman",
  "Suresh Kumar",
  "Ramanan",
  "Ramya",
  "S Pragasam",
  "Arun",
  "Gopi",
  "Nagendra",
  "Seenu",
  "Asraf Abdullah",
];

// All Sales Orders, Clients, Projects, and Quotations load directly from Supabase PostgreSQL (no hardcoded mock data or localStorage).

export interface SalesOrderItem {
  id: string | number;
  order_type: "Inclusive" | "Exclusive" | "Supply Only" | "Supply & Erection" | "Standard" | string;
  item: string;
  uom: string;
  qty: number;
  rate: number;
  unit_price?: number;
  capacity?: number;
  total?: number;
  sgst: number;
  cgst: number;
  igst: number;
  production: number;
  supply: number;
  erection: number;
  desc?: string;
  hsnCode?: string;
  selected_product_id?: string;
  itemScopeMode?: "STANDARD" | "CUSTOM";
  standardCategory?: string;
  costSharePercent?: number;
  pieceCode?: string;
  // Tank Multi-Piece Precast Assembly (< 15 KL: 2-Piece, >= 15 KL: 6-Piece)
  isTankAssembly?: boolean;
  splitTwoPiece?: boolean;
  assemblyPieces?: TankAssemblyPieceSpec[];
  bodyPieceName?: string;
  bodyDimensions?: string;
  bodyRatePercent?: number;
  bodyRate?: number;
  coverPieceName?: string;
  coverDimensions?: string;
  coverRatePercent?: number;
  coverRate?: number;
}

export interface SalesOrderElement {
  id: string;
  product_type: string;
  product_id: string;
  product_name: string;
  product_rate: number;
  capacity_qty: number;
  dimensions: string;
  uom: string;
  rate: number;
  total: number;
  costSharePercent?: number;
  sgst: number;
  cgst: number;
  igst: number;
  delivery_date: string;
  payment_exp_date: string;
  // Tank Multi-Piece Precast Assembly (< 15 KL: 2-Piece, >= 15 KL: 6-Piece)
  isTankAssembly?: boolean;
  splitTwoPiece?: boolean;
  assemblyPieces?: TankAssemblyPieceSpec[];
  bodyPieceName?: string;
  bodyDimensions?: string;
  bodyRate?: number;
  coverPieceName?: string;
  coverDimensions?: string;
  coverRate?: number;
}

export function parseCapacityAndRateFromProduct(
  prodOrName: StandardProduct | any | string,
  explicitUnitRate?: number,
  explicitCapacity?: number
) {
  let name = "";
  let description = "";
  let dimensions = "";
  let rawPrice = 0;
  let category = "";
  let capacityLitres: number | undefined = undefined;

  if (typeof prodOrName === "string") {
    name = prodOrName;
  } else if (prodOrName && typeof prodOrName === "object") {
    name = prodOrName.name || "";
    description = prodOrName.default_description || "";
    dimensions = prodOrName.dimensions || prodOrName.specs?.dimensions || "";
    rawPrice = Number(prodOrName.price || prodOrName.default_rate || 0);
    category = prodOrName.category || "";
    if (prodOrName.capacity_litres && Number(prodOrName.capacity_litres) > 0) {
      capacityLitres = Number(prodOrName.capacity_litres);
    }
  }

  if (explicitCapacity && explicitCapacity > 0) {
    capacityLitres = explicitCapacity;
  }

  if (explicitUnitRate !== undefined && explicitUnitRate > 0) {
    rawPrice = explicitUnitRate;
  }

  let capacity = capacityLitres || 1;

  if (!capacityLitres) {
    const text = `${name} ${description} ${dimensions}`.trim();
    const klMatch = text.match(/([\d.]+)\s*(?:KL|KLD|kld|kl)/i);
    if (klMatch) {
      capacity = Math.round(parseFloat(klMatch[1]) * 1000);
    } else {
      const litreMatch = text.match(/([\d,]+)\s*(?:Ltrs|Litres|Ltr|litres|L\b)/i);
      if (litreMatch) {
        capacity = parseInt(litreMatch[1].replace(/,/g, ""), 10);
      } else {
        const numMatch = text.match(/\b(1000|2000|3000|4000|5000|6000|8000|10000|10500|12000|12500|15000|20000|21000|25000|30000|45000|50000)\b/);
        if (numMatch) {
          capacity = parseInt(numMatch[1], 10);
        }
      }
    }
  }

  let unitRate = rawPrice;
  let calculatedTotalRate = 0;

  const isTankOrVolume =
    category === "Tanks" ||
    category === "Water Tanks" ||
    capacity > 1 ||
    name.toLowerCase().includes("tank") ||
    name.toLowerCase().includes("kl");

  if (isTankOrVolume && capacity > 1) {
    if (rawPrice > 0 && rawPrice <= 500) {
      unitRate = rawPrice;
      calculatedTotalRate = Math.round(capacity * unitRate);
    } else if (rawPrice > 500) {
      calculatedTotalRate = rawPrice;
      unitRate = Number((rawPrice / capacity).toFixed(2));
    } else {
      unitRate = 10;
      calculatedTotalRate = Math.round(capacity * 10);
    }
  } else {
    calculatedTotalRate = rawPrice;
    unitRate = rawPrice;
  }

  return {
    capacity,
    unitRate,
    calculatedTotalRate
  };
}

// Reusable Searchable and Creatable Select component
interface SearchableCreatableSelectOption {
  id: string;
  name: string;
  subtitle?: string;
  badge?: string;
}

interface SearchableCreatableSelectProps {
  value: string;
  onValueChange: (val: string) => void;
  options: SearchableCreatableSelectOption[];
  placeholder: string;
  onCreate?: (inputValue: string) => Promise<string>;
  disabled?: boolean;
}

function SearchableCreatableSelect({
  value,
  onValueChange,
  options,
  placeholder,
  onCreate,
  disabled
}: SearchableCreatableSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  const selectedItem = options.find((opt) => opt.id === value || opt.name === value);

  const handleCreate = async () => {
    if (!onCreate || !search.trim()) return;
    setIsCreating(true);
    try {
      const newId = await onCreate(search.trim());
      onValueChange(newId);
      setOpen(false);
      setSearch("");
    } catch (err: any) {
      toast.error("Failed to add entry: " + err.message);
    } finally {
      setIsCreating(false);
    }
  };

  const filteredOptions = search.trim() === ""
    ? options
    : options.filter((opt) =>
      opt.name.toLowerCase().includes(search.toLowerCase()) ||
      (opt.subtitle && opt.subtitle.toLowerCase().includes(search.toLowerCase())) ||
      (opt.badge && opt.badge.toLowerCase().includes(search.toLowerCase()))
    );

  const exactMatch = options.some((opt) => opt.name.toLowerCase() === search.trim().toLowerCase());

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild disabled={disabled}>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="w-full justify-between h-9 text-left font-normal bg-background border-input text-xs"
        >
          <span className="truncate">
            {selectedItem ? selectedItem.name : placeholder}
          </span>
          <span className="text-muted-foreground ml-2 text-[10px]">▼</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[340px] sm:w-[380px] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder={`Search or type to add...`}
            value={search}
            onValueChange={setSearch}
            className="h-9"
          />
          <CommandList className="max-h-[260px] overflow-y-auto">
            {filteredOptions.length > 0 ? (
              <CommandGroup>
                {filteredOptions.map((opt) => (
                  <CommandItem
                    key={opt.id}
                    value={opt.id}
                    onSelect={() => {
                      onValueChange(opt.id);
                      setOpen(false);
                      setSearch("");
                    }}
                    className="flex justify-between items-center py-2 px-2.5 text-xs cursor-pointer hover:bg-muted/50 aria-selected:bg-muted"
                  >
                    <div className="flex flex-col min-w-0 pr-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-foreground truncate">{opt.name}</span>
                        {opt.badge && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-800 font-semibold uppercase tracking-wider shrink-0">
                            {opt.badge}
                          </span>
                        )}
                      </div>
                      {opt.subtitle && (
                        <span className="text-[10px] text-muted-foreground truncate mt-0.5">{opt.subtitle}</span>
                      )}
                    </div>
                    {value === opt.id && <span className="text-primary font-bold shrink-0 ml-2">✓</span>}
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : (
              <div className="py-6 text-center text-xs text-muted-foreground">No matches found.</div>
            )}

            {onCreate && search.trim() !== "" && !exactMatch && (
              <CommandGroup className="border-t border-border">
                <CommandItem
                  onSelect={handleCreate}
                  disabled={isCreating}
                  className="text-xs text-primary font-medium cursor-pointer flex items-center gap-1.5 p-2 bg-primary/5 hover:bg-primary/10"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{isCreating ? "Adding..." : `Add "${search.trim()}"`}</span>
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Deduplicates and formats address segments cleanly without repeating tokens
 * e.g. ["Chennai Corporation ltd", "Chennai, Koyambedu, Chennai", "Chennai", "Tamil Nadu"]
 * -> "Chennai Corporation ltd, Koyambedu, Chennai, Tamil Nadu"
 */
function cleanAddressParts(parts: (string | undefined | null)[]): string {
  const seenTokens = new Set<string>();
  const resultSegments: string[] = [];

  parts.forEach(part => {
    if (!part || typeof part !== "string") return;
    const segments = part.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean);
    segments.forEach(seg => {
      const lower = seg.toLowerCase();
      if (!seenTokens.has(lower)) {
        seenTokens.add(lower);
        resultSegments.push(seg);
      }
    });
  });

  return resultSegments.join(", ");
}

function formatDateDMY(dateStr: string) {
  if (!dateStr) return "N/A";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const day = String(d.getDate()).padStart(2, '0');
    const month = months[d.getMonth()];
    const year = d.getFullYear();
    return `${day}-${month}-${year}`;
  } catch {
    return dateStr;
  }
}

function formatDateNumericDMY(dateStr: string) {
  if (!dateStr) return "";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}-${month}-${year}`;
  } catch {
    return dateStr;
  }
}

function formatPrintedDateTime() {
  const d = new Date();
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = String(d.getFullYear()).slice(-2);
  const hours = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  return `${day}-${month}-${year} ${hours}:${mins}`;
}

function numberToWordsIndian(num: number): string {
  if (num === 0) return "Rupees Zero Only";
  const single = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
    "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"
  ];
  const double = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  const formatGroup = (n: number) => {
    let s = "";
    if (n >= 100) {
      s += single[Math.floor(n / 100)] + " Hundred ";
      n %= 100;
    }
    if (n >= 20) {
      s += double[Math.floor(n / 10)] + " ";
      n %= 10;
    }
    if (n > 0) {
      s += single[n] + " ";
    }
    return s.trim();
  };

  let word = "";
  let n = Math.floor(num);

  if (n >= 10000000) {
    word += formatGroup(Math.floor(n / 10000000)) + " Crore ";
    n %= 10000000;
  }
  if (n >= 100000) {
    word += formatGroup(Math.floor(n / 100000)) + " Lakh ";
    n %= 100000;
  }
  if (n >= 1000) {
    word += formatGroup(Math.floor(n / 1000)) + " Thousand ";
    n %= 1000;
  }
  if (n > 0) {
    word += formatGroup(n) + " ";
  }

  return ("Rupees " + word.trim() + " Only").replace(/\s+/g, " ");
}

function SalesOrdersPage() {
  const queryClient = useQueryClient();
  const routerState = useRouterState();
  const navigate = useNavigate();
  const searchStr = routerState.location.searchStr || "";
  const [view, setView] = useState<"list" | "form">("list");
  const [editingId, setEditingId] = useState<string | null>(null);

  // List view filters
  const [listSearch, setListSearch] = useState("");
  const [listStatusFilter, setListStatusFilter] = useState("all");
  const [listColState, setListColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  const logoUrl = typeof window !== "undefined" ? window.location.origin + "/vme-logo.png" : "/vme-logo.png";

  // Custom Dynamic Dropdown Lists States
  const [addressOptions, setAddressOptions] = useState<string[]>(INITIAL_ADDRESS_OPTIONS);
  const [contactOptions, setContactOptions] = useState<string[]>(INITIAL_CONTACT_OPTIONS);

  // BASIC INFORMATION Form States
  const [orderNo, setOrderNo] = useState("");
  const [orderDate, setOrderDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [workOrderNo, setWorkOrderNo] = useState("");
  const [quotationNo, setQuotationNo] = useState("");
  const [company, setCompany] = useState("VME Precast Products");
  const [partyId, setPartyId] = useState(""); // Client ID (from subcontractor_master / enquiry / quote)
  const [clientNameInput, setClientNameInput] = useState("");
  const [isManualClientEdit, setIsManualClientEdit] = useState(false);
  const [projectId, setProjectId] = useState("");

  const [advanceAmount, setAdvanceAmount] = useState(0);
  const [advanceRecoveryPct, setAdvanceRecoveryPct] = useState(0);
  const [retention, setRetention] = useState(0);
  const [handoverRetentionPct, setHandoverRetentionPct] = useState(0);
  const [tds, setTds] = useState(0);
  const [otherDeductionsPct, setOtherDeductionsPct] = useState(0);

  const [handoverDate, setHandoverDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [retentionPeriodMonths, setRetentionPeriodMonths] = useState(0);
  const [deliveryDate, setDeliveryDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().split("T")[0];
  });
  const [orderStatus, setOrderStatus] = useState("Active");
  const [remarks, setRemarks] = useState("");

  // ADDRESS / CONTACT INFORMATION Form States
  const [billingAddress, setBillingAddress] = useState("Purchase");
  const [deliveryAddress, setDeliveryAddress] = useState("Purchase");
  const [billingContact, setBillingContact] = useState("");
  const [deliveryContact, setDeliveryContact] = useState("");

  // ORDER BREAKUP INFORMATION (Budget & Actual)
  const [budgetProduction, setBudgetProduction] = useState<number>(0);
  const [budgetTransport, setBudgetTransport] = useState<number>(0);
  const [budgetErection, setBudgetErection] = useState<number>(0);
  const [actualProduction, setActualProduction] = useState<string | number>("");
  const [actualTransport, setActualTransport] = useState<string | number>("");
  const [actualErection, setActualErection] = useState<string | number>("");

  // ORDER INFORMATION (Line Items)
  const [itemsList, setItemsList] = useState<SalesOrderItem[]>([]);
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItemIdx, setEditingItemIdx] = useState<number | null>(null);
  const [itemModalForm, setItemModalForm] = useState<SalesOrderItem>({
    id: "",
    order_type: "Inclusive",
    item: "",
    uom: "Nos",
    qty: 1,
    rate: 0,
    unit_price: 0,
    capacity: 1,
    sgst: 9,
    cgst: 9,
    igst: 0,
    production: 0,
    supply: 0,
    erection: 0,
    desc: "",
    hsnCode: "68109100",
    isTankAssembly: false,
    splitTwoPiece: true,
    assemblyPieces: [],
    bodyPieceName: "",
    bodyDimensions: "",
    bodyRatePercent: 0,
    bodyRate: 0,
    coverPieceName: "",
    coverDimensions: "",
    coverRatePercent: 0,
    coverRate: 0,
  });

  // PRODUCT DETAILS TABLE
  const [elementsList, setElementsList] = useState<SalesOrderElement[]>([]);
  const [elementSearch, setElementSearch] = useState("");
  const [elementModalOpen, setElementModalOpen] = useState(false);
  const [editingElementIdx, setEditingElementIdx] = useState<number | null>(null);
  const [elementModalForm, setElementModalForm] = useState<SalesOrderElement>({
    id: "",
    product_type: "Tanks",
    product_id: "",
    product_name: "",
    product_rate: 0,
    capacity_qty: 1,
    dimensions: "",
    uom: "Nos",
    rate: 0,
    total: 0,
    sgst: 9,
    cgst: 9,
    igst: 0,
    delivery_date: new Date().toISOString().split("T")[0],
    payment_exp_date: new Date().toISOString().split("T")[0],
    isTankAssembly: false,
    splitTwoPiece: true,
    assemblyPieces: [],
    bodyPieceName: "",
    bodyDimensions: "",
    bodyRate: 0,
    coverPieceName: "",
    coverDimensions: "",
    coverRate: 0,
  });

  // Party Master Dialog States
  const [partyMasterOpen, setPartyMasterOpen] = useState(false);
  const [partyMasterMode, setPartyMasterMode] = useState<"create" | "edit">("create");
  const [editingPartyData, setEditingPartyData] = useState<PartyMasterData | null>(null);

  // Client dynamic selection states
  const [selectedBillingAddrId, setSelectedBillingAddrId] = useState<string>("");
  const [selectedDeliveryAddrId, setSelectedDeliveryAddrId] = useState<string>("");
  const [selectedBillingContactId, setSelectedBillingContactId] = useState<string>("");
  const [selectedDeliveryContactId, setSelectedDeliveryContactId] = useState<string>("");
  const [billingGstin, setBillingGstin] = useState<string>("");
  const [deliveryGstin, setDeliveryGstin] = useState<string>("");

  // Strictly Configurator products only (Standard + Saved Custom Tanks from Tank Configurator)
  const [customTankProducts, setCustomTankProducts] = useState<StandardProduct[]>([]);
  const libraryProducts = useMemo(() => {
    const base = getAllConfiguratorProducts();
    if (customTankProducts.length === 0) return base;
    const standardTanks = base.filter(
      (p) => p.category === "Tanks" || p.category === "Water Tanks"
    );
    const otherProducts = base.filter(
      (p) => p.category !== "Tanks" && p.category !== "Water Tanks"
    );
    return [...standardTanks, ...customTankProducts, ...otherProducts];
  }, [customTankProducts]);

  const refreshCustomConfiguratorTanks = useCallback(async () => {
    try {
      const custom = await fetchConfiguratorCustomTanks();
      setCustomTankProducts(custom);
    } catch {
      // ignore error
    }
  }, []);

  useEffect(() => {
    refreshCustomConfiguratorTanks();
    const handleUpdate = () => {
      refreshCustomConfiguratorTanks();
    };
    window.addEventListener("configurator-custom-tanks-updated", handleUpdate);
    return () => {
      window.removeEventListener("configurator-custom-tanks-updated", handleUpdate);
    };
  }, [refreshCustomConfiguratorTanks]);

  useEffect(() => {
    if (itemModalOpen || elementModalOpen) {
      refreshCustomConfiguratorTanks();
    }
  }, [itemModalOpen, elementModalOpen, refreshCustomConfiguratorTanks]);

  // Address details show modals
  const [addrDetail, setAddrDetail] = useState("");
  const [addrModalOpen, setAddrModalOpen] = useState(false);

  // Print Preview Dialog States
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [selectedPrintOrder, setSelectedPrintOrder] = useState<any | null>(null);

  // Fetch Projects strictly from Supabase project_master
  const { data: dbProjects = [] } = useQuery({
    queryKey: ["db_projects"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("project_master")
        .select("*")
        .order("project_name");
      if (error) throw error;
      return Array.isArray(data) ? data : [];
    }
  });

  // Fetch ONLY Clients (exclude labour/steel/service subcontractors, staff, drivers, suppliers) + merge Enquiry & Quotation customers
  const { data: dbClients = [], refetch: refetchClients } = useQuery({
    queryKey: ["sales_enquiries_clients", "sales_quotes_clients"],
    queryFn: async () => {
      const dbList: any[] = [];

      // 1. Fetch from Supabase sales_enquiries
      const enqCombinedMap = new Map<string, any>();
      try {
        const { data: enqData, error: enqError } = await (supabase as any)
          .from("sales_enquiries")
          .select("id, enquiry_no, customer_name, product_type, contact_person, phone, mobile, email, location, address_line1, address_line2, city, state, gst_no")
          .order("enquiry_date", { ascending: false });

        if (enqError) reportLoadError("customers from enquiries", enqError);
        if (!enqError && Array.isArray(enqData)) {
          enqData.forEach((e: any) => {
            if (e && e.customer_name) {
              const key = String(e.id || e.enquiry_no);
              enqCombinedMap.set(key, e);
            }
          });
        }
      } catch (e) {}

      // 3. Also pull customer records from sales_quotes so every Quotation client is selectable
      try {
        const { data: quoteData, error: quoteErr } = await (supabase as any)
          .from("sales_quotes")
          .select("id, quote_no, customer_name, enquiry_id, notes")
          .order("created_at", { ascending: false });
        if (quoteErr) reportLoadError("customers from quotations", quoteErr);
        if (!quoteErr && Array.isArray(quoteData)) {
          quoteData.forEach((q: any) => {
            const cust = String(q.customer_name || "").trim();
            if (!cust) return;
            let meta: any = {};
            if (q.notes && typeof q.notes === "string" && q.notes.trim().startsWith("{")) {
              try { meta = JSON.parse(q.notes); } catch {}
            }
            const key = String(q.enquiry_id || `quote-${q.id}`);
            if (!enqCombinedMap.has(key)) {
              enqCombinedMap.set(key, {
                id: q.enquiry_id || `quote-${q.id}`,
                enquiry_no: q.quote_no,
                customer_name: cust,
                contact_person: meta.contact_person || "",
                phone: meta.phone || "",
                mobile: meta.phone || "",
                email: meta.email || "",
                location: meta.location || "",
                address_line1: meta.address_line1 || "",
                address_line2: meta.address_line2 || "",
                city: meta.city || "",
                state: meta.state || "Tamil Nadu",
                gst_no: meta.gst_no || "",
              });
            }
          });
        }
      } catch {}

      const map = new Map<string, any>();
      dbList.forEach(c => map.set(c.id, c));

      // Merge clients from all received enquiries
      const allEnquiries = Array.from(enqCombinedMap.values());
      for (const enq of allEnquiries) {
        const rawName = (enq.customer_name || "").trim();
        if (!rawName || rawName.toLowerCase() === "valued client") continue;

        // Check if an existing client has the same name (case-insensitive)
        const existingClient = Array.from(map.values()).find(c =>
          (c.company_name || c.name || "").trim().toLowerCase() === rawName.toLowerCase()
        );

        const rawLocation = (enq.location || "").trim();
        const rawCity = (enq.city || "").trim();
        const rawAddr1 = (enq.address_line1 || "").trim();
        const rawAddr2 = (enq.address_line2 || "").trim();
        const state = (enq.state || "").trim() || "Tamil Nadu";
        const gstin = (enq.gst_no || "").trim();
        const pan = (enq.pan || "").trim() || (gstin.length >= 12 ? gstin.slice(2, 12) : "");
        const enqNo = enq.enquiry_no || (enq.id ? `ENQ-${String(enq.id).slice(0, 4)}` : "ENQ");

        // Clean tokens from location
        const locSegments = rawLocation.split(/[,;\n]+/).map((s: string) => s.trim()).filter(Boolean);
        const citySegments = rawCity.split(/[,;\n]+/).map((s: string) => s.trim()).filter(Boolean);
        const cleanCity = citySegments[0] || (locSegments.length > 0 ? locSegments[locSegments.length - 1] : "Chennai");

        // Clean street/location string
        const cleanAddr1 = cleanAddressParts([rawAddr1, rawAddr2, rawLocation]);
        const siteTag = locSegments.length > 1
          ? locSegments.filter((t: string) => t.toLowerCase() !== cleanCity.toLowerCase())[0] || locSegments[0]
          : (locSegments[0] || cleanCity);

        // 1. Billing Address (Head Office / Primary Billing)
        const billingAddr: ClientAddress = {
          id: `addr-enq-${enq.id || Math.random().toString(36).slice(2, 7)}-bill`,
          label: "Head Office / Billing",
          address_type: "Billing",
          company_name: rawName,
          address_line1: rawAddr1 || cleanAddr1 || "Head Office",
          address_line2: rawAddr2,
          city: cleanCity,
          pincode: enq.pincode || enq.pin_code || "",
          state: state,
          country: "India",
          gstin: gstin,
          pan: pan
        };

        // 2. Delivery / Site Address
        const deliveryAddr: ClientAddress = {
          id: `addr-enq-${enq.id || Math.random().toString(36).slice(2, 7)}-del`,
          label: siteTag ? `Site (${siteTag})` : "Site Delivery Address",
          address_type: "Delivery",
          company_name: rawName,
          address_line1: cleanAddr1 || rawLocation || "Site Location",
          address_line2: "",
          city: cleanCity,
          pincode: enq.pincode || enq.pin_code || "",
          state: state,
          country: "India",
          gstin: gstin,
          pan: pan
        };

        // 1. Billing Contact
        const billingContactObj: ClientContact = {
          id: `cont-enq-${enq.id || Math.random().toString(36).slice(2, 7)}-bill`,
          salutation: "Mr.",
          name: enq.contact_person || rawName,
          mobile: enq.mobile || enq.phone || "",
          phone: enq.phone || enq.mobile || "",
          email: enq.email || "",
          location_tag: "Main Office"
        };

        // 2. Site / Delivery Contact
        const deliveryContactObj: ClientContact = {
          id: `cont-enq-${enq.id || Math.random().toString(36).slice(2, 7)}-del`,
          salutation: "Mr.",
          name: enq.contact_person || rawName,
          mobile: enq.mobile || enq.phone || "",
          phone: enq.phone || enq.mobile || "",
          email: enq.email || "",
          location_tag: siteTag ? `Site (${siteTag})` : "Site Contact"
        };

        if (existingClient) {
          existingClient.is_enquiry_client = true;
          existingClient.enquiry_nos = Array.from(new Set([...(existingClient.enquiry_nos || []), enqNo].filter(Boolean)));
          if (!existingClient.gst && gstin) existingClient.gst = gstin;
          if (!existingClient.pan && pan) existingClient.pan = pan;
          if (!existingClient.email && enq.email) existingClient.email = enq.email;
          if (!existingClient.mobile && (enq.mobile || enq.phone)) existingClient.mobile = enq.mobile || enq.phone;
          if (!existingClient.contact_person && enq.contact_person) existingClient.contact_person = enq.contact_person;

          // Merge addresses if not duplicated
          if (Array.isArray(existingClient.addresses) && existingClient.addresses.length > 0) {
            const hasDelivery = existingClient.addresses.some((a: ClientAddress) =>
              a.address_type === "Delivery" || (a.label && a.label.toLowerCase().includes("delivery")) || (a.label && a.label.includes(siteTag))
            );
            if (!hasDelivery) {
              existingClient.addresses.push(deliveryAddr);
            }
          } else {
            existingClient.addresses = [billingAddr, deliveryAddr];
          }

          // Merge contacts if not duplicated
          if (Array.isArray(existingClient.contacts) && existingClient.contacts.length > 0) {
            const hasDeliveryContact = existingClient.contacts.some((c: ClientContact) =>
              c.location_tag && c.location_tag.includes(siteTag)
            );
            if (!hasDeliveryContact && (enq.contact_person || enq.mobile || enq.phone)) {
              existingClient.contacts.push(deliveryContactObj);
            }
          } else {
            existingClient.contacts = (enq.contact_person || enq.mobile || enq.phone || enq.email)
              ? [billingContactObj, deliveryContactObj]
              : [];
          }
        } else {
          // New Enquiry Client
          const enqClientId = `cli-enq-${enq.id || encodeURIComponent(rawName.toLowerCase().replace(/[^a-z0-9]/g, "-"))}`;

          const clientAddresses: ClientAddress[] = [billingAddr, deliveryAddr];
          const clientContacts: ClientContact[] = (enq.contact_person || enq.mobile || enq.phone || enq.email)
            ? [billingContactObj, deliveryContactObj]
            : [];

          map.set(enqClientId, {
            id: enqClientId,
            company_name: rawName,
            name: rawName,
            contractor_name: rawName,
            party_type: "Client (Enquiry)",
            pan_no: pan,
            pan: pan,
            gst: gstin,
            email: enq.email || "",
            website: "",
            status: "Active",
            nature_of_work: "Precast Supply & Construction",
            petty_cash_ledger: false,
            address: cleanAddressParts([rawName, cleanAddr1, cleanCity, state]),
            contact_person: enq.contact_person || rawName,
            mobile: enq.mobile || enq.phone || "",
            addresses: clientAddresses,
            contacts: clientContacts,
            is_enquiry_client: true,
            enquiry_no: enqNo,
            enquiry_nos: [enqNo],
            source: "enquiry"
          });
        }
      }

      return Array.from(map.values());
    }
  });

  // Listen to live CRM enquiry updates
  // Ensure any stale localStorage Sales Order caches are permanently removed
  useEffect(() => {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem("vme_sales_orders_store_v1");
      window.localStorage.removeItem("vme_sales_orders_cache_v1");
    }
    const handleSync = () => {
      refetchClients();
    };
    window.addEventListener(ENQUIRIES_UPDATED_EVENT, handleSync);
    return () => {
      window.removeEventListener(ENQUIRIES_UPDATED_EVENT, handleSync);
    };
  }, [refetchClients]);

  // Fetch Sales Orders strictly from Supabase PostgreSQL
  const { data: orderList = [], isLoading, refetch: refetchOrders } = useQuery({
    queryKey: ["sales_orders_all"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("work_orders")
        .select("*, project:project_master(*), contractor:subcontractor_master(*), supplier:site_daily_suppliers(*), lines:work_order_lines(*)")
        .or("wo_type.eq.Sales Order,wo_type.eq.sales_order,wo_type.ilike.%sales%")
        .order("created_at", { ascending: false });

      if (error) {
        throw new Error(`Failed to load sales orders from database: ${error.message}`);
      }

      const remoteData = Array.isArray(data) ? data : [];
      return remoteData
        .map((o: any) => {
          const woNum = String(o.wo_number || "").trim();
          const pName = String(o.project?.project_name || "").toLowerCase();
          const pCode = String(o.project?.project_code || "").toUpperCase();
          const isTankOrder =
            woNum === "93" ||
            woNum === "94" ||
            woNum === "96" ||
            pName.includes("tank") ||
            pName.includes("vme") ||
            pName.includes("prestige") ||
            pCode === "PR-TANKS" ||
            pCode === "WT-2601" ||
            pCode === "PR-2603";

          if (isTankOrder) {
            const prTanksFound = dbProjects.find((p: any) => p.project_code === "PR-TANKS");
            o.project = {
              id: prTanksFound?.id || o.project_id,
              project_code: "PR-TANKS",
              project_name: "Precast Tanks Division",
              factory_costcentre: "Water Tank-Factory",
            };
            if (prTanksFound?.id && o.project_id !== prTanksFound.id) {
              o.project_id = prTanksFound.id;
            }
          }
          return o;
        })
        .sort((a: any, b: any) => {
          const numA = salesOrderSortKey(a.wo_number);
          const numB = salesOrderSortKey(b.wo_number);
          return numB - numA;
        });
    }
  });

  // Fetch Sales Quotes strictly from Supabase sales_quotes
  const { data: dbQuotations = [] } = useQuery({
    queryKey: ["sales_quotes_for_sales_orders"],
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("sales_quotes")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) return [];
      return Array.isArray(data) ? data : [];
    }
  });

  // Mapped options list
  const projectSelectOptions = useMemo(() => {
    return dbProjects.map((p: any) => ({
      id: p.id,
      name: `${p.project_code || 'PROJ'} - ${p.project_name}`
    }));
  }, [dbProjects]);

  const clientOptions = useMemo(() => {
    return dbClients.map((item: any) => {
      const companyName = item.company_name || item.name || item.contractor_name || "Unnamed Client";
      const enqInfo = item.is_enquiry_client || item.source === "enquiry" || item.enquiry_no || (item.enquiry_nos && item.enquiry_nos.length > 0)
        ? (item.enquiry_nos && item.enquiry_nos.length > 0 ? item.enquiry_nos.join(", ") : item.enquiry_no || "Enquiry")
        : "";
      const contactInfo = item.contact_person || (item.contacts?.[0]?.name && item.contacts[0].name !== companyName ? item.contacts[0].name : "");
      const phoneInfo = item.mobile || item.phone || item.contacts?.[0]?.mobile || "";
      const locationInfo = item.city || item.addresses?.[0]?.city || "";

      const subtitleParts = [
        enqInfo ? `Enquiry: ${enqInfo}` : null,
        contactInfo ? contactInfo : null,
        phoneInfo ? phoneInfo : null,
        locationInfo ? locationInfo : null
      ].filter(Boolean);

      return {
        id: item.id,
        name: companyName,
        subtitle: subtitleParts.join(" · "),
        badge: (item.is_enquiry_client || item.source === "enquiry" || enqInfo) ? "Enquiry" : undefined
      };
    });
  }, [dbClients]);

  const quotationOptions = useMemo(() => {
    // Group by base quote number (strip -R1, -R2, etc.) and keep only the latest revision
    const latestByBase = new Map<string, { q: any; rev: number }>();
    const parseRev = (qNo: string) => {
      const slashRev = (qNo || "").trim().match(/^QUO\/[^/]+\/\d+\/(\d+)$/i);
      if (slashRev) return parseInt(slashRev[1], 10);
      const m = qNo.match(/-R(\d+)$/i);
      return m ? parseInt(m[1], 10) : 0;
    };
    const getBase = (qNo: string) => {
      const trimmed = (qNo || "").trim();
      const slashRev = trimmed.match(/^(QUO\/[^/]+\/\d+)\/\d+$/i);
      if (slashRev) return slashRev[1];
      return trimmed.replace(/-R\d+$/i, "").trim();
    };

    for (const q of dbQuotations) {
      const qNo = q.quote_no || `QUO-${q.id.slice(0, 6)}`;
      const base = getBase(qNo);
      const rev = parseRev(qNo);
      const existing = latestByBase.get(base);
      if (!existing || rev > existing.rev) {
        latestByBase.set(base, { q, rev });
      }
    }

    return Array.from(latestByBase.values()).map(({ q }) => {
      const qNo = q.quote_no || `QUO-${q.id.slice(0, 6)}`;
      const clientName = q.customer_name ? ` · ${q.customer_name}` : "";
      const amt = (q.total_amount || q.quote_amount) ? ` (₹${Number(q.total_amount || q.quote_amount).toLocaleString("en-IN")})` : "";
      return {
        id: qNo,
        name: `${qNo}${clientName}${amt}`,
        rawQuote: q
      };
    });
  }, [dbQuotations]);

  // Helper to compute next sequential order number
  const computeNextOrderNo = (orders: any[], dateStr?: string) =>
    nextSalesOrderNo((orders || []).map((row: any) => row.wo_number), dateStr || orderDate);

  // Automatically populate order number if not set; a new order dated in another financial year
  // takes that year's next number.
  useEffect(() => {
    if (view !== "form" || editingId) return;
    if (!orderNo || (isAutoSalesOrderNo(orderNo) && !orderNo.toUpperCase().startsWith(salesOrderPrefix(orderDate)))) {
      setOrderNo(computeNextOrderNo(orderList, orderDate));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, editingId, orderNo, orderList, orderDate]);

  const addrOptionsList = useMemo(() => addressOptions.map(o => ({ id: o, name: o })), [addressOptions]);
  const contactOptionsList = useMemo(() => contactOptions.map(o => ({ id: o, name: o })), [contactOptions]);

  // Project Creation Handler (persists strictly to Supabase project_master)
  const handleCreateProject = async (query: string) => {
    const projectCode = "PROJ-" + Math.floor(100 + Math.random() * 900);
    const { data, error } = await (supabase as any)
      .from("project_master")
      .insert({
        project_name: query,
        project_code: projectCode,
      })
      .select()
      .single();

    if (error || !data?.id) {
      toast.error(`Failed to create project: ${error?.message || "Database error"}`);
      return "";
    }

    queryClient.invalidateQueries({ queryKey: ["db_projects"] });
    toast.success(`Project "${query}" saved to database!`);
    return data.id;
  };

  const handleCreateClient = async (query: string) => {
    const newParty: PartyMasterData = {
      party_name: query,
      pan_no: "",
      party_type: "Client (Client)",
      email: "",
      status: "Active",
      website: "",
      nature_of_work: "",
      petty_cash_ledger: false,
      addresses: [{
        id: "addr-" + Date.now(),
        label: "Billing",
        address_type: "Billing",
        address_line1: "",
        city: "Chennai",
        pincode: "",
        state: "Tamil Nadu",
        country: "India",
        gstin: "",
        pan: ""
      }],
      contacts: [{
        id: "cont-" + Date.now(),
        salutation: "Mr.",
        name: query.split(" ")[0] || "Contact",
        mobile: "",
        email: "",
        location_tag: "Main Office"
      }]
    };
    await handleSavePartyMaster(newParty);
    return newParty.id || query;
  };

  // Client Selection & Auto-Fill Handler
  const handleSelectClient = (selectedId: string) => {
    setPartyId(selectedId);
    const client = dbClients.find((c: any) => c.id === selectedId);
    if (!client) return;
    setClientNameInput(client.company_name || client.name || client.contractor_name || "");

    const addrs: ClientAddress[] = Array.isArray(client.addresses) ? client.addresses : [];
    if (addrs.length > 0) {
      const bAddr = addrs.find(a => a.address_type === "Billing" || a.label.toLowerCase().includes("billing")) || addrs[0];
      const dAddr = addrs.find(a => a.address_type === "Delivery" || a.label.toLowerCase().includes("delivery") || a.label.toLowerCase().includes("site")) || (addrs.length > 1 ? addrs[1] : addrs[0]);

      const formatAddr = (a: ClientAddress) => cleanAddressParts([
        a.company_name || client.company_name,
        a.address_line1,
        a.address_line2,
        a.city,
        a.pincode,
        a.state
      ]);

      setSelectedBillingAddrId(bAddr.id);
      setSelectedDeliveryAddrId(dAddr.id);
      setBillingAddress(formatAddr(bAddr));
      setDeliveryAddress(formatAddr(dAddr));
      setBillingGstin(bAddr.gstin || client.gst || client.gst_details || "");
      setDeliveryGstin(dAddr.gstin || client.gst || client.gst_details || "");
    } else if (client.address) {
      setSelectedBillingAddrId("");
      setSelectedDeliveryAddrId("");
      const cleanSingleAddr = cleanAddressParts([client.company_name, client.address]);
      setBillingAddress(cleanSingleAddr);
      setDeliveryAddress(cleanSingleAddr);
      setBillingGstin(client.gst || client.gst_details || "");
      setDeliveryGstin(client.gst || client.gst_details || "");
    }

    const conts: ClientContact[] = Array.isArray(client.contacts) ? client.contacts : [];
    if (conts.length > 0) {
      const c1 = conts.find(c => c.location_tag && (c.location_tag.toLowerCase().includes("main") || c.location_tag.toLowerCase().includes("billing") || c.location_tag.toLowerCase().includes("office"))) || conts[0];
      const c2 = conts.find(c => c.location_tag && (c.location_tag.toLowerCase().includes("site") || c.location_tag.toLowerCase().includes("delivery"))) || (conts.length > 1 ? conts[1] : conts[0]);
      setSelectedBillingContactId(c1.id);
      setSelectedDeliveryContactId(c2.id);
      setBillingContact(`${c1.salutation ? c1.salutation + ' ' : ''}${c1.name}${c1.mobile ? ' (' + c1.mobile + ')' : ''}`);
      setDeliveryContact(`${c2.salutation ? c2.salutation + ' ' : ''}${c2.name}${c2.mobile ? ' (' + c2.mobile + ')' : ''}`);
    } else if (client.contact_person) {
      setSelectedBillingContactId("");
      setSelectedDeliveryContactId("");
      const txt = `${client.contact_person}${client.mobile ? ' (' + client.mobile + ')' : ''}`;
      setBillingContact(txt);
      setDeliveryContact(txt);
    }
  };

  const handleSelectBillingAddressById = (addrId: string) => {
    setSelectedBillingAddrId(addrId);
    if (addrId === "__custom__") return;
    const client = dbClients.find((c: any) => c.id === partyId);
    const match = client?.addresses?.find((a: ClientAddress) => a.id === addrId);
    if (match) {
      const txt = cleanAddressParts([match.company_name || client.company_name, match.address_line1, match.address_line2, match.city, match.pincode, match.state]);
      setBillingAddress(txt);
      setBillingGstin(match.gstin || client.gst || "");
    }
  };

  const handleSelectDeliveryAddressById = (addrId: string) => {
    setSelectedDeliveryAddrId(addrId);
    if (addrId === "__custom__") return;
    const client = dbClients.find((c: any) => c.id === partyId);
    const match = client?.addresses?.find((a: ClientAddress) => a.id === addrId);
    if (match) {
      const txt = cleanAddressParts([match.company_name || client.company_name, match.address_line1, match.address_line2, match.city, match.pincode, match.state]);
      setDeliveryAddress(txt);
      setDeliveryGstin(match.gstin || client.gst || "");

      // Auto-check if there's a contact assigned to this delivery location
      if (Array.isArray(client.contacts)) {
        const matchingContact = client.contacts.find((c: ClientContact) =>
          c.location_tag && match.label && (
            c.location_tag.toLowerCase().includes(match.label.toLowerCase()) ||
            match.label.toLowerCase().includes(c.location_tag.toLowerCase())
          )
        );
        if (matchingContact) {
          setSelectedDeliveryContactId(matchingContact.id);
          setDeliveryContact(`${matchingContact.salutation ? matchingContact.salutation + ' ' : ''}${matchingContact.name}${matchingContact.mobile ? ' (' + matchingContact.mobile + ')' : ''}`);
        }
      }
    }
  };

  const handleSelectBillingContactById = (contId: string) => {
    setSelectedBillingContactId(contId);
    if (contId === "__custom__") return;
    const client = dbClients.find((c: any) => c.id === partyId);
    const match = client?.contacts?.find((c: ClientContact) => c.id === contId);
    if (match) {
      setBillingContact(`${match.salutation ? match.salutation + ' ' : ''}${match.name}${match.mobile ? ' (' + match.mobile + ')' : ''}`);
    }
  };

  const handleSelectDeliveryContactById = (contId: string) => {
    setSelectedDeliveryContactId(contId);
    if (contId === "__custom__") return;
    const client = dbClients.find((c: any) => c.id === partyId);
    const match = client?.contacts?.find((c: ClientContact) => c.id === contId);
    if (match) {
      setDeliveryContact(`${match.salutation ? match.salutation + ' ' : ''}${match.name}${match.mobile ? ' (' + match.mobile + ')' : ''}`);
    }
  };

  // Master Party Save Handler
  const handleSavePartyMaster = async (data: PartyMasterData) => {
    const isEdit = !!data.id;
    const clientId = data.id || `cli-${Date.now()}`;
    const primaryAddr = data.addresses[0] || null;
    const primaryCont = data.contacts[0] || null;

    const formattedAddr = primaryAddr
      ? [primaryAddr.address_line1, primaryAddr.address_line2, primaryAddr.city, primaryAddr.pincode, primaryAddr.state, primaryAddr.country].filter(Boolean).join(", ")
      : "";

    const remarksMeta = JSON.stringify({
      party_name: data.party_name,
      pan_no: data.pan_no,
      party_type: data.party_type,
      email: data.email,
      status: data.status,
      website: data.website,
      nature_of_work: data.nature_of_work,
      petty_cash_ledger: data.petty_cash_ledger,
      addresses: data.addresses,
      contacts: data.contacts
    });

    const clientRecord: any = {
      id: clientId,
      company_name: data.party_name,
      name: data.party_name,
      contractor_name: data.party_name,
      contact_person: primaryCont ? `${primaryCont.salutation || ''} ${primaryCont.name}`.trim() : "",
      mobile: primaryCont?.mobile || "",
      alternate_mobile: primaryCont?.phone || "",
      email: data.email || primaryCont?.email || "",
      pan: data.pan_no || primaryAddr?.pan || "",
      gst: primaryAddr?.gstin || "",
      address: formattedAddr,
      city: primaryAddr?.city || "",
      state: primaryAddr?.state || "Tamil Nadu",
      pincode: primaryAddr?.pincode || "",
      status: data.status || "Active",
      remarks: remarksMeta,
      addresses: data.addresses,
      contacts: data.contacts
    };

    // 1. Supabase persistence in sales_enquiries (never subcontractor_master).
    // Errors are thrown, so the dialog stays open and shows them.
    {
      const rawEnqId = clientId.startsWith("cli-enq-") ? clientId.replace(/^cli-enq-/, "") : clientId;
      const isUuidEnq = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawEnqId);
      const enqPayload: any = {
        customer_name: clientRecord.company_name,
        contact_person: clientRecord.contact_person || null,
        phone: clientRecord.mobile || null,
        mobile: clientRecord.mobile || null,
        email: clientRecord.email || null,
        address_line1: primaryAddr?.address_line1 || null,
        address_line2: primaryAddr?.address_line2 || null,
        city: primaryAddr?.city || null,
        state: primaryAddr?.state || null,
        gst_no: primaryAddr?.gstin || null,
      };

      if (isEdit && isUuidEnq) {
        // Never touch requirement_details or location here: on a real enquiry they hold the
        // products, the rate analysis and the site.
        const updated = await (supabase as any)
          .from("sales_enquiries")
          .update(enqPayload)
          .eq("id", rawEnqId)
          .select("id");
        throwIfSaveFailed(updated, "the customer");
        if (!updated.data?.length) throw new Error("the customer was not found, or you do not have permission.");
        clientRecord.id = `cli-enq-${rawEnqId}`;
      } else {
        const { data: inserted, error: insertErr } = await (supabase as any)
          .from("sales_enquiries")
          .insert({
            ...enqPayload,
            location: clientRecord.city || clientRecord.address || null,
            requirement_details: remarksMeta,
            enquiry_no: `SO-CLI-${Date.now().toString().slice(-6)}`,
            source: "sales_order",
            status: "Converted",
          })
          .select("id")
          .single();
        throwIfSaveFailed({ error: insertErr }, "the customer");
        if (inserted?.id) {
          clientRecord.id = `cli-enq-${inserted.id}`;
        }
      }
    }

    await refetchClients();
    setPartyId(clientRecord.id);

    if (data.addresses.length > 0) {
      const bAddr = data.addresses.find(a => a.address_type === "Billing" || a.label.toLowerCase().includes("billing")) || data.addresses[0];
      const dAddr = data.addresses.find(a => a.address_type === "Delivery" || a.label.toLowerCase().includes("delivery")) || (data.addresses.length > 1 ? data.addresses[1] : data.addresses[0]);

      const bText = [bAddr.company_name || data.party_name, bAddr.address_line1, bAddr.address_line2, bAddr.city, bAddr.pincode, bAddr.state].filter(Boolean).join(", ");
      const dText = [dAddr.company_name || data.party_name, dAddr.address_line1, dAddr.address_line2, dAddr.city, dAddr.pincode, dAddr.state].filter(Boolean).join(", ");

      setSelectedBillingAddrId(bAddr.id);
      setSelectedDeliveryAddrId(dAddr.id);
      setBillingAddress(bText);
      setDeliveryAddress(dText);
      setBillingGstin(bAddr.gstin || "");
      setDeliveryGstin(dAddr.gstin || "");
    }

    if (data.contacts.length > 0) {
      const c1 = data.contacts[0];
      const c2 = data.contacts.length > 1 ? data.contacts[1] : data.contacts[0];
      setSelectedBillingContactId(c1.id);
      setSelectedDeliveryContactId(c2.id);
      setBillingContact(`${c1.salutation ? c1.salutation + ' ' : ''}${c1.name}${c1.mobile ? ' (' + c1.mobile + ')' : ''}`);
      setDeliveryContact(`${c2.salutation ? c2.salutation + ' ' : ''}${c2.name}${c2.mobile ? ' (' + c2.mobile + ')' : ''}`);
    }

    toast.success(`Client "${data.party_name}" saved & selected!`);
  };

  const handleOpenEditClient = () => {
    if (!partyId) {
      toast.error("Please select a client to edit first");
      return;
    }
    const client = dbClients.find((c: any) => c.id === partyId);
    if (!client) {
      toast.error("Selected client details not found");
      return;
    }

    // Construct PartyMasterData from client object
    const partyData: PartyMasterData = {
      // Keep the id, so saving updates this customer instead of adding a second one
      id: client.id || "",
      party_name: client.company_name || client.name || client.contractor_name || "",
      pan_no: client.pan || client.pan_no || "",
      party_type: client.party_type || "Client (Client)",
      email: client.email || "",
      status: client.status === "Inactive" ? "Inactive" : "Active",
      website: client.website || "",
      nature_of_work: client.nature_of_work || "Precast Supply & Construction",
      petty_cash_ledger: !!client.petty_cash_ledger,
      addresses: Array.isArray(client.addresses) && client.addresses.length > 0
        ? client.addresses
        : [{
          id: "addr-" + Date.now(),
          label: "Billing",
          address_type: "Billing",
          address_line1: client.address || "",
          city: client.city || "Chennai",
          pincode: client.pincode || "",
          state: client.state || "Tamil Nadu",
          country: "India",
          gstin: client.gst || "",
          pan: client.pan || ""
        }],
      contacts: Array.isArray(client.contacts) && client.contacts.length > 0
        ? client.contacts
        : [{
          id: "cont-" + Date.now(),
          salutation: "Mr.",
          name: client.contact_person || client.contactPerson || "Contact Person",
          mobile: client.mobile || client.phone || "",
          email: client.email || "",
          location_tag: "Main Office"
        }]
    };

    setEditingPartyData(partyData);
    setPartyMasterMode("edit");
    setPartyMasterOpen(true);
  };

  const handleCreateAddress = async (query: string) => {
    setAddressOptions(prev => [...prev, query]);
    toast.success(`Address "${query}" added!`);
    return query;
  };

  const handleCreateContact = async (query: string) => {
    setContactOptions(prev => [...prev, query]);
    toast.success(`Contact "${query}" added!`);
    return query;
  };

  // Selected party & project details for print preview
  const selectedPartyDetails = useMemo(() => {
    const match = partyId ? dbClients.find((item: any) => item.id === partyId) : null;
    const effectiveName = (clientNameInput || match?.company_name || match?.name || match?.contractor_name || "").trim();
    if (!match && !effectiveName) return null;
    return {
      id: match?.id || partyId || "manual-client",
      name: effectiveName || "Unnamed Client",
      address: match?.address || billingAddress || "N/A",
      contactPerson: match?.contact_person || match?.contactPerson || billingContact || "N/A",
      mobile: match?.mobile || match?.phone || "N/A",
      email: match?.email || "N/A",
      gst: match?.gst || match?.gst_details || deliveryGstin || billingGstin || "URP",
      pan: match?.pan || match?.pan_no || "N/A",
      addresses: Array.isArray(match?.addresses) ? match.addresses : [],
      contacts: Array.isArray(match?.contacts) ? match.contacts : [],
      delivery_gstin: deliveryGstin,
      billing_gstin: billingGstin,
      is_enquiry_client: !!match?.is_enquiry_client,
      enquiry_no: match?.enquiry_no || (match?.enquiry_nos ? match.enquiry_nos.join(", ") : "")
    };
  }, [partyId, clientNameInput, dbClients, billingAddress, billingContact, deliveryGstin, billingGstin]);

  const selectedProjectDetails = useMemo(() => {
    if (!projectId) return null;
    return dbProjects.find((p: any) => p.id === projectId);
  }, [projectId, dbProjects]);

  const detectedDivision = useMemo(() => {
    return detectSalesOrderDivision({
      elements: elementsList,
      items: itemsList,
      remarks,
    });
  }, [elementsList, itemsList, remarks]);

  const formOrderObject = useMemo(() => {
    return {
      wo_number: orderNo || "Draft",
      wo_type: "Sales Order",
      valid_from: orderDate,
      ref_no: workOrderNo,
      work_order_no: workOrderNo,
      quotation_no: quotationNo,
      company: company,
      project: selectedProjectDetails,
      party: selectedPartyDetails,
      tcs: 0,
      tds: tds,
      retention: retention,
      advance_amount: advanceAmount,
      advance_recovery_pct: advanceRecoveryPct,
      handover_retention_pct: handoverRetentionPct,
      other_deductions_pct: otherDeductionsPct,
      handover_date: handoverDate,
      retention_period_months: retentionPeriodMonths,
      delivery_date: deliveryDate,
      billing_address: billingAddress,
      delivery_address: deliveryAddress,
      billing_contact: billingContact,
      delivery_contact: deliveryContact,
      remarks,
      elements: elementsList,
      lines: itemsList.map((it, idx) => ({
        id: it.id || idx,
        work_type_name: it.item,
        order_type: it.order_type || "Inclusive",
        uom: it.uom,
        estimated_qty: it.qty,
        rate: it.rate,
        hsn_code: it.hsnCode || "68109100",
        sgst: it.sgst,
        cgst: it.cgst,
        igst: it.igst,
        production: it.production,
        supply: it.supply,
        erection: it.erection,
        description: it.desc
      }))
    };
  }, [
    orderNo, orderDate, workOrderNo, quotationNo, company, selectedProjectDetails, selectedPartyDetails,
    tds, retention, advanceAmount, advanceRecoveryPct, handoverRetentionPct, otherDeductionsPct,
    handoverDate, retentionPeriodMonths, deliveryDate,
    billingAddress, deliveryAddress, billingContact, deliveryContact,
    remarks, itemsList, elementsList
  ]);

  // Unified items list for Print Preview: Uses Product details if available, else Order Information lines
  const printItemsList = useMemo(() => {
    if (!selectedPrintOrder) return [];
    const elements = selectedPrintOrder.elements || [];
    if (elements.length > 0) {
      return elements.map((el: any, idx: number) => {
        const qty = Number(el.capacity_qty || 1);
        const total = Number(el.total || 0) > 0 ? Number(el.total) : (qty * Number(el.rate || el.product_rate || 0));
        const unitRate = qty > 0 ? (total / qty) : Number(el.rate || el.product_rate || 0);

        // Build subline description matching SalesWorkOrder-93.pdf
        const subtitleParts = [el.product_name, el.dimensions, el.product_type && el.product_type !== "Precast" ? el.product_type : ""].filter(Boolean);
        const subDesc = subtitleParts.length > 0 ? subtitleParts.join(" - ") : (el.product_name || "Precast Product");

        return {
          id: el.id || `el-${idx}`,
          work_type_name: "Sales/Services of Finished Goods",
          description: subDesc,
          hsn_code: el.hsn_code || "68109100",
          uom: el.uom || "Nos",
          qty: qty,
          rate: unitRate,
          amount: total,
          sgst: el.sgst !== undefined ? el.sgst : 9,
          cgst: el.cgst !== undefined ? el.cgst : 9,
          igst: el.igst !== undefined ? el.igst : 0
        };
      });
    }

    const lines = selectedPrintOrder.lines || [];
    if (lines.length > 0) {
      return lines.map((line: any, idx: number) => {
        const qty = Number(line.estimated_qty || line.qty || 1);
        const rate = Number(line.rate || 0);
        const amt = Number(line.estimated_value || line.total || (qty * rate));
        const unitRate = qty > 0 ? amt / qty : rate;
        return {
          id: line.id || `line-${idx}`,
          work_type_name: "Sales/Services of Finished Goods",
          description: line.description || line.work_type_name || "",
          hsn_code: line.hsn_code || "68109100",
          uom: line.uom || "Nos",
          qty: qty,
          rate: unitRate,
          amount: amt,
          sgst: line.sgst !== undefined ? line.sgst : 9,
          cgst: line.cgst !== undefined ? line.cgst : 9,
          igst: line.igst !== undefined ? line.igst : 0
        };
      });
    }

    return [{
      id: "fallback-1",
      work_type_name: "Sales/Services of Finished Goods",
      description: "Precast Products",
      hsn_code: "68109100",
      uom: "Nos",
      qty: 1,
      rate: 0,
      amount: 0,
      sgst: 9,
      cgst: 9,
      igst: 0
    }];
  }, [selectedPrintOrder]);

  const printTotals = useMemo(() => {
    if (!selectedPrintOrder) {
      return {
        subtotal: 0,
        sgst: 0,
        cgst: 0,
        igst: 0,
        tds: 0,
        retention: 0,
        tcs: 0,
        total: 0,
        sgstPct: 9,
        cgstPct: 9,
        igstPct: 0,
        tdsPct: 0,
        retentionPct: 0,
      };
    }

    let subtotal = 0;
    let sgstTotal = 0;
    let cgstTotal = 0;
    let igstTotal = 0;
    const firstItem = printItemsList[0] || {};
    const sgstRate = firstItem.sgst !== undefined ? Number(firstItem.sgst) : 9;
    const cgstRate = firstItem.cgst !== undefined ? Number(firstItem.cgst) : 9;
    const igstRate = firstItem.igst !== undefined ? Number(firstItem.igst) : 0;

    printItemsList.forEach((item: any) => {
      const amt = Number(item.amount || 0);
      subtotal += amt;
      sgstTotal += amt * (Number(item.sgst ?? 9) / 100);
      cgstTotal += amt * (Number(item.cgst ?? 9) / 100);
      igstTotal += amt * (Number(item.igst ?? 0) / 100);
    });

    const tdsPct = Number(selectedPrintOrder.tds || 0);
    const retentionPct = Number(selectedPrintOrder.retention || 0);
    const tdsDeduction = subtotal * (tdsPct / 100);
    const retentionDeduction = subtotal * (retentionPct / 100);
    const total = subtotal + sgstTotal + cgstTotal + igstTotal;

    return {
      subtotal,
      sgst: sgstTotal,
      cgst: cgstTotal,
      igst: igstTotal,
      tds: tdsDeduction,
      retention: retentionDeduction,
      tcs: 0,
      total,
      sgstPct: sgstRate,
      cgstPct: cgstRate,
      igstPct: igstRate,
      tdsPct: tdsPct,
      retentionPct: retentionPct
    };
  }, [selectedPrintOrder, printItemsList]);

  // Handle single-page print output via isolated iframe to prevent multi-page / background duplication
  const handlePrintDocument = () => {
    const printOrderNo = selectedPrintOrder?.wo_number || "93";
    const printOrderDate = formatDateNumericDMY(selectedPrintOrder?.valid_from || selectedPrintOrder?.orderDate || selectedPrintOrder?.wo_date);
    const printVendorRef = selectedPrintOrder?.ref_no || selectedPrintOrder?.work_order_no || selectedPrintOrder?.quotation_no || "800732";
    const printCostCentre = selectedPrintOrder?.project?.project_name || selectedPrintOrder?.cost_centre_name || "Special Products";

    const printVendorName = selectedPrintOrder?.party?.name || selectedPrintOrder?.contractor?.company_name || selectedPrintOrder?.contractor?.name || "Sri balaji casting pvt ltd";
    const printVendorAddress = selectedPrintOrder?.party?.address || selectedPrintOrder?.billing_address || "No.106, Jaganathapuram-II Group,\nAthipedu Village Ponneri taluk,\nTiruvallur\nTamil Nadu\nIndia - 600067";

    const printSupplyName = selectedPrintOrder?.party?.name || selectedPrintOrder?.contractor?.company_name || selectedPrintOrder?.company || "Sri balaji casting pvt ltd";
    const printSupplyAddress = selectedPrintOrder?.delivery_address || selectedPrintOrder?.party?.address || "No.106, Jaganathapuram-II Group,\nAthipedu Village Ponneri taluk,\nTiruvallur\nTamil Nadu\nIndia - 600067";

    const printVendorContactPerson = selectedPrintOrder?.party?.contactPerson || selectedPrintOrder?.billing_contact || "";
    const printSupplyContactPerson = selectedPrintOrder?.delivery_contact || selectedPrintOrder?.party?.contactPerson || "";

    const printVendorContactNo = selectedPrintOrder?.party?.mobile || "";
    const printSupplyContactNo = selectedPrintOrder?.delivery_contact_mobile || selectedPrintOrder?.party?.mobile || "";

    const printVendorEmail = selectedPrintOrder?.party?.email || "";
    const printSupplyEmail = selectedPrintOrder?.party?.email || "";

    const printVendorGSTIN = selectedPrintOrder?.party?.gst || selectedPrintOrder?.contractor?.gst || "33AABCS4985J1Z1";
    const printSupplyGSTIN = selectedPrintOrder?.party?.gst || selectedPrintOrder?.contractor?.gst || "33AABCS4985J1Z1";

    const printVendorPAN = selectedPrintOrder?.party?.pan || selectedPrintOrder?.contractor?.pan || "AABCS4985J";
    const printSupplyPAN = selectedPrintOrder?.party?.pan || selectedPrintOrder?.contractor?.pan || "AABCS4985J";

    const printPaymentTerms = selectedPrintOrder?.payment_terms || "";
    const printDeliveryTerms = selectedPrintOrder?.delivery_terms || "";

    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) {
      window.print();
      return;
    }

    const rowsHtml = printItemsList.map((line: any, idx: number) => {
      const itemDesc =
        line.description ||
        (line.work_type_name && line.work_type_name !== "Sales/Services of Finished Goods" ? line.work_type_name : "");
      return `
      <tr>
        <td style="text-align: center; vertical-align: top; padding: 3px 2px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${idx + 1}</td>
        <td style="vertical-align: top; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${itemDesc}</td>
        <td style="text-align: center; vertical-align: top; padding: 3px 2px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${line.hsn_code || "68109100"}</td>
        <td style="text-align: center; vertical-align: top; padding: 3px 2px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${line.uom || "Nos"}</td>
        <td style="text-align: right; vertical-align: top; padding: 3px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${line.qty}</td>
        <td style="text-align: right; vertical-align: top; padding: 3px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${Number(line.rate || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        <td style="text-align: right; vertical-align: top; padding: 3px 4px; border-bottom: 1px solid #000;">${Number(line.amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 0 })}</td>
      </tr>
    `;
    }).join("");

    doc.open();
    doc.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Sales Order - ${printOrderNo}</title>
          <style>
            @page {
              size: A4 portrait;
              margin: 8mm 10mm 8mm 10mm;
            }
            * {
              box-sizing: border-box;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            body {
              font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
              margin: 0;
              padding: 0;
              color: #000000;
              background: #ffffff;
              font-size: 10.5px;
              line-height: 1.3;
            }
            table {
              width: 100%;
              border-collapse: collapse;
            }
          </style>
        </head>
        <body>
          <div style="width: 100%; max-width: 720px; margin: 0 auto;">
            <!-- 1. Header -->
            <table style="width: 100%; border-collapse: collapse; margin-bottom: 8px;">
              <tbody>
                <tr>
                  <td style="width: 25%; vertical-align: top; padding: 0;">
                    <img src="${logoUrl}" alt="VME Precast" style="max-height: 52px; width: auto;" />
                  </td>
                  <td style="width: 45%; vertical-align: top; padding: 0 8px; line-height: 1.35;">
                    <div style="font-weight: bold; font-size: 12.5px;">VME Precast Products</div>
                    <div>No 114, Shop No 5</div>
                    <div>TS Krishna Nagar, Mugappair East,</div>
                    <div>Chennai - 600037</div>
                    <div>Tamil Nadu</div>
                  </td>
                  <td style="width: 30%; vertical-align: top; padding: 0; line-height: 1.4;">
                    <div>Contact Number :</div>
                    <div style="height: 14px;"></div>
                    <div>Pan No : AATFV6546M</div>
                    <div>GSTIN : 33AATFV6546M1ZB</div>
                  </td>
                </tr>
              </tbody>
            </table>

            <!-- 2. Main Continuous Bordered Box -->
            <div style="width: 100%; border: 1.5px solid #000; box-sizing: border-box;">
              <!-- Title Banner -->
              <div style="text-align: center; font-weight: bold; font-size: 13.5px; letter-spacing: 0.5px; padding: 5px; border-bottom: 1px solid #000; text-transform: uppercase;">
                SALES ORDER
              </div>

              <!-- Top Order Info (6 columns: 12% / 21% / 14% / 19% / 17% / 17%) -->
              <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 10.5px;">
                <colgroup>
                  <col style="width: 12%;" />
                  <col style="width: 21%;" />
                  <col style="width: 14%;" />
                  <col style="width: 19%;" />
                  <col style="width: 17%;" />
                  <col style="width: 17%;" />
                </colgroup>
                <tbody>
                  <tr>
                    <td style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Order No</td>
                    <td style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${printOrderNo}</td>
                    <td style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Order Date</td>
                    <td style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${printOrderDate}</td>
                    <td style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Vendor Ref No</td>
                    <td style="font-weight: bold; padding: 3px 5px; border-bottom: 1px solid #000;">${printVendorRef}</td>
                  </tr>
                  <tr>
                    <td style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Cost Centre</td>
                    <td colspan="4" style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${printCostCentre}</td>
                    <td style="padding: 3px 5px; border-bottom: 1px solid #000;">&nbsp;</td>
                  </tr>
                </tbody>
              </table>

              <!-- Vendor & Place of Supply / Work (50%/50% split with 14%/36%/14%/36% equal column alignment) -->
              <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 10.5px;">
                <colgroup>
                  <col style="width: 14%;" />
                  <col style="width: 36%;" />
                  <col style="width: 14%;" />
                  <col style="width: 36%;" />
                </colgroup>
                <tbody>
                  <tr>
                    <td colspan="2" style="width: 50%; text-align: center; font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Vendor</td>
                    <td colspan="2" style="width: 50%; text-align: center; font-weight: bold; padding: 3px 5px; border-bottom: 1px solid #000;">Place of Supply/Work</td>
                  </tr>
                  <tr style="vertical-align: top;">
                    <td colspan="2" style="width: 50%; padding: 4px 6px; border-right: 1px solid #000; border-bottom: 1px solid #000; line-height: 1.35; height: 85px;">
                      <div style="font-weight: bold;">${printVendorName}</div>
                      <div style="white-space: pre-line;">${printVendorAddress}</div>
                    </td>
                    <td colspan="2" style="width: 50%; padding: 4px 6px; border-bottom: 1px solid #000; line-height: 1.35; height: 85px;">
                      <div style="font-weight: bold;">${printSupplyName}</div>
                      <div style="white-space: pre-line;">${printSupplyAddress}</div>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Contact Person</td>
                    <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${printVendorContactPerson}</td>
                    <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Contact Person</td>
                    <td style="padding: 3px 5px; border-bottom: 1px solid #000;">${printSupplyContactPerson}</td>
                  </tr>
                  <tr>
                    <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Contact No</td>
                    <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${printVendorContactNo}</td>
                    <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Contact No</td>
                    <td style="padding: 3px 5px; border-bottom: 1px solid #000;">${printSupplyContactNo}</td>
                  </tr>
                  <tr>
                    <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Email ID</td>
                    <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${printVendorEmail}</td>
                    <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Email ID</td>
                    <td style="padding: 3px 5px; border-bottom: 1px solid #000;">${printSupplyEmail}</td>
                  </tr>
                  <tr>
                    <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">GSTIN</td>
                    <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${printVendorGSTIN}</td>
                    <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">GSTIN</td>
                    <td style="padding: 3px 5px; border-bottom: 1px solid #000;">${printSupplyGSTIN}</td>
                  </tr>
                  <tr>
                    <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Pan Number</td>
                    <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${printVendorPAN}</td>
                    <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Pan Number</td>
                    <td style="padding: 3px 5px; border-bottom: 1px solid #000;">${printSupplyPAN}</td>
                  </tr>
                  <tr>
                    <td style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Payment Terms</td>
                    <td style="padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">${printPaymentTerms}</td>
                    <td style="font-weight: bold; padding: 3px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Delivery Terms</td>
                    <td style="padding: 3px 5px; border-bottom: 1px solid #000;">${printDeliveryTerms}</td>
                  </tr>
                </tbody>
              </table>

              <!-- 3. Items Table -->
              <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 10.5px;">
                <colgroup>
                  <col style="width: 5.5%;" />
                  <col style="width: 44.5%;" />
                  <col style="width: 13%;" />
                  <col style="width: 7.5%;" />
                  <col style="width: 6.5%;" />
                  <col style="width: 11%;" />
                  <col style="width: 12%;" />
                </colgroup>
                <tbody>
                  <tr style="background-color: #b8dcf2 !important; font-weight: bold; text-align: center;">
                    <td style="padding: 4px 2px; border-right: 1px solid #000; border-bottom: 1px solid #000; background-color: #b8dcf2 !important;">SNo</td>
                    <td style="padding: 4px 5px; border-right: 1px solid #000; border-bottom: 1px solid #000; text-align: center; background-color: #b8dcf2 !important;">Description</td>
                    <td style="padding: 4px 2px; border-right: 1px solid #000; border-bottom: 1px solid #000; background-color: #b8dcf2 !important;">HSN Code</td>
                    <td style="padding: 4px 2px; border-right: 1px solid #000; border-bottom: 1px solid #000; background-color: #b8dcf2 !important;">UOM</td>
                    <td style="padding: 4px 2px; border-right: 1px solid #000; border-bottom: 1px solid #000; text-align: right; background-color: #b8dcf2 !important;">Qty</td>
                    <td style="padding: 4px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000; text-align: right; background-color: #b8dcf2 !important;">Rate</td>
                    <td style="padding: 4px 4px; border-bottom: 1px solid #000; text-align: right; background-color: #b8dcf2 !important;">Amount</td>
                  </tr>

                  ${rowsHtml}

                  <!-- Sub Total & Taxes -->
                  <tr>
                    <td colspan="5" style="border-right: 1px solid #000; border-bottom: 1px solid #000;"></td>
                    <td style="text-align: right; padding: 3px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000;">Sub Total</td>
                    <td style="text-align: right; padding: 3px 4px; border-bottom: 1px solid #000;">${printTotals.subtotal.toLocaleString("en-IN", { minimumFractionDigits: 0 })}</td>
                  </tr>
                  <tr>
                    <td colspan="5" style="border-right: 1px solid #000; border-bottom: 1px solid #000;"></td>
                    <td style="text-align: right; padding: 3px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000;">SGST ${printTotals.sgstPct || 9}%</td>
                    <td style="text-align: right; padding: 3px 4px; border-bottom: 1px solid #000;">${printTotals.sgst.toLocaleString("en-IN", { minimumFractionDigits: 0 })}</td>
                  </tr>
                  <tr>
                    <td colspan="5" style="border-right: 1px solid #000; border-bottom: 1px solid #000;"></td>
                    <td style="text-align: right; padding: 3px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000;">CGST ${printTotals.cgstPct || 9}%</td>
                    <td style="text-align: right; padding: 3px 4px; border-bottom: 1px solid #000;">${printTotals.cgst.toLocaleString("en-IN", { minimumFractionDigits: 0 })}</td>
                  </tr>
                  <tr>
                    <td colspan="5" style="border-right: 1px solid #000; border-bottom: 1px solid #000;"></td>
                    <td style="text-align: right; padding: 3px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000;">IGST ${printTotals.igstPct || 0}%</td>
                    <td style="text-align: right; padding: 3px 4px; border-bottom: 1px solid #000;">${printTotals.igst > 0 ? printTotals.igst.toLocaleString("en-IN", { minimumFractionDigits: 0 }) : "0.00"}</td>
                  </tr>
                  <tr style="font-weight: bold;">
                    <td colspan="5" style="border-right: 1px solid #000; border-bottom: 1px solid #000;"></td>
                    <td style="text-align: right; padding: 3px 4px; border-right: 1px solid #000; border-bottom: 1px solid #000; font-weight: bold;">Total</td>
                    <td style="text-align: right; padding: 3px 4px; border-bottom: 1px solid #000; font-weight: bold;">₹ ${printTotals.total.toLocaleString("en-IN", { minimumFractionDigits: 0 })}</td>
                  </tr>
                </tbody>
              </table>

              <!-- Total in words -->
              <table style="width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 10.5px;">
                <colgroup>
                  <col style="width: 18%;" />
                  <col style="width: 82%;" />
                </colgroup>
                <tbody>
                  <tr>
                    <td style="font-weight: bold; padding: 4px 5px; border-right: 1px solid #000;">Total (in words)</td>
                    <td style="font-weight: bold; padding: 4px 5px;">${numberToWordsIndian(printTotals.total)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <!-- 3. Bottom Box: Terms & Signatures -->
            <table style="width: 100%; border-collapse: collapse; border: 1.5px solid #000; margin-top: 14px; font-size: 10.5px;">
              <tbody>
                <tr style="vertical-align: top;">
                  <td style="width: 58%; padding: 6px 8px; border-right: 1px solid #000; height: 90px;">
                    <span style="font-weight: bold;">Note : Terms and conditions enclosed.</span>
                  </td>
                  <td style="width: 42%; padding: 6px 8px; height: 90px; position: relative;">
                    <div style="font-weight: bold; text-align: left;">For VME Precast Products</div>
                    <div style="font-weight: bold; text-align: center; padding-top: 48px;">Authorized Signatory</div>
                  </td>
                </tr>
              </tbody>
            </table>

            <!-- 4. Page footnote -->
            <div style="display: flex; justify-content: space-between; align-items: center; font-size: 10px; margin-top: 6px; padding: 0 4px;">
              <span style="margin: 0 auto; padding-left: 120px;">Page : 1 / 1</span>
              <span>Printed on: ${formatPrintedDateTime()}</span>
            </div>
          </div>
        </body>
      </html>
    `);
    doc.close();

    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 2000);
    }, 250);
  };

  // Save/Submit Sales Order
  const handleSave = async () => {
    const selectedMatch = partyId ? dbClients.find((c: any) => c.id === partyId) : null;
    const selectedName = (selectedMatch?.company_name || selectedMatch?.name || "").trim();
    const typedName = clientNameInput.trim();
    const effectiveClientName = isManualClientEdit ? typedName : (typedName || selectedName);

    if (!partyId && !effectiveClientName) {
      toast.error("Please select or enter a Client");
      return;
    }

    try {
      let generatedOrderNo = orderNo || computeNextOrderNo(orderList);
      const totalEstimated = elementsList.length > 0
        ? elementsList.reduce((acc, el) => acc + (Number(el.total || 0) || (Number(el.capacity_qty || 1) * Number(el.rate || el.product_rate || 0))), 0)
        : itemsList.reduce((acc, it) => acc + (Number(it.qty || 1) * Number(it.rate || 0)), 0);

      // Serialize Sales Order extra metadata into remarks to avoid schema error
      const serializedMeta = JSON.stringify({
        user_remarks: remarks || "",
        work_order_no: workOrderNo,
        quotation_no: quotationNo,
        company: company,
        client_name_override: effectiveClientName,
        advance_amount: advanceAmount,
        advance_recovery_pct: advanceRecoveryPct,
        retention_pct: retention,
        handover_retention_pct: handoverRetentionPct,
        other_deductions_pct: otherDeductionsPct,
        handover_date: handoverDate,
        retention_period_months: retentionPeriodMonths,
        delivery_date: deliveryDate,
        budget: {
          production: budgetProduction,
          transport: budgetTransport,
          erection: budgetErection
        },
        actual: {
          production: actualProduction,
          transport: actualTransport,
          erection: actualErection
        },
        items: itemsList,
        elements: elementsList
      });

      // Clients live in sales_enquiries (and are stored in order remarks), never in subcontractor_master
      const dbContractorId: string | null = null;

      // Auto-detect product division (PR-TANKS, PR-CW, PR-DRAIN, PR-TOILET) when no custom EPC project is selected
      let resolvedProjectId = projectId || null;
      let resolvedProjectCode = selectedProjectDetails?.project_code || null;
      if (!resolvedProjectId && detectedDivision.divisionCode) {
        const divProj = await resolveDivisionProject(detectedDivision.divisionCode);
        if (divProj?.id) {
          resolvedProjectId = divProj.id;
          resolvedProjectCode = divProj.project_code;
        }
      }

      const isValidProjUuid = resolvedProjectId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(resolvedProjectId);
      const orderPayload: any = {
        project_id: isValidProjUuid ? resolvedProjectId : null,
        contractor_id: dbContractorId,
        wo_number: generatedOrderNo,
        wo_type: "Sales Order",
        valid_from: orderDate,
        valid_to: deliveryDate || orderDate,
        status: orderStatus,
        remarks: serializedMeta,
        total_estimated_value: totalEstimated,
        ref_no: workOrderNo || quotationNo || "",
        invoice_to: company,
        delivery_to: company,
        tds,
        retention,
        billing_address: billingAddress,
        delivery_address: deliveryAddress,
        billing_contact: billingContact,
        delivery_contact: deliveryContact,
      };

      let savedOrderId: string;

      // Persist strictly to Supabase PostgreSQL (throw explicit errors instead of falling back to local cache)
      if (editingId) {
        const { data: updatedOrder, error: updateError } = await (supabase as any)
          .from("work_orders")
          .update(orderPayload)
          .eq("id", editingId)
          .select("id")
          .single();
        if (updateError) {
          throw new Error(`Database error updating Sales Order: ${updateError.message}`);
        }
        savedOrderId = updatedOrder?.id || editingId;
        const { error: delLinesError } = await (supabase as any)
          .from("work_order_lines")
          .delete()
          .eq("wo_id", savedOrderId);
        if (delLinesError) {
          throw new Error(`Database error clearing old order lines: ${delLinesError.message}`);
        }
      } else {
        let { data: savedOrder, error: insertError } = await (supabase as any)
          .from("work_orders")
          .insert(orderPayload)
          .select("id")
          .single();
        // Number taken meanwhile (another user saved first): take the next free one of this year and retry.
        for (let attempt = 0; attempt < 3 && insertError && (insertError.code === "23505" || String(insertError.message || "").includes("wo_number")) && isAutoSalesOrderNo(generatedOrderNo); attempt++) {
          const prefix = salesOrderPrefix(orderDate);
          const { data: taken } = await (supabase as any)
            .from("work_orders")
            .select("wo_number")
            .like("wo_number", `${prefix}%`);
          generatedOrderNo = nextSalesOrderNo((taken || []).map((t: any) => t.wo_number), orderDate);
          orderPayload.wo_number = generatedOrderNo;
          ({ data: savedOrder, error: insertError } = await (supabase as any)
            .from("work_orders")
            .insert(orderPayload)
            .select("id")
            .single());
          if (!insertError) {
            setOrderNo(generatedOrderNo);
            toast.info(`Order number was taken; saved as ${generatedOrderNo}`);
          }
        }
        if (insertError || !savedOrder?.id) {
          throw new Error(`Database error saving Sales Order: ${insertError?.message || "Insert returned no ID"}`);
        }
        savedOrderId = savedOrder.id;
      }

      const linesToInsert = elementsList.length > 0
        ? elementsList.map(el => {
          const qty = Number(el.capacity_qty || 1);
          const total = Number(el.total || 0) > 0 ? Number(el.total) : (qty * Number(el.rate || el.product_rate || 0));
          const unitRate = qty > 0 ? total / qty : Number(el.rate || el.product_rate || 0);
          return {
            wo_id: savedOrderId,
            work_type_name: el.product_name || "Precast Product",
            rate: unitRate,
            estimated_qty: qty,
            estimated_value: total,
            uom: el.uom || "Nos",
            sgst: Number(el.sgst || 0),
            cgst: Number(el.cgst || 0),
            igst: Number(el.igst || 0),
            description: el.dimensions ? `Dimensions: ${el.dimensions}` : (el.product_type ? `Type: ${el.product_type}` : "")
          };
        })
        : itemsList.map(it => ({
          wo_id: savedOrderId,
          work_type_name: it.item,
          rate: Number(it.rate || 0),
          estimated_qty: Number(it.qty || 1),
          estimated_value: Number(it.qty || 1) * Number(it.rate || 0),
          uom: it.uom || "Nos",
          sgst: Number(it.sgst || 0),
          cgst: Number(it.cgst || 0),
          igst: Number(it.igst || 0),
          description: it.desc || ""
        }));

      if (linesToInsert.length > 0) {
        const { error: linesErr } = await (supabase as any)
          .from("work_order_lines")
          .insert(linesToInsert);
        if (linesErr) {
          throw new Error(`Database error saving order lines: ${linesErr.message}`);
        }
      }

      // Tank Division: keep this order's Tank and Cover Slab units in line with the order.
      // New / changed quantities create Planned units; reduced or cancelled orders release them.
      const isTankOrder = detectedDivision.divisionCode === "PR-TANKS" || resolvedProjectCode === "PR-TANKS";
      if (isTankOrder || editingId) {
        const previousOrderNo = editingId
          ? String((orderList as any[]).find((o: any) => o.id === editingId)?.wo_number || "").trim()
          : "";
        try {
          if (previousOrderNo && previousOrderNo !== generatedOrderNo) {
            await ensureOrderUnits(previousOrderNo, null, []);
          }
          const demand = isTankOrder && orderStatus !== "Cancelled"
            ? tankDemandFromSalesOrder({ items: itemsList, elements: elementsList })
            : [];
          const res = await ensureOrderUnits(generatedOrderNo, effectiveClientName || null, demand);
          const changes = [
            res.created ? `${res.created} unit(s) created` : "",
            res.removed ? `${res.removed} not-yet-cast unit(s) removed` : "",
            res.released_to_stock ? `${res.released_to_stock} unit(s) moved to stock` : "",
          ].filter(Boolean);
          if (changes.length) toast.info(`Tank Division: ${changes.join(", ")}`);
          if (isTankOrder && demand.length === 0 && orderStatus !== "Cancelled") {
            toast.warning("Tank Division: no tank sizes found on this order, so no units were created.");
          }
        } catch (tankErr: any) {
          if (isTankOrder) {
            toast.warning(`Order saved, but Tank Division units were not updated: ${tankErr?.message || tankErr}`);
          }
        }
        queryClient.invalidateQueries({ queryKey: ["tank-units"] });
        queryClient.invalidateQueries({ queryKey: ["tank-stock-summary"] });
        queryClient.invalidateQueries({ queryKey: ["tank-sales-orders"] });
      }

      toast.success(
        resolvedProjectCode && !projectId
          ? `Sales Order saved and auto-linked to ${resolvedProjectCode}!`
          : editingId
          ? "Sales Order Updated Successfully!"
          : "Sales Order Saved Successfully!"
      );
      await refetchOrders();
      queryClient.invalidateQueries({ queryKey: ["sales_orders_all"] });
      queryClient.invalidateQueries({ queryKey: ["work_orders_all"] });
      queryClient.invalidateQueries({ queryKey: ["project_elements_list"] });
      queryClient.invalidateQueries({ queryKey: ["project_elements_work_orders"] });
      queryClient.invalidateQueries({ queryKey: ["tanks_division_overview"] });
      queryClient.invalidateQueries({ queryKey: ["project_master_planning"] });
      setView("list");
      resetForm();
      navigate({ to: "/sales/orders", search: {} as any });
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Failed to save sales order");
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    if (!window.confirm("Are you sure you want to permanently delete this sales order from the database?")) return;
    try {
      // Tank Division: release this order's units (not-yet-cast ones are removed, cast ones go to stock).
      // Dispatched / delivered units stay on the order number.
      const deletedOrderNo = String((orderList as any[]).find((o: any) => o.id === orderId)?.wo_number || "").trim();
      if (deletedOrderNo) {
        await ensureOrderUnits(deletedOrderNo, null, []).catch(() => {});
        queryClient.invalidateQueries({ queryKey: ["tank-units"] });
        queryClient.invalidateQueries({ queryKey: ["tank-stock-summary"] });
        queryClient.invalidateQueries({ queryKey: ["tank-sales-orders"] });
      }
      const { error: linesDelErr } = await (supabase as any)
        .from("work_order_lines")
        .delete()
        .eq("wo_id", orderId);
      if (linesDelErr) {
        throw new Error(`Failed to delete sales order lines: ${linesDelErr.message}`);
      }

      const { error: woDelErr } = await (supabase as any)
        .from("work_orders")
        .delete()
        .eq("id", orderId);
      if (woDelErr) {
        throw new Error(`Failed to delete sales order: ${woDelErr.message}`);
      }

      toast.success("Sales order deleted from database");
      await refetchOrders();
      queryClient.invalidateQueries({ queryKey: ["sales_orders_all"] });
      queryClient.invalidateQueries({ queryKey: ["work_orders_all"] });
      queryClient.invalidateQueries({ queryKey: ["project_elements_work_orders"] });
      queryClient.invalidateQueries({ queryKey: ["tanks_division_overview"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to delete sales order");
    }
  };

  const handleEditOrder = (order: any) => {
    setEditingId(order.id);
    setOrderNo(order.wo_number);
    setOrderDate(order.valid_from);
    setWorkOrderNo(order.ref_no || "");
    setProjectId(order.project_id || "");
    setCompany(order.invoice_to || "VME Precast Products");
    setPartyId(order.contractor_id || order.supplier_id || "");
    setClientNameInput(order.contractor?.company_name || order.contractor?.name || "");
    setIsManualClientEdit(false);
    setTds(Number(order.tds) || 0);
    setRetention(Number(order.retention) || 0);
    setOrderStatus(order.status || "Active");
    setBillingAddress(order.billing_address || "Purchase");
    setDeliveryAddress(order.delivery_address || "Purchase");
    setBillingContact(order.billing_contact || "");
    setDeliveryContact(order.delivery_contact || "");
    setRemarks(order.remarks || "");

    let meta: any = null;
    if (order.remarks) {
      try {
        if (typeof order.remarks === "string" && order.remarks.startsWith("{")) {
          meta = JSON.parse(order.remarks);
        }
      } catch { }
    }
    if (!meta && order.requirement_details) {
      try {
        meta = typeof order.requirement_details === "string" ? JSON.parse(order.requirement_details) : order.requirement_details;
      } catch { }
    }

    if (meta) {
      if (meta.user_remarks !== undefined) setRemarks(meta.user_remarks);
      if (meta.work_order_no) setWorkOrderNo(meta.work_order_no);
      if (meta.quotation_no) setQuotationNo(meta.quotation_no);
      if (meta.client_name_override) setClientNameInput(meta.client_name_override);
      if (meta.company) setCompany(meta.company);
      if (meta.advance_amount !== undefined) setAdvanceAmount(Number(meta.advance_amount));
      if (meta.advance_recovery_pct !== undefined) setAdvanceRecoveryPct(Number(meta.advance_recovery_pct));
      if (meta.handover_retention_pct !== undefined) setHandoverRetentionPct(Number(meta.handover_retention_pct));
      if (meta.other_deductions_pct !== undefined) setOtherDeductionsPct(Number(meta.other_deductions_pct));
      if (meta.handover_date) setHandoverDate(meta.handover_date);
      if (meta.retention_period_months !== undefined) setRetentionPeriodMonths(Number(meta.retention_period_months));
      if (meta.delivery_date) setDeliveryDate(meta.delivery_date);
      if (meta.budget) {
        setBudgetProduction(Number(meta.budget.production) || 0);
        setBudgetTransport(Number(meta.budget.transport) || 0);
        setBudgetErection(Number(meta.budget.erection) || 0);
      }
      if (meta.actual) {
        setActualProduction(meta.actual.production ?? "");
        setActualTransport(meta.actual.transport ?? "");
        setActualErection(meta.actual.erection ?? "");
      }
      if (Array.isArray(meta.elements) && meta.elements.length > 0) {
        setElementsList(meta.elements);
      }
      if (Array.isArray(meta.items) && meta.items.length > 0) {
        setItemsList(meta.items);
      }
    }

    if ((!meta || !Array.isArray(meta.items) || meta.items.length === 0) && order.lines && order.lines.length > 0) {
      setItemsList(order.lines.map((l: any, idx: number) => ({
        id: l.id || `line-${idx}`,
        order_type: l.order_type || "Inclusive",
        item: l.work_type_name,
        uom: l.uom || "Nos",
        qty: Number(l.estimated_qty || l.qty) || 0,
        rate: Number(l.rate) || 0,
        total: (Number(l.estimated_qty || l.qty) || 0) * (Number(l.rate) || 0),
        sgst: Number(l.sgst) || 0,
        cgst: Number(l.cgst) || 0,
        igst: Number(l.igst) || 0,
        production: Number(l.production) || ((Number(l.estimated_qty || l.qty) || 0) * (Number(l.rate) || 0)),
        supply: Number(l.supply) || 0,
        erection: Number(l.erection) || 0,
        desc: l.description || "",
        hsnCode: l.hsn_code || "68109100",
      })));
    } else if (!meta || !Array.isArray(meta.items) || meta.items.length === 0) {
      setItemsList([]);
    }

    if ((!meta || !Array.isArray(meta.elements) || meta.elements.length === 0) && order.lines && order.lines.length > 0) {
      // If elements list was empty in meta, reconstruct from lines
      setElementsList(order.lines.map((l: any, idx: number) => ({
        id: l.id || `el-${idx}`,
        product_type: "Precast",
        product_id: `prod-${idx + 1}`,
        product_name: l.work_type_name || "Precast Product",
        product_rate: Number(l.rate) || 0,
        capacity_qty: Number(l.estimated_qty || l.qty) || 1,
        dimensions: l.description || "",
        uom: l.uom || "Nos",
        rate: Number(l.rate) || 0,
        total: Number(l.estimated_value) || ((Number(l.estimated_qty || 1)) * (Number(l.rate) || 0)),
        sgst: Number(l.sgst) || 9,
        cgst: Number(l.cgst) || 9,
        igst: Number(l.igst) || 0,
        delivery_date: order.valid_to || order.valid_from || "",
        payment_exp_date: order.valid_from || "",
      })));
    }

    setView("form");
  };

  const handleOpenPrintList = (order: any) => {
    const rawParty = order.contractor || order.supplier;
    let extractedElements: any[] = [];
    let extractedMeta: any = null;

    if (order.remarks) {
      try {
        if (typeof order.remarks === "string" && order.remarks.startsWith("{")) {
          extractedMeta = JSON.parse(order.remarks);
        }
      } catch { }
    }
    if (!extractedMeta && order.requirement_details) {
      try {
        extractedMeta = typeof order.requirement_details === "string" ? JSON.parse(order.requirement_details) : order.requirement_details;
      } catch { }
    }

    if (extractedMeta && Array.isArray(extractedMeta.elements) && extractedMeta.elements.length > 0) {
      extractedElements = extractedMeta.elements;
    } else if (order.lines && order.lines.length > 0) {
      extractedElements = order.lines.map((l: any, idx: number) => ({
        id: l.id || `line-${idx}`,
        product_type: "Precast",
        product_id: `prod-${idx + 1}`,
        product_name: l.work_type_name || "Precast Product",
        product_rate: Number(l.rate) || 0,
        capacity_qty: Number(l.estimated_qty || l.qty) || 1,
        dimensions: l.description || "",
        uom: l.uom || "Nos",
        rate: Number(l.rate) || 0,
        total: Number(l.estimated_value) || ((Number(l.estimated_qty || 1)) * (Number(l.rate) || 0)),
        sgst: Number(l.sgst) || 9,
        cgst: Number(l.cgst) || 9,
        igst: Number(l.igst) || 0,
        hsn_code: l.hsn_code || "68109100"
      }));
    }

    setSelectedPrintOrder({
      ...order,
      elements: extractedElements,
      party: rawParty ? {
        name: rawParty.company_name || rawParty.name || rawParty.contractor_name || "Unnamed Client",
        address: rawParty.address || "No.106, Jaganathapuram-II Group,\nAthipedu Village Ponneri taluk,\nTiruvallur\nTamil Nadu\nIndia - 600067",
        contactPerson: rawParty.contact_person || rawParty.contactPerson || "",
        mobile: rawParty.mobile || rawParty.phone || "",
        email: rawParty.email || "",
        gst: rawParty.gst || rawParty.gst_details || "33AABCS4985J1Z1",
        pan: rawParty.pan || "AABCS4985J"
      } : (() => {
        // Sales Orders: client saved by name (from the quotation / client list), details on the order
        const name = getOrderClientName(order);
        if (!name) return null;
        const client = dbClients.find(
          (c: any) => (c.company_name || c.name || "").trim().toLowerCase() === name.toLowerCase(),
        );
        return {
          name,
          address: order.billing_address || client?.address || "",
          contactPerson: order.billing_contact || client?.contact_person || "",
          mobile: client?.mobile || client?.phone || "",
          email: client?.email || "",
          gst: client?.gst || client?.gstin || "",
          pan: client?.pan || client?.pan_no || "",
        };
      })()
    });
    setPreviewModalOpen(true);
  };

  const resetForm = () => {
    setEditingId(null);
    setOrderNo(computeNextOrderNo(orderList));
    setWorkOrderNo("");
    setQuotationNo("");
    setCompany("VME Precast Products");
    setProjectId("");
    setPartyId("");
    setClientNameInput("");
    setIsManualClientEdit(false);
    setTds(0);
    setRetention(0);
    setAdvanceAmount(0);
    setAdvanceRecoveryPct(0);
    setHandoverRetentionPct(0);
    setOtherDeductionsPct(0);
    setBudgetProduction(0);
    setBudgetTransport(0);
    setBudgetErection(0);
    setActualProduction("");
    setActualTransport("");
    setActualErection("");
    setItemsList([]);
    setElementsList([]);
    setRemarks("");
  };

  const deleteItem = (id: any) => {
    setItemsList(itemsList.filter(it => it.id !== id));
  };

  // Rebuilds or updates Tank 2-Piece (< 15 KL) or 6-Piece (>= 15 KL) breakup without imposing default cost shares
  const syncTankAssemblyFields = (
    capacityLitres: number,
    totalRate: number,
    existingPieces?: TankAssemblyPieceSpec[],
    fallbackPayload?: any[],
    productName?: string
  ) => {
    const expectedCount = capacityLitres >= 15000 ? 6 : 2;
    let pieces: TankAssemblyPieceSpec[] = [];

    if (fallbackPayload && Array.isArray(fallbackPayload) && fallbackPayload.length === expectedCount) {
      pieces = fallbackPayload.map((p: any, idx: number) => ({
        pieceCode: String(p.pieceCode || p.piece || `P${idx + 1}`).toUpperCase(),
        name: p.name || `${productName || "Tank"} Piece ${idx + 1}`,
        type: p.type || "Tank Piece",
        dimensions: p.dimensions || "",
        sharePercent: 0,
        rate: 0,
      }));
    } else if (existingPieces && existingPieces.length === expectedCount) {
      const totalEnteredPct = existingPieces.reduce((s, p) => s + (Number(p.sharePercent) || 0), 0);
      const isFullHundredPct = Math.abs(totalEnteredPct - 100) < 0.05 && totalRate > 0;
      let allocated = 0;
      const lastPctIdx = existingPieces.reduce(
        (last, p, idx) => ((Number(p.sharePercent) || 0) > 0 ? idx : last),
        -1
      );
      pieces = existingPieces.map((pc, idx) => {
        const pct = Number(pc.sharePercent) || 0;
        const rate =
          pct > 0 && totalRate > 0
            ? isFullHundredPct && idx === lastPctIdx
              ? Math.max(0, totalRate - allocated)
              : Math.round(totalRate * (pct / 100))
            : Number(pc.rate) || 0;
        if (pct > 0 && totalRate > 0) allocated += rate;
        return { ...pc, rate };
      });
    } else {
      pieces = buildTankAssemblyPieces(capacityLitres, totalRate);
    }

    const first = pieces[0];
    const last = pieces[pieces.length - 1];
    return {
      assemblyPieces: pieces,
      bodyPieceName: first?.name || "",
      bodyDimensions: first?.dimensions || "",
      bodyRatePercent: first?.sharePercent ?? 0,
      bodyRate: first?.rate ?? 0,
      coverPieceName: last?.name || "",
      coverDimensions: last?.dimensions || "",
      coverRatePercent: last?.sharePercent ?? 0,
      coverRate: last?.rate ?? 0,
    };
  };

  // Sales Order Specific Item Handlers
  const handleOpenAddItemModal = () => {
    setEditingItemIdx(null);
    setItemModalForm({
      id: "so-item-" + Date.now(),
      order_type: "Inclusive",
      item: "",
      uom: "Nos",
      qty: 1,
      rate: 0,
      unit_price: 0,
      capacity: 6000,
      sgst: 9,
      cgst: 9,
      igst: 0,
      production: 0,
      supply: 0,
      erection: 0,
      desc: "",
      hsnCode: "68109100",
      itemScopeMode: "STANDARD",
      standardCategory: "Water Tank",
      selected_product_id: "",
      isTankAssembly: true,
      splitTwoPiece: true,
      assemblyPieces: buildTankAssemblyPieces(6000, 0),
      bodyPieceName: "",
      bodyDimensions: "",
      bodyRatePercent: 0,
      bodyRate: 0,
      coverPieceName: "",
      coverDimensions: "",
      coverRatePercent: 0,
      coverRate: 0,
    });
    setItemModalOpen(true);
  };

  const handleOpenEditItemModal = (idx: number) => {
    setEditingItemIdx(idx);
    const it = itemsList[idx];
    const matchedLib = it.selected_product_id
      ? libraryProducts.find((p) => p.id === it.selected_product_id)
      : libraryProducts.find((p) => p.name.toLowerCase() === (it.item || "").toLowerCase());
    const inferredCategory =
      it.standardCategory ||
      (matchedLib ? mapLibraryCategoryToSalesCategory(matchedLib.category) : "") ||
      ((it.item || "").toLowerCase().includes("tank") ? "Water Tank" : "");
    const { capacity } = parseCapacityAndRateFromProduct(it.item, it.unit_price, it.capacity);
    const isTank =
      it.isTankAssembly ??
      (inferredCategory === "Water Tank" || (it.item || "").toLowerCase().includes("tank"));
    const scopeMode: "STANDARD" | "CUSTOM" =
      it.itemScopeMode || (matchedLib || inferredCategory ? "STANDARD" : "CUSTOM");
    const effectiveCap = isTank ? (it.capacity || capacity || 6000) : 1;
    const effectiveRate = Number(it.rate || 0);
    const syncedPieces = isTank
      ? syncTankAssemblyFields(
          effectiveCap,
          effectiveRate,
          it.assemblyPieces,
          matchedLib?.element_payload,
          it.item
        )
      : {
          assemblyPieces: [],
          bodyPieceName: "",
          bodyDimensions: "",
          bodyRatePercent: 0,
          bodyRate: 0,
          coverPieceName: "",
          coverDimensions: "",
          coverRatePercent: 0,
          coverRate: 0,
        };

    setItemModalForm({
      ...it,
      itemScopeMode: scopeMode,
      standardCategory: inferredCategory || "Water Tank",
      capacity: effectiveCap,
      unit_price: isTank
        ? (it.unit_price !== undefined ? it.unit_price : (effectiveRate && effectiveCap > 1 ? Number((effectiveRate / effectiveCap).toFixed(2)) : effectiveRate || 0))
        : 0,
      isTankAssembly: scopeMode === "STANDARD" && isTank,
      splitTwoPiece: it.splitTwoPiece ?? false,
      ...syncedPieces,
    });
    setItemModalOpen(true);
  };

  const handleSaveItemModal = () => {
    if (!itemModalForm.item.trim()) {
      toast.error("Please enter or select a Product / Item Name");
      return;
    }
    const q = Number(itemModalForm.qty || 1);
    const totalUnitRate = Number(itemModalForm.rate || 0);
    const calcTotal = q * totalUnitRate;

    // Check if Tank Multi-Piece split is active (2-Piece <= 15 KL, 6-Piece > 15 KL)
    if (itemModalForm.isTankAssembly && itemModalForm.splitTwoPiece) {
      const cap = Number(itemModalForm.capacity) || 6000;
      const defaultPieces = buildTankAssemblyPieces(cap, totalUnitRate);
      const activePieces =
        itemModalForm.assemblyPieces && itemModalForm.assemblyPieces.length > 0
          ? itemModalForm.assemblyPieces
          : defaultPieces;

      const computedRates = activePieces.map((pc) => {
        const directRate = Number(pc.rate) || 0;
        const pct = Number(pc.sharePercent) || 0;
        return directRate > 0
          ? directRate
          : pct > 0 && totalUnitRate > 0
          ? Math.round(totalUnitRate * (pct / 100))
          : 0;
      });
      const sumPieceRates = computedRates.reduce((s, r) => s + r, 0);

      if (totalUnitRate > 0 && sumPieceRates === 0) {
        toast.error("Please enter customer Cost Share (%) or Unit Rate (₹) for the tank pieces");
        return;
      }

      const totalProd = Number(itemModalForm.production || calcTotal);
      const totalSupply = Number(itemModalForm.supply || 0);
      const totalErection = Number(itemModalForm.erection || 0);
      const baseTs = Date.now();
      const splitItems: SalesOrderItem[] = [];
      const splitElements: SalesOrderElement[] = [];

      let prodAlloc = 0;
      let supAlloc = 0;
      let erecAlloc = 0;

      activePieces.forEach((pc, pIdx) => {
        const isLast = pIdx === activePieces.length - 1;
        const pieceRate = computedRates[pIdx] || 0;
        const pieceTotal = q * pieceRate;
        const ratio =
          sumPieceRates > 0
            ? pieceRate / sumPieceRates
            : 1 / activePieces.length;

        const pieceProd = isLast ? Math.max(0, totalProd - prodAlloc) : Math.round(totalProd * ratio);
        const pieceSup = isLast ? Math.max(0, totalSupply - supAlloc) : Math.round(totalSupply * ratio);
        const pieceErec = isLast ? Math.max(0, totalErection - erecAlloc) : Math.round(totalErection * ratio);
        prodAlloc += pieceProd;
        supAlloc += pieceSup;
        erecAlloc += pieceErec;

        const isCover = pc.pieceCode === "COVER" || pc.pieceCode === "SS-02";
        const pieceName = pc.name?.trim() || `${itemModalForm.item} - ${pc.pieceCode}`;
        const pieceCostShare =
          Number(pc.sharePercent) > 0
            ? Number(Number(pc.sharePercent).toFixed(2))
            : sumPieceRates > 0 && pieceRate > 0
            ? Number(((pieceRate / (totalUnitRate > 0 ? totalUnitRate : sumPieceRates)) * 100).toFixed(2))
            : undefined;

        splitItems.push({
          ...itemModalForm,
          id: `so-item-${baseTs}-${pIdx}-${pc.pieceCode.toLowerCase()}`,
          item: pieceName,
          uom: "Nos",
          qty: q,
          rate: pieceRate,
          unit_price: cap > 0 ? Number((pieceRate / cap).toFixed(2)) : undefined,
          costSharePercent: pieceCostShare,
          pieceCode: pc.pieceCode,
          total: pieceTotal,
          production: pieceProd,
          supply: pieceSup,
          erection: pieceErec,
          desc: pc.dimensions
            ? `${pc.type} - Dim: ${pc.dimensions}. Concrete M40.`
            : `${itemModalForm.item} (${pc.type})`,
          isTankAssembly: false,
          splitTwoPiece: false,
          assemblyPieces: undefined,
        });

        splitElements.push({
          id: `elem-${baseTs}-${pIdx}-${pc.pieceCode.toLowerCase()}`,
          product_type: isCover ? "Cover Slabs" : "Tanks",
          product_id: itemModalForm.selected_product_id
            ? `${itemModalForm.selected_product_id}-${pc.pieceCode}`
            : `TK-${pc.pieceCode}`,
          product_name: pieceName,
          product_rate: pieceRate,
          capacity_qty: q,
          dimensions: pc.dimensions || pc.type,
          uom: "Nos",
          rate: pieceRate,
          total: pieceTotal,
          costSharePercent: pieceCostShare,
          sgst: itemModalForm.sgst,
          cgst: itemModalForm.cgst,
          igst: itemModalForm.igst,
          delivery_date: deliveryDate || new Date().toISOString().split("T")[0],
          payment_exp_date: new Date().toISOString().split("T")[0],
          isTankAssembly: false,
          splitTwoPiece: false,
          assemblyPieces: undefined,
        });
      });

      if (editingItemIdx !== null) {
        const copy = [...itemsList];
        copy.splice(editingItemIdx, 1, ...splitItems);
        setItemsList(copy);
        toast.success(`Updated tank as ${splitItems.length} separate pieces`);
      } else {
        setItemsList(prev => [...prev, ...splitItems]);
        toast.success(`Added ${splitItems.length} separate pieces for Tank to Sales Order`);
      }

      setElementsList(prev => [...prev, ...splitElements]);

      if (budgetProduction === 0) {
        setBudgetProduction(calcTotal);
      }

      setItemModalOpen(false);
      return;
    }

    // Standard Single Line Item
    const updated = {
      ...itemModalForm,
      total: calcTotal,
      production: itemModalForm.production || calcTotal,
    };

    if (editingItemIdx !== null) {
      const copy = [...itemsList];
      copy[editingItemIdx] = updated;
      setItemsList(copy);
      toast.success("Item updated");
    } else {
      setItemsList([...itemsList, updated]);
      toast.success("Item added to Sales Order");
    }

    if (budgetProduction === 0) {
      setBudgetProduction(calcTotal);
    }

    setItemModalOpen(false);
  };

  // Product Breakdown Handlers
  const handleOpenAddElementModal = () => {
    setEditingElementIdx(null);
    setElementModalForm({
      id: "elem-" + Date.now(),
      product_type: "Tanks",
      product_id: "",
      product_name: "",
      product_rate: 0,
      capacity_qty: 1,
      dimensions: "",
      uom: "Nos",
      rate: 0,
      total: 0,
      sgst: 9,
      cgst: 9,
      igst: 0,
      delivery_date: deliveryDate || new Date().toISOString().split("T")[0],
      payment_exp_date: new Date().toISOString().split("T")[0],
      isTankAssembly: false,
      splitTwoPiece: true,
      bodyPieceName: "",
      bodyDimensions: "",
      bodyRate: 0,
      coverPieceName: "",
      coverDimensions: "",
      coverRate: 0,
    });
    setElementModalOpen(true);
  };

  const handleOpenEditElementModal = (idx: number) => {
    setEditingElementIdx(idx);
    setElementModalForm({ ...elementsList[idx] });
    setElementModalOpen(true);
  };

  const handleSaveElementModal = () => {
    if (!elementModalForm.product_name.trim()) {
      toast.error("Please enter Product Name");
      return;
    }
    const q = Number(elementModalForm.capacity_qty || 1);
    const computedTotal = q * Number(elementModalForm.rate || 0);
    const resolvedTotal = (elementModalForm.total !== undefined && elementModalForm.total !== null && !isNaN(Number(elementModalForm.total)) && Number(elementModalForm.total) !== 0)
      ? Number(elementModalForm.total)
      : computedTotal;

    // Check if Tank Multi-Piece split is active for Element Breakdown
    if (elementModalForm.isTankAssembly && elementModalForm.splitTwoPiece) {
      const cap = Number(elementModalForm.capacity_qty) || 6000;
      const totalR = Number(elementModalForm.rate) || 0;
      const pieces =
        elementModalForm.assemblyPieces && elementModalForm.assemblyPieces.length > 0
          ? elementModalForm.assemblyPieces
          : buildTankAssemblyPieces(cap, totalR);

      const pieceRates = pieces.map((pc) => {
        const directRate = Number(pc.rate) || 0;
        const pct = Number(pc.sharePercent) || 0;
        return directRate > 0 ? directRate : pct > 0 && totalR > 0 ? Math.round(totalR * (pct / 100)) : 0;
      });
      if (totalR > 0 && pieceRates.every((r) => r === 0)) {
        toast.error("Please enter customer Cost Share (%) or Unit Rate (₹) for the tank pieces");
        return;
      }

      const sumElemRates = pieceRates.reduce((s, r) => s + r, 0);
      const baseTs = Date.now();
      const splitElems: SalesOrderElement[] = pieces.map((pc, pIdx) => {
        const isCover = pc.pieceCode === "COVER" || pc.pieceCode === "SS-02";
        const pieceRate = pieceRates[pIdx] || 0;
        const pieceCostShare =
          Number(pc.sharePercent) > 0
            ? Number(Number(pc.sharePercent).toFixed(2))
            : sumElemRates > 0 && pieceRate > 0
            ? Number(((pieceRate / (totalR > 0 ? totalR : sumElemRates)) * 100).toFixed(2))
            : undefined;
        return {
          ...elementModalForm,
          id: `elem-${baseTs}-${pIdx}-${pc.pieceCode.toLowerCase()}`,
          product_type: isCover ? "Cover Slabs" : "Tanks",
          product_id: elementModalForm.product_id
            ? `${elementModalForm.product_id}-${pc.pieceCode}`
            : `TK-${pc.pieceCode}`,
          product_name: pc.name || `${elementModalForm.product_name} - ${pc.pieceCode}`,
          dimensions: pc.dimensions || elementModalForm.dimensions || pc.type,
          uom: "Nos",
          capacity_qty: 1,
          rate: pieceRate,
          total: pieceRate,
          costSharePercent: pieceCostShare,
          isTankAssembly: false,
          splitTwoPiece: false,
          assemblyPieces: undefined,
        };
      });

      if (editingElementIdx !== null) {
        const copy = [...elementsList];
        copy.splice(editingElementIdx, 1, ...splitElems);
        setElementsList(copy);
        toast.success(`Updated product as ${splitElems.length} separate elements`);
      } else {
        setElementsList(prev => [...prev, ...splitElems]);
        toast.success(`Added ${splitElems.length} separate tank elements`);
      }
      setElementModalOpen(false);
      return;
    }

    const resolved = {
      ...elementModalForm,
      total: resolvedTotal,
    };

    if (editingElementIdx !== null) {
      const copy = [...elementsList];
      copy[editingElementIdx] = resolved;
      setElementsList(copy);
      toast.success("Product updated");
    } else {
      setElementsList([...elementsList, resolved]);
      toast.success("Product added");
    }
    setElementModalOpen(false);
  };

  const handleDeleteElement = (idx: number) => {
    setElementsList(elementsList.filter((_, i) => i !== idx));
    toast.success("Product removed");
  };

  const handleAutoGenerateElementsFromItems = () => {
    if (itemsList.length === 0) {
      toast.error("Please add items to Order Information first");
      return;
    }

    const generated: SalesOrderElement[] = [];
    itemsList.forEach((it, idx) => {
      const q = Number(it.qty) || 1;
      for (let i = 0; i < q; i++) {
        const lowerName = (it.item || "").toLowerCase();
        const isCover = lowerName.includes("cover") || lowerName.includes("ss-02");
        const isTank = lowerName.includes("tank") || lowerName.includes("pw-0") || it.standardCategory === "Water Tank";
        const prodIdPrefix = isTank ? "TNK" : isCover ? "CSL" : "ELE";
        generated.push({
          id: `gen-${idx}-${i}-${Date.now()}`,
          product_type: isCover ? "Cover Slabs" : isTank ? "Tanks" : it.standardCategory || "Precast Element",
          product_id: it.pieceCode ? `TK-${it.pieceCode}` : `${prodIdPrefix}-${Math.floor(100 + Math.random() * 900)}`,
          product_name: it.item,
          product_rate: it.rate || 0,
          capacity_qty: 1,
          dimensions: it.desc || "Standard",
          uom: it.uom || "Nos",
          rate: it.rate || 0,
          total: Number(it.rate || 0),
          costSharePercent: it.costSharePercent,
          sgst: it.sgst || 9,
          cgst: it.cgst || 9,
          igst: it.igst || 0,
          delivery_date: deliveryDate || orderDate,
          payment_exp_date: deliveryDate || orderDate,
        });
      }
    });

    setElementsList(generated);
    toast.success(`Generated ${generated.length} product rows from order items!`);
  };

  const filteredElements = useMemo(() => {
    const q = elementSearch.trim().toLowerCase();
    if (!q) return elementsList;
    return elementsList.filter(el =>
      [el.product_type, el.product_id, el.product_name, el.dimensions, el.uom, String(el.rate), String(el.total)]
        .filter(Boolean)
        .some(v => v.toLowerCase().includes(q))
    );
  }, [elementsList, elementSearch]);

  const handleCreateNewOrderClick = () => {
    resetForm();
    setOrderNo(computeNextOrderNo(orderList));
    setView("form");
  };

  const handleCancelForm = () => {
    setView("list");
    setEditingId(null);
    resetForm();
    navigate({ to: "/sales/orders", search: {} as any });
  };

  // Auto-open create sales order form when navigated via /sales/orders?action=new or ?create=true
  useEffect(() => {
    if (searchStr.includes("action=new") || searchStr.includes("create=true")) {
      resetForm();
      setOrderNo(computeNextOrderNo(orderList));
      setView("form");
    } else if (view === "form" && !editingId && searchStr === "") {
      setView("list");
    }
  }, [searchStr, orderList]);

  // Sales Orders store the client name in their remarks JSON (client_name_override); clients are not
  // linked through contractor/supplier, so read the saved name first.
  const getOrderClientName = (order: any): string => {
    let meta: any = null;
    if (typeof order?.remarks === "string" && order.remarks.trim().startsWith("{")) {
      try {
        meta = JSON.parse(order.remarks);
      } catch {
        meta = null;
      }
    }
    const saved = String(meta?.client_name_override || "").trim();
    if (saved) return saved;
    const rawParty = order?.contractor || order?.supplier;
    const partyName = rawParty?.company_name || rawParty?.name || rawParty?.contractor_name;
    if (partyName) return partyName;
    const matchedClient = order?.contractor_id ? dbClients.find((c: any) => c.id === order.contractor_id) : null;
    return matchedClient?.company_name || matchedClient?.name || "";
  };

  const workOrderAccessor = (order: any, key: string) => {
    if (key === "supplier") {
      return getOrderClientName(order) || "N/A";
    }
    if (key === "cost_centre") {
      return order.project?.factory_costcentre || order.project?.project_code || "—";
    }
    if (key === "total") {
      return fmtExactINR(order.total_amount || order.total_estimated_value || 0);
    }
    if (key === "status") {
      return order.status || "Active";
    }
    return String(order[key] || "");
  };

  const filteredOrderList = useMemo(() => {
    const base = orderList.filter((order: any) => {
      const matchStatus = listStatusFilter === "all" || (order.status || "Active") === listStatusFilter;
      const q = listSearch.trim().toLowerCase();
      const rawParty = order.contractor || order.supplier;
      const partyName = getOrderClientName(order);
      const projName = order.project?.project_name || "";
      const matchSearch =
        !q ||
        [order.wo_number, partyName, projName, order.ref_no]
          .filter(Boolean)
          .some((v: string) => v.toLowerCase().includes(q));
      return matchStatus && matchSearch;
    });

    return applyColumnFilters(base, listColState, workOrderAccessor);
  }, [orderList, listSearch, listStatusFilter, listColState, dbClients]);

  return (
    <div className="min-h-screen bg-background pb-20">
      <PageHeader
        title={view === "form" ? (editingId ? "Edit Sales Order" : "Create Sales Order") : "Sales Orders"}
        subtitle={view === "form" ? "Create custom sales orders with detailed tax, items, and billing logistics" : "Manage customer sales orders, product scopes, delivery schedules, and budgets"}
        actions={
          view === "list" ? (
            <Button size="sm" onClick={handleCreateNewOrderClick} className="gap-1.5 bg-primary text-primary-foreground font-semibold">
              <Plus className="h-3.5 w-3.5" /> Create Sales Order
            </Button>
          ) : (
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={handleCancelForm}>
                <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Cancel
              </Button>
              <Button size="sm" onClick={handleSave} className="gap-1.5 bg-primary text-primary-foreground font-semibold">
                <Save className="h-3.5 w-3.5 mr-1" /> Save & Submit
              </Button>
            </div>
          )
        }
      />

      <div className="p-6 space-y-6 w-full">
        {view === "list" ? (
          <div className="border border-border rounded-sm bg-card overflow-hidden shadow-xs">
            {/* Table Header Filter Toolbar */}
            <div className="px-4 py-3 border-b border-border bg-muted/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ClipboardList className="h-4 w-4 text-primary" />
                <span className="font-semibold text-sm text-foreground">Sales Orders List</span>
                <span className="text-xs text-muted-foreground">({filteredOrderList.length} of {orderList.length})</span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                <div className="relative w-full sm:w-64">
                  <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                  <Input
                    placeholder="Search order #, client, project..."
                    value={listSearch}
                    onChange={(e) => setListSearch(e.target.value)}
                    className="h-8 pl-8 text-xs bg-background"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <Filter className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  <Select value={listStatusFilter} onValueChange={setListStatusFilter}>
                    <SelectTrigger className="h-8 w-32 text-xs bg-background">
                      <SelectValue placeholder="All Statuses" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Statuses</SelectItem>
                      {STATUS_OPTIONS.map((st) => (
                        <SelectItem key={st} value={st}>{st}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            <Table className="border-collapse border border-slate-200 dark:border-slate-700">
              <TableHeader className="bg-muted/40">
                <TableRow className="border-b border-slate-200 dark:border-slate-700">
                  <TableHead className="w-[120px] border-r border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-300">
                    <ColumnFilterHeader label="Order No" columnKey="wo_number" data={orderList} accessor={workOrderAccessor} state={listColState} onStateChange={setListColState} />
                  </TableHead>
                  <TableHead className="border-r border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-300">
                    <ColumnFilterHeader label="Client" columnKey="supplier" data={orderList} accessor={workOrderAccessor} state={listColState} onStateChange={setListColState} />
                  </TableHead>
                  <TableHead className="border-r border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-300">
                    <ColumnFilterHeader label="Order Date" columnKey="wo_date" data={orderList} accessor={workOrderAccessor} state={listColState} onStateChange={setListColState} />
                  </TableHead>
                  <TableHead className="border-r border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-300">
                    <ColumnFilterHeader label="Project / CostCentre" columnKey="cost_centre" data={orderList} accessor={workOrderAccessor} state={listColState} onStateChange={setListColState} />
                  </TableHead>
                  <TableHead className="text-right border-r border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-300">
                    <ColumnFilterHeader label="Total Value" columnKey="total" data={orderList} accessor={workOrderAccessor} state={listColState} onStateChange={setListColState} className="justify-end" />
                  </TableHead>
                  <TableHead className="w-[140px] border-r border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-300">
                    <ColumnFilterHeader label="Status" columnKey="status" data={orderList} accessor={workOrderAccessor} state={listColState} onStateChange={setListColState} />
                  </TableHead>
                  <TableHead className="w-[100px] text-right font-bold text-slate-700 dark:text-slate-300">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow><TableCell colSpan={7} className="text-center py-6 text-slate-500 dark:text-slate-400">Loading Sales Orders...</TableCell></TableRow>
                ) : filteredOrderList.map((order: any) => {
                  const partyName = getOrderClientName(order) || "N/A";

                  return (
                    <TableRow key={order.id} className="hover:bg-muted/10 text-xs border-b border-slate-200 dark:border-slate-700">
                      <td className="font-mono font-medium text-slate-600 dark:text-slate-400 border-r border-slate-200 dark:border-slate-700 p-2.5">
                        <button
                          type="button"
                          onClick={() => handleOpenPrintList(order)}
                          className="font-bold text-sky-600 dark:text-sky-400 hover:text-sky-800 dark:hover:text-sky-300 hover:underline cursor-pointer text-left transition-colors font-mono"
                          title="Click to preview Sales Work Order"
                        >
                          {order.wo_number}
                        </button>
                      </td>
                      <td className="font-medium text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700 p-2.5">{partyName}</td>
                      <td className="text-slate-500 dark:text-slate-400 font-mono border-r border-slate-200 dark:border-slate-700 p-2.5">{formatDateDMY(order.valid_from)}</td>
                      <td className="text-slate-600 dark:text-slate-400 font-medium border-r border-slate-200 dark:border-slate-700 p-2.5">{order.project?.project_name || "N/A"}</td>
                      <td className="text-right font-semibold font-mono border-r border-slate-200 dark:border-slate-700 p-2.5">₹{Number(order.total_estimated_value).toLocaleString("en-IN")}</td>
                      <td className="border-r border-slate-200 dark:border-slate-700 p-2.5">
                        <Badge
                          className={`
                            border-0 font-semibold px-2 py-0.5 rounded-sm text-[10px] 
                            ${order.status === "Approved" ? "bg-teal-100 text-teal-700 hover:bg-teal-100" : ""}
                            ${order.status === "Active" ? "bg-blue-100 text-blue-700 dark:text-blue-400 hover:bg-blue-100" : ""}
                            ${order.status === "Verified" ? "bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-400 hover:bg-red-100 dark:bg-red-900/40" : ""}
                            ${!["Approved", "Active", "Verified"].includes(order.status) ? "bg-muted text-muted-foreground hover:bg-muted" : ""}
                          `}
                        >
                          {order.status || "Active"}
                        </Badge>
                      </td>
                      <td className="text-right flex justify-end gap-1 p-2.5">
                        <Button variant="ghost" size="icon" title="Edit Sales Order" onClick={() => handleEditOrder(order)} className="h-7 w-7 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800">
                          <Edit3 className="h-3.5 w-3.5 text-primary" />
                        </Button>
                        <Button variant="ghost" size="icon" title="Print Sales Work Order" onClick={() => handleOpenPrintList(order)} className="h-7 w-7 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800">
                          <Printer className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                        </Button>
                        <Button variant="ghost" size="icon" title="Delete Sales Order" onClick={() => handleDeleteOrder(order.id)} className="h-7 w-7 text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40">
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </TableRow>
                  );
                })}
                {!isLoading && filteredOrderList.length === 0 && (
                  <TableRow><TableCell colSpan={7} className="text-center py-12 text-muted-foreground text-sm">No sales orders found.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        ) : (
          /* ========================================================================= */
          /* SALES ORDER FORM (ALL 5 SECTIONS WITH PROJECT THEME & BRAND COLORS)       */
          /* ========================================================================= */
          <div className="space-y-6">

            {/* CARD 1: BASIC INFORMATION */}
            <Card className="border border-border rounded-sm overflow-hidden shadow-xs">
              <div className="bg-primary text-primary-foreground px-6 py-3 flex items-center justify-between">
                <h3 className="font-bold text-[13px] font-mono uppercase tracking-[0.15em]">Basic Information</h3>
                <Badge className="bg-primary-foreground/10 text-primary-foreground uppercase text-[10px] tracking-wide border-0 font-mono">Sales Order</Badge>
              </div>
              <CardContent className="p-6 space-y-5 bg-card">
                {/* Row 1: Order No, Order Date, Work Order No, Quotation No */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold">Order No</Label>
                    <Input
                      readOnly
                      className="h-9 bg-muted/40 font-mono font-bold text-foreground cursor-not-allowed border-border/80 select-none"
                      value={orderNo}
                    />
                  </div>
                  <div className="space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold">Order Date</Label>
                    <Input type="date" className="h-9 bg-background" value={orderDate} onChange={e => setOrderDate(e.target.value)} />
                  </div>
                  <div className="space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold">Work Order No</Label>
                    <Input className="h-9 bg-background font-mono" placeholder="e.g. 800732" value={workOrderNo} onChange={e => setWorkOrderNo(e.target.value)} />
                  </div>
                  <div className="space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold">Quotation No</Label>
                    <SearchableCreatableSelect
                      value={quotationNo}
                      onValueChange={(val) => {
                        setQuotationNo(val);
                        const opt = quotationOptions.find((o: any) => o.id === val || o.name === val);
                        if (opt && opt.rawQuote) {
                          const q = opt.rawQuote;
                          let meta: any = {};
                          if (q.notes && typeof q.notes === "string" && q.notes.trim().startsWith("{")) {
                            try { meta = JSON.parse(q.notes); } catch { }
                          }
                          const custName = String(q.customer_name || meta.customer_name || "").trim();
                          if (custName) {
                            setClientNameInput(custName);
                            const matched =
                              dbClients.find((c: any) => q.enquiry_id && (c.id === `cli-enq-${q.enquiry_id}` || c.enquiry_id === q.enquiry_id)) ||
                              dbClients.find((c: any) =>
                                (c.company_name || c.name || "").trim().toLowerCase() === custName.toLowerCase()
                              );
                            if (matched) {
                              handleSelectClient(matched.id);
                              setIsManualClientEdit(false);
                            } else {
                              setPartyId("");
                              setIsManualClientEdit(true);
                            }
                          }
                          if (meta.contact_person) {
                            const contactTxt = `${meta.contact_person}${meta.phone ? ` (${meta.phone})` : ""}`;
                            setBillingContact(contactTxt);
                            setDeliveryContact(contactTxt);
                          }
                          if (meta.location || meta.address_line1) {
                            const loc = [meta.address_line1, meta.address_line2, meta.location].filter(Boolean).join(", ");
                            if (loc) {
                              if (!addressOptions.includes(loc)) {
                                setAddressOptions(prev => [loc, ...prev]);
                              }
                              setBillingAddress((prev) => (!prev || prev === "Purchase" ? loc : prev));
                              setDeliveryAddress((prev) => (!prev || prev === "Purchase" ? loc : prev));
                            }
                          }

                          // Auto-fetch Quotation Line Items into ORDER INFORMATION & PRODUCT tables
                          const qType = String(meta.quotation_type || "EX_FACTORY");
                          const orderTypeLabel =
                            qType === "INCLUDING_ERECTION"
                              ? "Supply & Erection"
                              : qType === "SUPPLY_TO_SITE"
                                ? "Supply Only"
                                : "Standard";
                          const taxPct = Number(q.tax_percent ?? 18);
                          const sgstPct = taxPct / 2;
                          const cgstPct = taxPct / 2;
                          const totalTransport = Number(meta.transport_cost || 0);
                          const totalErection = Number(meta.erection_cost || 0);

                          const rawItems: any[] =
                            Array.isArray(meta.items) && meta.items.length > 0
                              ? meta.items
                              : [
                                  {
                                    id: "q-item-1",
                                    product_category: meta.product_category || "Water Tank",
                                    product_name: meta.product_name || "Precast Water Tank",
                                    dimensions: meta.dimensions || "",
                                    unit: meta.unit || "Litres",
                                    capacity_litres: meta.capacity_litres || 6000,
                                    qty: meta.qty || 1,
                                    unit_rate: meta.unit_rate || Number(q.quote_amount || 0),
                                    hsn_sac: "68109100",
                                  },
                                ];

                          const newOrderItems: SalesOrderItem[] = rawItems.map((it: any, idx: number) => {
                            const isTank =
                              it.product_category === "Water Tank" ||
                              String(it.unit || "").toLowerCase().includes("litre");
                            const capLitres = isTank ? Math.max(1, Number(it.capacity_litres || 0)) : 0;
                            const qtyNum = Math.max(1, Number(it.qty || 1));
                            const unitRate = Number(it.unit_rate || 0);
                            const lineProd = isTank && capLitres > 0 ? Math.round(capLitres * qtyNum * unitRate) : Math.round(qtyNum * unitRate);
                            const lineSupply = idx === 0 ? totalTransport : 0;
                            const lineErection = idx === 0 ? totalErection : 0;
                            const effectiveQty = isTank && capLitres > 0 ? capLitres * qtyNum : qtyNum;
                            const lineTotal = lineProd + lineSupply + lineErection;
                            const effectiveRate = effectiveQty > 0 ? Number((lineTotal / effectiveQty).toFixed(2)) : unitRate;
                            return {
                              id: it.id || `q-item-${Date.now()}-${idx}`,
                              order_type: orderTypeLabel,
                              item: it.product_name || `Precast ${it.product_category || "Element"}`,
                              uom: it.unit || (isTank ? "Litres" : "Nos"),
                              qty: effectiveQty,
                              rate: effectiveRate,
                              unit_price: unitRate,
                              capacity: capLitres || undefined,
                              total: lineTotal,
                              sgst: sgstPct,
                              cgst: cgstPct,
                              igst: 0,
                              production: lineProd,
                              supply: lineSupply,
                              erection: lineErection,
                              desc: it.dimensions ? `${it.product_name} (${it.dimensions})` : it.product_name || "",
                              hsnCode: it.hsn_sac || "68109100",
                              selected_product_id: it.selected_product_id,
                              standardCategory: it.product_category,
                            };
                          });

                          const newOrderElements: SalesOrderElement[] = rawItems.map((it: any, idx: number) => {
                            const isTank =
                              it.product_category === "Water Tank" ||
                              String(it.unit || "").toLowerCase().includes("litre");
                            const capLitres = isTank ? Math.max(1, Number(it.capacity_litres || 0)) : 0;
                            const qtyNum = Math.max(1, Number(it.qty || 1));
                            const unitRate = Number(it.unit_rate || 0);
                            const lineProd = isTank && capLitres > 0 ? Math.round(capLitres * qtyNum * unitRate) : Math.round(qtyNum * unitRate);
                            const lineTotal = lineProd + (idx === 0 ? totalTransport + totalErection : 0);
                            const effectiveQty = isTank && capLitres > 0 ? capLitres * qtyNum : qtyNum;
                            return {
                              id: `q-el-${Date.now()}-${idx}`,
                              product_type: it.product_category || "Water Tank",
                              product_id: it.selected_product_id || "CUSTOM",
                              product_name: it.product_name || "Precast Element",
                              product_rate: unitRate,
                              capacity_qty: qtyNum,
                              dimensions: it.dimensions || "",
                              uom: it.unit || (isTank ? "Litres" : "Nos"),
                              rate: effectiveQty > 0 ? Number((lineTotal / effectiveQty).toFixed(2)) : unitRate,
                              total: lineTotal,
                              sgst: sgstPct,
                              cgst: cgstPct,
                              igst: 0,
                              delivery_date: deliveryDate || "",
                              payment_exp_date: "",
                            };
                          });

                          setItemsList(newOrderItems);
                          setElementsList(newOrderElements);
                          toast.success(`Fetched ${newOrderItems.length} line item(s) from ${q.quote_no}`);
                        }
                      }}
                      options={quotationOptions}
                      placeholder="Select Quotation No"
                      onCreate={async (val) => val}
                    />
                  </div>
                </div>

                {/* Row 2: Company, Client (with action buttons), Project */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                  <div className="md:col-span-4 space-y-1.5">
                    <Label className="text-xs font-semibold">Company</Label>
                    <Input className="h-9 bg-background" placeholder="VME Precast Products" value={company} onChange={e => setCompany(e.target.value)} />
                  </div>
                  <div className="md:col-span-5 space-y-1.5">
                    <Label className="text-xs font-semibold flex justify-between">
                      <div className="flex items-center gap-1.5">
                        <span>Client *</span>
                        {selectedPartyDetails?.is_enquiry_client && (
                          <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950 dark:text-amber-300 text-[9px] px-1.5 py-0 font-medium">
                            {selectedPartyDetails.enquiry_no ? `Enquiry: ${selectedPartyDetails.enquiry_no}` : 'From Enquiry'}
                          </Badge>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (!isManualClientEdit) {
                            const currentClient = dbClients.find((c: any) => c.id === partyId);
                            if (!clientNameInput && currentClient) {
                              setClientNameInput(currentClient.company_name || currentClient.name || "");
                            }
                            setIsManualClientEdit(true);
                          } else {
                            setIsManualClientEdit(false);
                          }
                        }}
                        className="text-[11px] text-primary hover:underline font-medium cursor-pointer"
                      >
                        {isManualClientEdit ? "Select from Clients List" : "Edit Name Manually"}
                      </button>
                    </Label>
                    <div className="flex items-center gap-1.5">
                      <div className="flex-1">
                        {isManualClientEdit ? (
                          <Input
                            className="h-9 bg-background"
                            placeholder="Type or edit client name..."
                            value={clientNameInput}
                            onChange={(e) => setClientNameInput(e.target.value)}
                          />
                        ) : (
                          <SearchableCreatableSelect
                            value={partyId}
                            onValueChange={handleSelectClient}
                            options={clientOptions}
                            placeholder="Select Client"
                            onCreate={handleCreateClient}
                          />
                        )}
                      </div>
                      <Button
                        type="button"
                        size="icon"
                        variant="default"
                        title="Refresh Clients List"
                        className="h-9 w-9 bg-primary text-primary-foreground hover:bg-primary/90 shrink-0 rounded-sm"
                        onClick={() => { refetchClients(); toast.info("Client list refreshed"); }}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="default"
                        title="Add New Client (Party Master)"
                        className="h-9 w-9 bg-primary text-primary-foreground hover:bg-primary/90 shrink-0 rounded-sm"
                        onClick={() => {
                          setEditingPartyData(null);
                          setPartyMasterMode("create");
                          setPartyMasterOpen(true);
                        }}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="default"
                        title="Edit Selected Client (Party Master)"
                        className="h-9 w-9 bg-primary text-primary-foreground hover:bg-primary/90 shrink-0 rounded-sm"
                        onClick={handleOpenEditClient}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  <div className="md:col-span-3 space-y-1.5">
                    <Label className="text-xs font-semibold">Project</Label>
                    <SearchableCreatableSelect
                      value={projectId}
                      onValueChange={setProjectId}
                      options={projectSelectOptions}
                      placeholder="Select Project"
                      onCreate={handleCreateProject}
                    />
                    {!projectId && detectedDivision.divisionCode && (
                      <div className="text-[11px] text-primary font-mono">
                        Auto-links to {detectedDivision.divisionCode} ({detectedDivision.matchedReason})
                      </div>
                    )}
                  </div>
                </div>

                {/* Row 3: Advance & Deductions percentages */}
                <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Advance (₹)</Label>
                    <Input type="number" className="h-9 bg-background font-mono" value={advanceAmount} onChange={e => setAdvanceAmount(Number(e.target.value))} />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Advance Recovery (%)</Label>
                    <Input type="number" className="h-9 bg-background font-mono" value={advanceRecoveryPct} onChange={e => setAdvanceRecoveryPct(Number(e.target.value))} />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Retention (%)</Label>
                    <Input type="number" className="h-9 bg-background font-mono" value={retention} onChange={e => setRetention(Number(e.target.value))} />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Hand-Over Retention (%)</Label>
                    <Input type="number" className="h-9 bg-background font-mono" value={handoverRetentionPct} onChange={e => setHandoverRetentionPct(Number(e.target.value))} />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">TDS (%)</Label>
                    <Input type="number" className="h-9 bg-background font-mono" value={tds} onChange={e => setTds(Number(e.target.value))} />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Other Deductions (%)</Label>
                    <Input type="number" className="h-9 bg-background font-mono" value={otherDeductionsPct} onChange={e => setOtherDeductionsPct(Number(e.target.value))} />
                  </div>
                </div>

                {/* Row 4: Dates & Order Status */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Hand Over Date</Label>
                    <Input type="date" className="h-9 bg-background" value={handoverDate} onChange={e => setHandoverDate(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Retention Period (in Months)</Label>
                    <Input type="number" className="h-9 bg-background font-mono" value={retentionPeriodMonths} onChange={e => setRetentionPeriodMonths(Number(e.target.value))} />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Delivery Date</Label>
                    <Input type="date" className="h-9 bg-background" value={deliveryDate} onChange={e => setDeliveryDate(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Order Status</Label>
                    <Select value={orderStatus} onValueChange={setOrderStatus}>
                      <SelectTrigger className="h-9 bg-background"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {STATUS_OPTIONS.map(s => (
                          <SelectItem key={s} value={s}>{s}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Row 5: Remarks */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Remarks *</Label>
                  <Textarea className="h-16 bg-background resize-y" placeholder="Enter remarks or scope details" value={remarks} onChange={e => setRemarks(e.target.value)} />
                </div>
              </CardContent>
            </Card>

            {/* CARD 2: ADDRESS/CONTACT INFORMATION */}
            <Card className="border border-border rounded-sm overflow-hidden shadow-xs">
              <div className="bg-primary text-primary-foreground px-6 py-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-[13px] font-mono uppercase tracking-[0.15em]">Address / Contact Information</h3>
                  {selectedPartyDetails && (
                    <Badge className="bg-primary-foreground/15 text-primary-foreground text-[10px] tracking-wide border-0 font-normal">
                      {selectedPartyDetails.name}
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {partyId && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs bg-white/10 hover:bg-white/20 text-white border-white/20 gap-1 rounded-sm"
                      onClick={handleOpenEditClient}
                    >
                      <Edit3 className="h-3 w-3" /> Manage Locations & Contacts
                    </Button>
                  )}
                  <Badge className="bg-primary-foreground/10 text-primary-foreground uppercase text-[10px] tracking-wide border-0 font-mono">Logistics</Badge>
                </div>
              </div>
              <CardContent className="p-6 space-y-5 bg-card">
                {/* Row 1: Addresses */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {/* Billing Address Field */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold">Billing Address</Label>
                      {selectedPartyDetails?.addresses && selectedPartyDetails.addresses.length > 1 && (
                        <span className="text-[10.5px] text-blue-600 dark:text-blue-400 font-medium">
                          {selectedPartyDetails.addresses.length} Configured
                        </span>
                      )}
                    </div>

                    {selectedPartyDetails?.addresses && selectedPartyDetails.addresses.length > 0 ? (
                      <div className="space-y-1.5">
                        <Select
                          value={selectedBillingAddrId}
                          onValueChange={handleSelectBillingAddressById}
                        >
                          <SelectTrigger className="h-9 bg-background text-xs">
                            <SelectValue placeholder="Select Billing Location" />
                          </SelectTrigger>
                          <SelectContent>
                            {selectedPartyDetails.addresses.map((addr: ClientAddress) => (
                              <SelectItem key={addr.id} value={addr.id} className="text-xs">
                                <div className="flex items-center justify-between w-full gap-3 text-xs">
                                  <span className="font-semibold text-foreground">{addr.label}</span>
                                  <span className="text-[10px] text-muted-foreground truncate max-w-[220px]">
                                    {[addr.city, addr.gstin ? `GST: ${addr.gstin}` : ''].filter(Boolean).join(" · ")}
                                  </span>
                                </div>
                              </SelectItem>
                            ))}
                            <SelectItem value="__custom__" className="text-xs">Custom Address...</SelectItem>
                          </SelectContent>
                        </Select>

                        <div className="flex gap-1.5">
                          <Textarea
                            className="h-16 text-xs bg-background resize-y flex-1"
                            value={billingAddress}
                            onChange={e => setBillingAddress(e.target.value)}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-9 w-9 text-primary border-input hover:bg-accent/10 shrink-0 rounded-sm"
                            onClick={() => { setAddrDetail(billingAddress); setAddrModalOpen(true); }}
                          >
                            <Info className="h-4 w-4" />
                          </Button>
                        </div>

                        {billingGstin && (
                          <div className="flex items-center gap-2 text-[10.5px]">
                            <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30 font-mono">
                              GSTIN: {billingGstin}
                            </Badge>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex gap-1.5">
                        <div className="flex-1">
                          <SearchableCreatableSelect
                            value={billingAddress}
                            onValueChange={setBillingAddress}
                            options={addrOptionsList}
                            placeholder="Select / Type Billing Address"
                            onCreate={handleCreateAddress}
                          />
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-9 w-9 text-primary border-input hover:bg-accent/10 shrink-0 rounded-sm"
                          onClick={() => { setAddrDetail(billingAddress); setAddrModalOpen(true); }}
                        >
                          <Info className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Delivery Address Field */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold">Delivery / Site Address *</Label>
                      {selectedPartyDetails?.addresses && selectedPartyDetails.addresses.length > 1 && (
                        <span className="text-[10.5px] text-primary font-medium">
                          {selectedPartyDetails.addresses.filter((a: ClientAddress) => a.address_type === "Delivery" || a.label.toLowerCase().includes("delivery")).length || selectedPartyDetails.addresses.length} Locations Configured
                        </span>
                      )}
                    </div>

                    {selectedPartyDetails?.addresses && selectedPartyDetails.addresses.length > 0 ? (
                      <div className="space-y-1.5">
                        <Select
                          value={selectedDeliveryAddrId}
                          onValueChange={handleSelectDeliveryAddressById}
                        >
                          <SelectTrigger className="h-9 bg-background text-xs">
                            <SelectValue placeholder="Select Delivery Location" />
                          </SelectTrigger>
                          <SelectContent>
                            {selectedPartyDetails.addresses.map((addr: ClientAddress) => (
                              <SelectItem key={addr.id} value={addr.id} className="text-xs">
                                <div className="flex items-center justify-between w-full gap-3 text-xs">
                                  <span className="font-semibold text-foreground">{addr.label}</span>
                                  <span className="text-[10px] text-muted-foreground truncate max-w-[220px]">
                                    {[addr.city, addr.gstin ? `GST: ${addr.gstin}` : ''].filter(Boolean).join(" · ")}
                                  </span>
                                </div>
                              </SelectItem>
                            ))}
                            <SelectItem value="__custom__" className="text-xs">Custom Delivery Address...</SelectItem>
                          </SelectContent>
                        </Select>

                        <div className="flex gap-1.5">
                          <Textarea
                            className="h-16 text-xs bg-background resize-y flex-1"
                            value={deliveryAddress}
                            onChange={e => setDeliveryAddress(e.target.value)}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-9 w-9 text-primary border-input hover:bg-accent/10 shrink-0 rounded-sm"
                            onClick={() => { setAddrDetail(deliveryAddress); setAddrModalOpen(true); }}
                          >
                            <Info className="h-4 w-4" />
                          </Button>
                        </div>

                        {deliveryGstin && (
                          <div className="flex items-center gap-2 text-[10.5px]">
                            <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30 font-mono">
                              Site GSTIN: {deliveryGstin}
                            </Badge>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex gap-1.5">
                        <div className="flex-1">
                          <SearchableCreatableSelect
                            value={deliveryAddress}
                            onValueChange={setDeliveryAddress}
                            options={addrOptionsList}
                            placeholder="Select / Type Delivery Address"
                            onCreate={handleCreateAddress}
                          />
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-9 w-9 text-primary border-input hover:bg-accent/10 shrink-0 rounded-sm"
                          onClick={() => { setAddrDetail(deliveryAddress); setAddrModalOpen(true); }}
                        >
                          <Info className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Row 2: Contacts */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-border">
                  {/* Billing Contact Field */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold">Billing Contact Person</Label>
                      {selectedPartyDetails?.contacts && selectedPartyDetails.contacts.length > 1 && (
                        <span className="text-[10.5px] text-primary font-medium">
                          {selectedPartyDetails.contacts.length} Contacts Configured
                        </span>
                      )}
                    </div>

                    {selectedPartyDetails?.contacts && selectedPartyDetails.contacts.length > 0 ? (
                      <div className="space-y-1.5">
                        <Select
                          value={selectedBillingContactId}
                          onValueChange={handleSelectBillingContactById}
                        >
                          <SelectTrigger className="h-9 bg-background text-xs">
                            <SelectValue placeholder="Select Billing Contact" />
                          </SelectTrigger>
                          <SelectContent>
                            {selectedPartyDetails.contacts.map((cont: ClientContact) => (
                              <SelectItem key={cont.id} value={cont.id} className="text-xs">
                                <div className="flex items-center justify-between w-full gap-3 text-xs">
                                  <span className="font-semibold text-foreground">{cont.salutation ? `${cont.salutation} ` : ''}{cont.name}</span>
                                  <span className="text-[10px] text-muted-foreground truncate">
                                    {[cont.mobile, cont.location_tag].filter(Boolean).join(" · ")}
                                  </span>
                                </div>
                              </SelectItem>
                            ))}
                            <SelectItem value="__custom__" className="text-xs">Custom Contact...</SelectItem>
                          </SelectContent>
                        </Select>

                        <div className="flex gap-1.5">
                          <Input
                            className="h-9 text-xs bg-background flex-1"
                            value={billingContact}
                            onChange={e => setBillingContact(e.target.value)}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-9 w-9 text-primary border-input hover:bg-accent/10 shrink-0 rounded-sm"
                            onClick={() => { setAddrDetail(billingContact); setAddrModalOpen(true); }}
                          >
                            <Info className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex gap-1.5">
                        <div className="flex-1">
                          <SearchableCreatableSelect
                            value={billingContact}
                            onValueChange={setBillingContact}
                            options={contactOptionsList}
                            placeholder="Select / Type Billing Contact"
                            onCreate={handleCreateContact}
                          />
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-9 w-9 text-primary border-input hover:bg-accent/10 shrink-0 rounded-sm"
                          onClick={() => { setAddrDetail(billingContact); setAddrModalOpen(true); }}
                        >
                          <Info className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Delivery Contact Field */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold">Delivery Contact Person (Site Engineer / Incharge)</Label>
                      {selectedPartyDetails?.contacts && selectedPartyDetails.contacts.length > 1 && (
                        <span className="text-[10.5px] text-primary font-medium">
                          {selectedPartyDetails.contacts.length} Contacts Configured
                        </span>
                      )}
                    </div>

                    {selectedPartyDetails?.contacts && selectedPartyDetails.contacts.length > 0 ? (
                      <div className="space-y-1.5">
                        <Select
                          value={selectedDeliveryContactId}
                          onValueChange={handleSelectDeliveryContactById}
                        >
                          <SelectTrigger className="h-9 bg-background text-xs">
                            <SelectValue placeholder="Select Delivery Contact" />
                          </SelectTrigger>
                          <SelectContent>
                            {selectedPartyDetails.contacts.map((cont: ClientContact) => (
                              <SelectItem key={cont.id} value={cont.id} className="text-xs">
                                <div className="flex items-center justify-between w-full gap-3 text-xs">
                                  <span className="font-semibold text-foreground">{cont.salutation ? `${cont.salutation} ` : ''}{cont.name}</span>
                                  <span className="text-[10px] text-muted-foreground truncate">
                                    {[cont.mobile, cont.location_tag].filter(Boolean).join(" · ")}
                                  </span>
                                </div>
                              </SelectItem>
                            ))}
                            <SelectItem value="__custom__" className="text-xs">Custom Delivery Contact...</SelectItem>
                          </SelectContent>
                        </Select>

                        <div className="flex gap-1.5">
                          <Input
                            className="h-9 text-xs bg-background flex-1"
                            value={deliveryContact}
                            onChange={e => setDeliveryContact(e.target.value)}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-9 w-9 text-primary border-input hover:bg-accent/10 shrink-0 rounded-sm"
                            onClick={() => { setAddrDetail(deliveryContact); setAddrModalOpen(true); }}
                          >
                            <Info className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex gap-1.5">
                        <div className="flex-1">
                          <SearchableCreatableSelect
                            value={deliveryContact}
                            onValueChange={setDeliveryContact}
                            options={contactOptionsList}
                            placeholder="Select / Type Delivery Contact"
                            onCreate={handleCreateContact}
                          />
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-9 w-9 text-primary border-input hover:bg-accent/10 shrink-0 rounded-sm"
                          onClick={() => { setAddrDetail(deliveryContact); setAddrModalOpen(true); }}
                        >
                          <Info className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* CARD 4: ORDER INFORMATION */}
            <Card className="border border-border rounded-sm overflow-hidden shadow-xs">
              <div className="bg-primary text-primary-foreground px-6 py-3 flex items-center justify-between">
                <h3 className="font-bold text-[13px] font-mono uppercase tracking-[0.15em]">Order Information</h3>
                <Button
                  type="button"
                  size="sm"
                  className="bg-primary-foreground text-primary hover:bg-primary-foreground/90 font-semibold text-xs gap-1.5 px-3.5 h-8 rounded-sm shadow-xs"
                  onClick={handleOpenAddItemModal}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add New Item
                </Button>
              </div>
              <div className="p-0 bg-card overflow-x-auto">
                <Table className="border-collapse border-b border-border">
                  <TableHeader className="bg-muted/40">
                    <TableRow className="border-b border-border text-[11px]">
                      <TableHead className="font-bold text-foreground py-3 border-r border-border">Order Type</TableHead>
                      <TableHead className="font-bold text-foreground py-3 border-r border-border">UOM</TableHead>
                      <TableHead className="font-bold text-foreground py-3 text-right border-r border-border">Quantity</TableHead>
                      <TableHead className="font-bold text-foreground py-3 text-right border-r border-border">Rate</TableHead>
                      <TableHead className="font-bold text-foreground py-3 text-right border-r border-border">Total</TableHead>
                      <TableHead className="font-bold text-foreground py-3 text-right border-r border-border">SGST(%)</TableHead>
                      <TableHead className="font-bold text-foreground py-3 text-right border-r border-border">CGST(%)</TableHead>
                      <TableHead className="font-bold text-foreground py-3 text-right border-r border-border">IGST(%)</TableHead>
                      <TableHead className="font-bold text-foreground py-3 text-right border-r border-border">Production</TableHead>
                      <TableHead className="font-bold text-foreground py-3 text-right border-r border-border">Supply</TableHead>
                      <TableHead className="font-bold text-foreground py-3 text-right border-r border-border">Erection</TableHead>
                      <TableHead className="w-[120px] font-bold text-foreground py-3 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {itemsList.map((it: any, idx: number) => (
                      <Fragment key={it.id || idx}>
                        <TableRow className="hover:bg-muted/10 text-xs border-b border-border">
                          <TableCell className="font-medium border-r border-border">{it.order_type || "Inclusive"}</TableCell>
                          <TableCell className="border-r border-border">{it.uom}</TableCell>
                          <TableCell className="text-right font-mono border-r border-border">{it.qty}</TableCell>
                          <TableCell className="text-right font-mono border-r border-border">₹{Number(it.rate).toLocaleString("en-IN")}</TableCell>
                          <TableCell className="text-right font-bold font-mono border-r border-border">₹{(Number(it.qty) * Number(it.rate)).toLocaleString("en-IN")}</TableCell>
                          <TableCell className="text-right font-mono border-r border-border">{(Number(it.sgst) || 0).toFixed(2)}%</TableCell>
                          <TableCell className="text-right font-mono border-r border-border">{(Number(it.cgst) || 0).toFixed(2)}%</TableCell>
                          <TableCell className="text-right font-mono border-r border-border">{(Number(it.igst) || 0).toFixed(2)}%</TableCell>
                          <TableCell className="text-right font-mono border-r border-border">₹{Number(it.production || (it.qty * it.rate)).toLocaleString("en-IN")}</TableCell>
                          <TableCell className="text-right font-mono border-r border-border">₹{Number(it.supply || 0).toLocaleString("en-IN")}</TableCell>
                          <TableCell className="text-right font-mono border-r border-border">₹{Number(it.erection || 0).toLocaleString("en-IN")}</TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end items-center gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-primary"
                                title="Edit Item"
                                onClick={() => handleOpenEditItemModal(idx)}
                              >
                                <Edit3 className="h-3.5 w-3.5 text-primary" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                title="Delete Item"
                                onClick={() => deleteItem(it.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-destructive" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-blue-600"
                                title="Truck Delivery Schedule"
                              >
                                <Truck className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-primary"
                                title="Precast Elements Breakdown"
                                onClick={handleAutoGenerateElementsFromItems}
                              >
                                <Grid className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                        <TableRow className="bg-muted/5 border-b border-border">
                          <TableCell colSpan={13} className="py-2 px-6 text-xs text-muted-foreground">
                            <span className="font-semibold text-foreground">{it.item}</span>
                            {it.desc && <span className="ml-2 italic text-muted-foreground">— {it.desc}</span>}
                          </TableCell>
                        </TableRow>
                      </Fragment>
                    ))}
                    {itemsList.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={13} className="text-center py-10 text-muted-foreground text-xs">
                          No items added yet. Click <span className="font-bold text-primary">"Add New Item"</span> above to add products to the Sales Order.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
                <div className="px-6 py-3 border-t border-border bg-muted/10 text-xs text-muted-foreground">
                  Showing {itemsList.length > 0 ? 1 : 0} to {itemsList.length} of {itemsList.length} entries
                </div>
              </div>
            </Card>

            {/* CARD 5: PRODUCT */}
            <Card className="border border-border rounded-sm overflow-hidden shadow-xs">
              <div className="bg-primary text-primary-foreground px-6 py-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4" />
                  <h3 className="font-bold text-[13px] font-mono uppercase tracking-[0.15em]">Product</h3>
                  <Badge className="bg-primary-foreground/15 text-primary-foreground uppercase text-[10px] tracking-wide border-0 font-mono">
                    {filteredElements.length} Products
                  </Badge>
                </div>
                <div className="flex items-center gap-2.5 w-full sm:w-auto">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs gap-1.5 bg-primary-foreground text-primary hover:bg-primary-foreground/90 border-0 font-semibold"
                    onClick={handleAutoGenerateElementsFromItems}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Auto-Generate Products
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 text-xs gap-1.5 bg-primary-foreground/20 hover:bg-primary-foreground/30 text-primary-foreground font-semibold border-0"
                    onClick={handleOpenAddElementModal}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Product
                  </Button>
                  <div className="flex items-center gap-1.5 bg-background text-foreground px-2 py-0.5 rounded-sm">
                    <span className="text-xs text-muted-foreground">Search:</span>
                    <Input
                      className="h-7 w-36 text-xs bg-transparent border-0 p-0 shadow-none focus-visible:ring-0"
                      value={elementSearch}
                      onChange={e => setElementSearch(e.target.value)}
                      placeholder="Type to filter..."
                    />
                  </div>
                </div>
              </div>
              <div className="p-0 overflow-x-auto">
                <Table className="border-collapse border-b border-border">
                  <TableHeader className="bg-muted/40">
                    <TableRow className="border-b border-border text-[11px]">
                      <TableHead className="font-bold text-foreground py-2.5 border-r border-border">Product Type</TableHead>
                      <TableHead className="font-bold text-foreground py-2.5 border-r border-border">Product ID</TableHead>
                      <TableHead className="font-bold text-foreground py-2.5 min-w-[220px] border-r border-border">Product Name</TableHead>
                      <TableHead className="font-bold text-foreground py-2.5 text-right border-r border-border">Product Rate</TableHead>
                      <TableHead className="font-bold text-foreground py-2.5 text-right border-r border-border">Capacity/Qty</TableHead>
                      <TableHead className="font-bold text-foreground py-2.5 border-r border-border">Dimensions</TableHead>
                      <TableHead className="font-bold text-foreground py-2.5 border-r border-border">UOM</TableHead>
                      <TableHead className="font-bold text-foreground py-2.5 text-right border-r border-border">Rate</TableHead>
                      <TableHead className="font-bold text-foreground py-2.5 text-right border-r border-border">Total</TableHead>
                      <TableHead className="font-bold text-foreground py-2.5 text-right border-r border-border">SGST(%)</TableHead>
                      <TableHead className="font-bold text-foreground py-2.5 text-right border-r border-border">CGST(%)</TableHead>
                      <TableHead className="font-bold text-foreground py-2.5 text-right border-r border-border">IGST(%)</TableHead>
                      <TableHead className="font-bold text-foreground py-2.5 border-r border-border">Delivery Date</TableHead>
                      <TableHead className="font-bold text-foreground py-2.5 border-r border-border">Payment Exp Date</TableHead>
                      <TableHead className="w-[80px] font-bold text-foreground py-2.5 text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredElements.map((el, idx) => (
                      <TableRow key={el.id || idx} className="hover:bg-muted/10 text-xs border-b border-border">
                        <TableCell className="font-medium text-foreground border-r border-border">{el.product_type}</TableCell>
                        <TableCell className="font-mono text-muted-foreground border-r border-border">{el.product_id}</TableCell>
                        <TableCell className="font-medium text-foreground border-r border-border">{el.product_name}</TableCell>
                        <TableCell className="text-right font-mono border-r border-border">{el.product_rate}</TableCell>
                        <TableCell className="text-right font-mono border-r border-border">{el.capacity_qty}</TableCell>
                        <TableCell className="font-mono border-r border-border">{el.dimensions}</TableCell>
                        <TableCell className="border-r border-border">{el.uom}</TableCell>
                        <TableCell className="text-right font-mono border-r border-border">₹{el.rate}</TableCell>
                        <TableCell className="text-right font-bold font-mono border-r border-border">₹{Number(el.total).toLocaleString("en-IN")}</TableCell>
                        <TableCell className="text-right font-mono border-r border-border">{(Number(el.sgst) || 0).toFixed(2)}%</TableCell>
                        <TableCell className="text-right font-mono border-r border-border">{(Number(el.cgst) || 0).toFixed(2)}%</TableCell>
                        <TableCell className="text-right font-mono border-r border-border">{(Number(el.igst) || 0).toFixed(2)}%</TableCell>
                        <TableCell className="font-mono text-muted-foreground border-r border-border">{formatDateDMY(el.delivery_date)}</TableCell>
                        <TableCell className="font-mono text-muted-foreground border-r border-border">{formatDateDMY(el.payment_exp_date)}</TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 text-muted-foreground hover:text-primary"
                              onClick={() => handleOpenEditElementModal(idx)}
                            >
                              <Edit3 className="h-3 w-3 text-primary" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 text-destructive hover:bg-destructive/10"
                              onClick={() => handleDeleteElement(idx)}
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                    {filteredElements.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={16} className="text-center py-8 text-muted-foreground text-xs">
                          No products added yet. Click <span className="font-semibold text-primary">"Auto-Generate Products"</span> or <span className="font-semibold text-primary">"+ Add Product"</span> to populate rows.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </Card>

            {/* Bottom Actions Row */}
            <div className="flex justify-end gap-2 pt-4 border-t border-border mt-6">
              <Button type="button" variant="outline" size="sm" onClick={() => setView("list")}>
                Cancel
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => { setSelectedPrintOrder(formOrderObject); setPreviewModalOpen(true); }} className="gap-1.5 text-primary border-primary hover:bg-primary/5">
                <Eye className="h-3.5 w-3.5" /> Print Preview
              </Button>
              <Button type="button" size="sm" onClick={handleSave} className="gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90">
                <Save className="h-3.5 w-3.5" /> Save & Submit
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* 1. SALES ORDER: ADD / EDIT ITEM MODAL */}
      <Dialog open={itemModalOpen} onOpenChange={setItemModalOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-primary" />
              {editingItemIdx !== null ? "Edit Sales Order Item" : "Add New Item to Sales Order"}
            </DialogTitle>
          </DialogHeader>

          {(() => {
            const scopeMode = itemModalForm.itemScopeMode || "STANDARD";
            const activeCategory = itemModalForm.standardCategory || "Water Tank";
            const isTankProduct =
              scopeMode === "STANDARD" &&
              (activeCategory === "Water Tank" || !!itemModalForm.isTankAssembly);

            const categoryProducts = libraryProducts.filter((p) => {
              if (activeCategory === "Manholes") {
                return (p.category || "").toLowerCase().includes("manhole");
              }
              return mapLibraryCategoryToSalesCategory(p.category) === activeCategory;
            });

            const handleSelectStandardCategory = (cat: string) => {
              const isTank = cat === "Water Tank";
              const defaultUom =
                cat === "Drain" ? "Mtr" : cat === "Compound Wall" ? "Sqm" : "Nos";
              const defaultCap = isTank ? 6000 : 1;
              const synced = isTank
                ? syncTankAssemblyFields(defaultCap, 0)
                : {
                    assemblyPieces: [],
                    bodyPieceName: "",
                    bodyDimensions: "",
                    bodyRatePercent: 0,
                    bodyRate: 0,
                    coverPieceName: "",
                    coverDimensions: "",
                    coverRatePercent: 0,
                    coverRate: 0,
                  };
              setItemModalForm((prev) => ({
                ...prev,
                itemScopeMode: "STANDARD",
                standardCategory: cat,
                selected_product_id: "",
                item: "",
                uom: defaultUom,
                capacity: defaultCap,
                unit_price: 0,
                rate: 0,
                production: 0,
                isTankAssembly: isTank,
                splitTwoPiece: isTank,
                ...synced,
              }));
            };

            const handlePickLibraryProduct = (prodId: string) => {
              const matched = libraryProducts.find((p) => p.id === prodId);
              if (!matched) return;

              const { capacity, unitRate, calculatedTotalRate } = parseCapacityAndRateFromProduct(matched);
              const q = Number(itemModalForm.qty) || 1;
              const isTank =
                activeCategory === "Water Tank" ||
                matched.category === "Tanks" ||
                matched.category === "Water Tanks" ||
                matched.name.toLowerCase().includes("tank");

              const mappedUom = (() => {
                const u = String(matched.unit || "").toLowerCase();
                if (u.includes("meter") || u === "m" || u === "mtr") return "Mtr";
                if (u.includes("sqm")) return "Sqm";
                if (u.includes("sqft")) return "Sqft";
                return "Nos";
              })();

              const finalRate = isTank ? calculatedTotalRate : Number(matched.price || matched.default_rate || calculatedTotalRate || 0);
              const synced = isTank
                ? syncTankAssemblyFields(capacity, finalRate, undefined, matched.element_payload, matched.name)
                : {
                    assemblyPieces: [],
                    bodyPieceName: "",
                    bodyDimensions: "",
                    bodyRatePercent: 0,
                    bodyRate: 0,
                    coverPieceName: "",
                    coverDimensions: "",
                    coverRatePercent: 0,
                    coverRate: 0,
                  };

              setItemModalForm((prev) => ({
                ...prev,
                item: matched.name,
                selected_product_id: matched.id,
                uom: mappedUom,
                capacity: isTank ? capacity : 1,
                unit_price: isTank ? unitRate : 0,
                rate: finalRate,
                production: q * finalRate,
                desc: matched.default_description || matched.dimensions || prev.desc,
                isTankAssembly: isTank,
                splitTwoPiece: isTank,
                ...synced,
              }));
            };

            return (
          <div className="space-y-4 py-2 text-xs">
            {/* Step 1: Select Scope Mode (Standard Product vs Custom Scope) */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Scope Selection *</Label>
              <div className="grid grid-cols-2 gap-2 p-1 rounded-md bg-muted/40 border border-border">
                <button
                  type="button"
                  onClick={() => {
                    const isTank = activeCategory === "Water Tank";
                    setItemModalForm((prev) => {
                      const nextCap = isTank ? (Number(prev.capacity) > 1 ? Number(prev.capacity) : 6000) : 1;
                      const synced = isTank
                        ? syncTankAssemblyFields(nextCap, Number(prev.rate) || 0, prev.assemblyPieces, undefined, prev.item)
                        : { assemblyPieces: [] };
                      return {
                        ...prev,
                        itemScopeMode: "STANDARD",
                        standardCategory: prev.standardCategory || "Water Tank",
                        capacity: nextCap,
                        isTankAssembly: isTank,
                        splitTwoPiece: isTank,
                        ...synced,
                      };
                    });
                  }}
                  className={`h-8 rounded text-xs font-semibold transition-all cursor-pointer ${
                    scopeMode === "STANDARD"
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Standard Product
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setItemModalForm((prev) => ({
                      ...prev,
                      itemScopeMode: "CUSTOM",
                      selected_product_id: "",
                      isTankAssembly: false,
                      splitTwoPiece: false,
                      capacity: 1,
                      unit_price: 0,
                    }));
                  }}
                  className={`h-8 rounded text-xs font-semibold transition-all cursor-pointer ${
                    scopeMode === "CUSTOM"
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Custom Scope
                </button>
              </div>
            </div>

            {/* Step 2: Standard Product Category & Product Catalog Picker */}
            {scopeMode === "STANDARD" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-sm bg-muted/20 border border-border">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Product Division / Type *</Label>
                  <Select value={activeCategory} onValueChange={handleSelectStandardCategory}>
                    <SelectTrigger className="h-8 text-xs bg-background">
                      <SelectValue placeholder="Select Standard Product Type" />
                    </SelectTrigger>
                    <SelectContent>
                      {SALES_PRODUCT_CATEGORIES.map((cat) => (
                        <SelectItem key={cat} value={cat}>
                          {cat}
                        </SelectItem>
                      ))}
                      {libraryProducts.some((p) => (p.category || "").toLowerCase().includes("manhole")) && (
                        <SelectItem value="Manholes">Manholes</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Select {activeCategory} Product</Label>
                  <Select
                    value={itemModalForm.selected_product_id || ""}
                    onValueChange={handlePickLibraryProduct}
                  >
                    <SelectTrigger className="h-8 text-xs bg-background">
                      <SelectValue placeholder={`Choose ${activeCategory} from catalog...`} />
                    </SelectTrigger>
                    <SelectContent>
                      {categoryProducts.length === 0 ? (
                        <SelectItem value="__none__" disabled>
                          No catalog presets — enter name below
                        </SelectItem>
                      ) : activeCategory === "Water Tank" ? (
                        (() => {
                          const standardTanks = categoryProducts.filter((p) => !p.specs?.isConfiguratorCustomTank);
                          const customTanks = categoryProducts.filter((p) => Boolean(p.specs?.isConfiguratorCustomTank));
                          return (
                            <>
                              {standardTanks.length > 0 && customTanks.length > 0 && (
                                <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground bg-muted/40">
                                  Standard Configurator Tanks
                                </div>
                              )}
                              {standardTanks.map((prod) => (
                                <SelectItem key={prod.id} value={prod.id} className="text-xs">
                                  {prod.name}
                                </SelectItem>
                              ))}
                              {customTanks.length > 0 && (
                                <>
                                  <div className="px-2 py-1 mt-1 text-[10px] font-bold uppercase tracking-wider text-primary bg-primary/10">
                                    Custom Tanks (Tank Configurator)
                                  </div>
                                  {customTanks.map((prod) => (
                                    <SelectItem key={prod.id} value={prod.id} className="text-xs">
                                      {prod.name}
                                    </SelectItem>
                                  ))}
                                </>
                              )}
                            </>
                          );
                        })()
                      ) : (
                        categoryProducts.map((prod) => (
                          <SelectItem key={prod.id} value={prod.id} className="text-xs">
                            {prod.name}
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                {scopeMode === "CUSTOM" ? "Custom Scope / Item Name *" : "Item / Product Name *"}
              </Label>
              <Input
                className="h-8 text-xs bg-background"
                placeholder={
                  scopeMode === "CUSTOM"
                    ? "Enter custom scope or service name..."
                    : `Enter ${activeCategory} name or customize selected product`
                }
                value={itemModalForm.item}
                onChange={e => setItemModalForm(prev => ({ ...prev, item: e.target.value }))}
              />
            </div>

            {/* Live Capacity & Unit Price Rate Engine (SHOWN ONLY FOR WATER TANK PRODUCTS) */}
            {isTankProduct && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-muted/20 p-2.5 rounded-sm border border-border">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Capacity (Litres)</Label>
                  <Input
                    type="number"
                    step="any"
                    placeholder="e.g. 10500"
                    className="h-8 text-xs bg-background font-mono font-semibold"
                    value={itemModalForm.capacity ? itemModalForm.capacity : ""}
                    onChange={e => {
                      const cap = Number(e.target.value) || 0;
                      const up = Number(itemModalForm.unit_price) || 0;
                      const autoRate = up > 0 ? Math.round(cap * up) : Number(itemModalForm.rate || 0);
                      const q = Number(itemModalForm.qty) || 1;
                      setItemModalForm(prev => {
                        const synced = prev.isTankAssembly
                          ? syncTankAssemblyFields(cap || 6000, autoRate, prev.assemblyPieces, undefined, prev.item)
                          : {};
                        return {
                          ...prev,
                          capacity: cap,
                          rate: autoRate,
                          production: q * autoRate,
                          ...synced,
                        };
                      });
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Rate per Litre (₹/L)</Label>
                  <Input
                    type="number"
                    step="any"
                    placeholder="e.g. 15"
                    className="h-8 text-xs bg-background font-mono font-semibold"
                    value={itemModalForm.unit_price ? itemModalForm.unit_price : ""}
                    onChange={e => {
                      const up = Number(e.target.value) || 0;
                      const cap = Number(itemModalForm.capacity) || 1;
                      const autoRate = Math.round(cap * up);
                      const q = Number(itemModalForm.qty) || 1;
                      setItemModalForm(prev => {
                        const synced = prev.isTankAssembly
                          ? syncTankAssemblyFields(cap, autoRate, prev.assemblyPieces, undefined, prev.item)
                          : {};
                        return {
                          ...prev,
                          unit_price: up,
                          rate: autoRate,
                          production: q * autoRate,
                          ...synced,
                        };
                      });
                    }}
                  />
                </div>
              </div>
              <div className="flex flex-col justify-center space-y-1 bg-background/50 p-2 rounded border border-border/50">
                <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">Auto Rate Calculation (Litres × ₹/L)</span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30 font-mono text-xs font-bold py-0.5">
                    {(Number(itemModalForm.capacity) || 0).toLocaleString("en-IN")} L × ₹{(Number(itemModalForm.unit_price) || 0).toLocaleString("en-IN")} = ₹{(Number(itemModalForm.rate) || 0).toLocaleString("en-IN")}
                  </Badge>
                </div>
              </div>
            </div>
            )}

            {/* Tank Multi-Piece Configurator Assembly Card (2-Piece < 15 KL, 6-Piece >= 15 KL) */}
            {isTankProduct && (() => {
              const capVal = Number(itemModalForm.capacity) || 6000;
              const activePieces =
                itemModalForm.assemblyPieces && itemModalForm.assemblyPieces.length > 0
                  ? itemModalForm.assemblyPieces
                  : buildTankAssemblyPieces(capVal, Number(itemModalForm.rate) || 0);
              const isSixPiece = activePieces.length === 6 || capVal >= 15000;
              const pieceCountLabel = isSixPiece ? "6-Piece Assembly" : "2-Piece Assembly";

              const handleUpdatePiece = (
                pIdx: number,
                patch: Partial<TankAssemblyPieceSpec>
              ) => {
                setItemModalForm((prev) => {
                  const basePieces =
                    prev.assemblyPieces && prev.assemblyPieces.length > 0
                      ? prev.assemblyPieces
                      : buildTankAssemblyPieces(Number(prev.capacity) || 6000, Number(prev.rate) || 0);
                  const nextPieces = basePieces.map((pc, idx) =>
                    idx === pIdx ? { ...pc, ...patch } : pc
                  );
                  const first = nextPieces[0];
                  const last = nextPieces[nextPieces.length - 1];
                  return {
                    ...prev,
                    assemblyPieces: nextPieces,
                    bodyPieceName: first?.name || prev.bodyPieceName,
                    bodyDimensions: first?.dimensions || prev.bodyDimensions,
                    bodyRatePercent: first?.sharePercent ?? prev.bodyRatePercent,
                    bodyRate: first?.rate ?? prev.bodyRate,
                    coverPieceName: last?.name || prev.coverPieceName,
                    coverDimensions: last?.dimensions || prev.coverDimensions,
                    coverRatePercent: last?.sharePercent ?? prev.coverRatePercent,
                    coverRate: last?.rate ?? prev.coverRate,
                  };
                });
              };

              return (
              <div className="rounded-md border-2 border-primary/30 bg-primary/5 p-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <PackageCheck className="h-4 w-4 text-primary" />
                    <span className="font-bold text-xs text-primary">
                      Precast Water Tank Configurator ({pieceCountLabel})
                    </span>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer select-none">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-primary text-primary focus:ring-primary"
                      checked={itemModalForm.splitTwoPiece ?? true}
                      onChange={(e) => setItemModalForm(prev => ({ ...prev, splitTwoPiece: e.target.checked }))}
                    />
                    <span>
                      {isSixPiece
                        ? "Split into 6 Separate Pieces in Sales Order (Base + PW-01..04 Walls + Coverslab)"
                        : "Split into 2 Separate Pieces in Sales Order (Base + Coverslab)"}
                    </span>
                  </label>
                </div>

                {itemModalForm.splitTwoPiece ? (() => {
                  const totalRateVal = Number(itemModalForm.rate) || 0;
                  const allocatedTotal = activePieces.reduce((s, pc) => s + (Number(pc.rate) || 0), 0);
                  const totalPct = Number(
                    activePieces.reduce((s, pc) => s + (Number(pc.sharePercent) || 0), 0).toFixed(2)
                  );
                  const remainingAmt = totalRateVal - allocatedTotal;
                  return (
                  <div className="space-y-2.5 pt-1">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {activePieces.map((pc, pIdx) => {
                        const isCover = pc.pieceCode === "COVER" || pc.pieceCode === "SS-02";
                        const isWall = pc.pieceCode.startsWith("PW-");
                        return (
                          <div key={`${pc.pieceCode}-${pIdx}`} className="bg-background rounded border border-border p-2.5 space-y-2 shadow-sm">
                            <div className="flex items-center justify-between">
                              <Badge
                                variant="outline"
                                className={
                                  isCover
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300 text-[10px] font-bold"
                                    : isWall
                                    ? "bg-slate-50 text-slate-700 border-slate-300 dark:bg-slate-900 dark:text-slate-300 text-[10px] font-bold"
                                    : "bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950 dark:text-blue-300 text-[10px] font-bold"
                                }
                              >
                                PIECE {pIdx + 1}: {pc.pieceCode}{Number(pc.sharePercent) > 0 ? ` (${pc.sharePercent}%)` : ""}
                              </Badge>
                              <span className={cn("font-mono text-xs font-bold", isCover ? "text-emerald-600 dark:text-emerald-400" : "text-primary")}>
                                ₹{(Number(pc.rate) || 0).toLocaleString("en-IN")} / Nos
                              </span>
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[10px] text-muted-foreground font-semibold">Element Name</Label>
                              <Input
                                className="h-7 text-xs bg-background font-medium"
                                value={pc.name}
                                placeholder={itemModalForm.item ? `${itemModalForm.item} - ${pc.pieceCode}` : pc.pieceCode}
                                onChange={e => handleUpdatePiece(pIdx, { name: e.target.value })}
                              />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <div className="space-y-1">
                                <Label className="text-[10px] text-muted-foreground font-semibold">Cost Share (%)</Label>
                                <Input
                                  type="number"
                                  step="any"
                                  placeholder="Enter %"
                                  className="h-7 text-xs bg-background font-mono"
                                  value={pc.sharePercent ? pc.sharePercent : ""}
                                  onChange={e => {
                                    const pct = Number(e.target.value) || 0;
                                    const totalR = Number(itemModalForm.rate) || 0;
                                    const newRate = totalR > 0 && pct > 0 ? Math.round(totalR * (pct / 100)) : 0;
                                    handleUpdatePiece(pIdx, { sharePercent: pct, rate: newRate });
                                  }}
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-[10px] text-muted-foreground font-semibold">Unit Rate (₹)</Label>
                                <Input
                                  type="number"
                                  step="any"
                                  placeholder="Enter ₹"
                                  className={cn("h-7 text-xs bg-background font-mono font-bold", isCover ? "text-emerald-600 dark:text-emerald-400" : "text-primary")}
                                  value={pc.rate ? pc.rate : ""}
                                  onChange={e => {
                                    const newRate = Number(e.target.value) || 0;
                                    const totalR = Number(itemModalForm.rate) || 0;
                                    const pct = totalR > 0 && newRate > 0 ? Number(((newRate / totalR) * 100).toFixed(2)) : 0;
                                    handleUpdatePiece(pIdx, { rate: newRate, sharePercent: pct });
                                  }}
                                />
                              </div>
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[10px] text-muted-foreground font-semibold">Dimensions / Specs</Label>
                              <Input
                                className="h-7 text-xs bg-background font-mono text-[11px]"
                                value={pc.dimensions}
                                placeholder={pc.type}
                                onChange={e => handleUpdatePiece(pIdx, { dimensions: e.target.value })}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-background/80 px-3 py-1.5 rounded border border-border text-[11px] font-mono">
                      <span className="text-muted-foreground">
                        Customer Piece Split: <strong className="text-foreground">₹{allocatedTotal.toLocaleString("en-IN")}</strong>
                        {totalRateVal > 0 && <> / ₹{totalRateVal.toLocaleString("en-IN")}</>}
                        {totalPct > 0 && <> ({totalPct}%)</>}
                      </span>
                      <div className="flex items-center gap-2">
                        {totalRateVal > 0 && remainingAmt > 0 && activePieces.length >= 2 && (
                          <button
                            type="button"
                            onClick={() => {
                              const lastIdx = activePieces.length - 1;
                              const existingLastRate = Number(activePieces[lastIdx]?.rate) || 0;
                              const nextLastRate = existingLastRate + remainingAmt;
                              const nextLastPct = Number(((nextLastRate / totalRateVal) * 100).toFixed(2));
                              handleUpdatePiece(lastIdx, {
                                rate: nextLastRate,
                                sharePercent: nextLastPct,
                              });
                            }}
                            className="text-[10.5px] font-sans font-semibold px-2 py-0.5 rounded bg-primary/10 text-primary hover:bg-primary/20 transition-colors cursor-pointer"
                          >
                            Fill Balance on Last Piece
                          </button>
                        )}
                        {totalRateVal > 0 && (
                          <span
                            className={
                              remainingAmt === 0
                                ? "text-emerald-600 font-semibold"
                                : "text-amber-600 font-semibold"
                            }
                          >
                            {remainingAmt === 0
                              ? "Matched"
                              : remainingAmt > 0
                              ? `₹${remainingAmt.toLocaleString("en-IN")} unallocated`
                              : `₹${Math.abs(remainingAmt).toLocaleString("en-IN")} over rate`}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  );
                })() : (
                  <div className="text-xs text-muted-foreground italic bg-background/60 p-2 rounded border border-border/60">
                    Tank will be added as a single combined assembly line item (Total Rate: ₹{(Number(itemModalForm.rate) || 0).toLocaleString("en-IN")}).
                  </div>
                )}
              </div>
              );
            })()}

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Order Type</Label>
                <Select
                  value={itemModalForm.order_type}
                  onValueChange={(v) => setItemModalForm({ ...itemModalForm, order_type: v })}
                >
                  <SelectTrigger className="h-8 text-xs bg-background"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Inclusive">Inclusive</SelectItem>
                    <SelectItem value="Exclusive">Exclusive</SelectItem>
                    <SelectItem value="Supply Only">Supply Only</SelectItem>
                    <SelectItem value="Supply & Erection">Supply & Erection</SelectItem>
                    <SelectItem value="Standard">Standard</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">UOM</Label>
                <Select
                  value={itemModalForm.uom}
                  onValueChange={(v) => setItemModalForm({ ...itemModalForm, uom: v })}
                >
                  <SelectTrigger className="h-8 text-xs bg-background"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Nos">Nos</SelectItem>
                    <SelectItem value="Mtr">Mtr</SelectItem>
                    <SelectItem value="Sqm">Sqm</SelectItem>
                    <SelectItem value="Cum">Cum</SelectItem>
                    <SelectItem value="Litres">Litres</SelectItem>
                    <SelectItem value="KL">KL</SelectItem>
                    <SelectItem value="Ton">Ton</SelectItem>
                    <SelectItem value="Kgs">Kgs</SelectItem>
                    <SelectItem value="Bags">Bags</SelectItem>
                    <SelectItem value="Set">Set</SelectItem>
                    <SelectItem value="Lot">Lot</SelectItem>
                    <SelectItem value="Sqft">Sqft</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Quantity</Label>
                <Input
                  type="number"
                  className="h-8 text-xs bg-background font-mono"
                  value={itemModalForm.qty}
                  onChange={e => {
                    const q = Number(e.target.value);
                    setItemModalForm(prev => ({
                      ...prev,
                      qty: q,
                      production: q * Number(prev.rate || 0)
                    }));
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Rate (₹)</Label>
                <Input
                  type="number"
                  step="any"
                  className="h-8 text-xs bg-background font-mono font-bold text-primary"
                  value={itemModalForm.rate || ""}
                  onChange={e => {
                    const r = Number(e.target.value);
                    const cap = Number(itemModalForm.capacity) || 1;
                    const up = isTankProduct && cap > 0 ? Number((r / cap).toFixed(2)) : 0;
                    const q = Number(itemModalForm.qty) || 1;
                    setItemModalForm(prev => {
                      const synced = prev.isTankAssembly
                        ? syncTankAssemblyFields(cap, r, prev.assemblyPieces, undefined, prev.item)
                        : {};
                      return {
                        ...prev,
                        rate: r,
                        unit_price: prev.isTankAssembly ? up : 0,
                        production: q * r,
                        ...synced,
                      };
                    });
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">SGST (%)</Label>
                <Input
                  type="number"
                  className="h-8 text-xs bg-background font-mono"
                  value={itemModalForm.sgst}
                  onChange={e => setItemModalForm({ ...itemModalForm, sgst: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">CGST (%)</Label>
                <Input
                  type="number"
                  className="h-8 text-xs bg-background font-mono"
                  value={itemModalForm.cgst}
                  onChange={e => setItemModalForm({ ...itemModalForm, cgst: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">IGST (%)</Label>
                <Input
                  type="number"
                  className="h-8 text-xs bg-background font-mono"
                  value={itemModalForm.igst}
                  onChange={e => setItemModalForm({ ...itemModalForm, igst: Number(e.target.value) })}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-1 border-t border-border">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Production Breakup (₹)</Label>
                <Input
                  type="number"
                  className="h-8 text-xs bg-background font-mono"
                  value={itemModalForm.production}
                  onChange={e => setItemModalForm({ ...itemModalForm, production: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Supply Breakup (₹)</Label>
                <Input
                  type="number"
                  className="h-8 text-xs bg-background font-mono"
                  value={itemModalForm.supply}
                  onChange={e => setItemModalForm({ ...itemModalForm, supply: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Erection Breakup (₹)</Label>
                <Input
                  type="number"
                  className="h-8 text-xs bg-background font-mono"
                  value={itemModalForm.erection}
                  onChange={e => setItemModalForm({ ...itemModalForm, erection: Number(e.target.value) })}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Sub-Description / Scope</Label>
              <Input
                className="h-8 text-xs bg-background"
                value={itemModalForm.desc || ""}
                onChange={e => setItemModalForm({ ...itemModalForm, desc: e.target.value })}
              />
            </div>
          </div>
            );
          })()}

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setItemModalOpen(false)}>Cancel</Button>
            <Button size="sm" className="bg-primary text-primary-foreground font-semibold" onClick={handleSaveItemModal}>
              {editingItemIdx !== null ? "Update Item" : "Add Item"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 2. SALES ORDER: ADD / EDIT PRODUCT MODAL */}
      <Dialog open={elementModalOpen} onOpenChange={setElementModalOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2">
              <Layers className="h-4 w-4 text-primary" />
              {editingElementIdx !== null ? "Edit Product Detail" : "Add Product Detail"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            {/* Catalog Selector */}
            <div className="space-y-1.5 bg-muted/20 p-2.5 rounded-sm border border-border">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-foreground">Select from Configurator Catalog</Label>
                <Badge variant="outline" className="text-[10px] bg-primary/10 text-primary border-primary/30 font-medium">
                  {libraryProducts.filter(p => p.category === "Tanks" || p.category === "Water Tanks").length} Water Tanks | {libraryProducts.filter(p => p.category !== "Tanks" && p.category !== "Water Tanks").length} Other Configurator
                </Badge>
              </div>
              <Select
                value={elementModalForm.product_id ? (libraryProducts.find(p => p.id === elementModalForm.product_id || p.code === elementModalForm.product_id)?.id || "") : ""}
                onValueChange={(prodId) => {
                  const match = libraryProducts.find(p => p.id === prodId);
                  if (match) {
                    const { capacity, unitRate, calculatedTotalRate } = parseCapacityAndRateFromProduct(match);
                    const isTank =
                      match.category === "Tanks" ||
                      match.category === "Water Tanks" ||
                      match.name.toLowerCase().includes("tank");

                    const synced = isTank
                      ? syncTankAssemblyFields(capacity, calculatedTotalRate, undefined, match.element_payload, match.name)
                      : {
                          assemblyPieces: [],
                          bodyPieceName: "",
                          bodyDimensions: "",
                          bodyRate: 0,
                          coverPieceName: "",
                          coverDimensions: "",
                          coverRate: 0,
                        };

                    setElementModalForm(prev => ({
                      ...prev,
                      product_id: match.code || match.id,
                      product_type: isTank ? "Tanks" : match.category || "Precast Element",
                      product_name: match.name,
                      product_rate: isTank ? unitRate : Number(match.price || match.default_rate || 0),
                      capacity_qty: isTank ? capacity : 1,
                      dimensions: match.dimensions || match.specs?.dimensions || "",
                      uom: match.unit || "Nos",
                      rate: calculatedTotalRate,
                      total: calculatedTotalRate,
                      isTankAssembly: isTank,
                      splitTwoPiece: isTank,
                      ...synced,
                    }));
                  }
                }}
              >
                <SelectTrigger className="h-8 text-xs bg-background">
                  <SelectValue placeholder="-- Choose from Configurator Products --" />
                </SelectTrigger>
                <SelectContent className="max-h-[300px] overflow-y-auto">
                  {libraryProducts.some(p => (p.category === "Tanks" || p.category === "Water Tanks") && !p.specs?.isConfiguratorCustomTank) && (
                    <div className="px-2 py-1 text-[11px] font-bold text-primary flex items-center gap-1.5 uppercase tracking-wider bg-primary/10 rounded-sm mb-1">
                      <span>Water Tanks (Configurator: &lt;15 KL 2-Piece | ≥15 KL 6-Piece)</span>
                    </div>
                  )}
                  {libraryProducts
                    .filter(p => (p.category === "Tanks" || p.category === "Water Tanks") && !p.specs?.isConfiguratorCustomTank)
                    .map(prod => {
                      const { capacity, unitRate, calculatedTotalRate } = parseCapacityAndRateFromProduct(prod);
                      return (
                        <SelectItem key={prod.id} value={prod.id} className="text-xs">
                          <div className="flex items-center justify-between w-full gap-3">
                            <span className="font-semibold text-foreground">{prod.name}</span>
                            <span className="font-mono text-muted-foreground text-[11px]">
                              {capacity > 1 ? `${(capacity / 1000).toFixed(capacity % 1000 === 0 ? 0 : 1)} KL @ ₹${unitRate}/L = ` : ""}
                              <strong className="text-primary font-bold">₹{calculatedTotalRate.toLocaleString("en-IN")}</strong>
                            </span>
                          </div>
                        </SelectItem>
                      );
                    })}

                  {libraryProducts.some(p => (p.category === "Tanks" || p.category === "Water Tanks") && Boolean(p.specs?.isConfiguratorCustomTank)) && (
                    <div className="px-2 py-1 text-[11px] font-bold text-primary flex items-center gap-1.5 uppercase tracking-wider bg-primary/10 rounded-sm my-1">
                      <span>Custom Tanks (Tank Configurator)</span>
                    </div>
                  )}
                  {libraryProducts
                    .filter(p => (p.category === "Tanks" || p.category === "Water Tanks") && Boolean(p.specs?.isConfiguratorCustomTank))
                    .map(prod => {
                      const { capacity, unitRate, calculatedTotalRate } = parseCapacityAndRateFromProduct(prod);
                      return (
                        <SelectItem key={prod.id} value={prod.id} className="text-xs">
                          <div className="flex items-center justify-between w-full gap-3">
                            <span className="font-semibold text-foreground">{prod.name}</span>
                            <span className="font-mono text-muted-foreground text-[11px]">
                              {capacity > 1 ? `${(capacity / 1000).toFixed(capacity % 1000 === 0 ? 0 : 1)} KL @ ₹${unitRate}/L = ` : ""}
                              <strong className="text-primary font-bold">₹{calculatedTotalRate.toLocaleString("en-IN")}</strong>
                            </span>
                          </div>
                        </SelectItem>
                      );
                    })}

                  {libraryProducts.some(p => p.category !== "Tanks" && p.category !== "Water Tanks") && (
                    <div className="px-2 py-1 text-[11px] font-bold text-muted-foreground flex items-center gap-1.5 uppercase tracking-wider bg-muted/60 rounded-sm my-1">
                      <span>Other Configurator Products</span>
                    </div>
                  )}
                  {libraryProducts
                    .filter(p => p.category !== "Tanks" && p.category !== "Water Tanks")
                    .map(prod => {
                      const { calculatedTotalRate } = parseCapacityAndRateFromProduct(prod);
                      return (
                        <SelectItem key={prod.id} value={prod.id} className="text-xs">
                          <div className="flex items-center justify-between w-full gap-3">
                            <span className="font-medium">{prod.name} ({prod.category})</span>
                            <span className="font-mono text-muted-foreground text-[11px]">
                              <strong className="text-primary font-bold">₹{calculatedTotalRate.toLocaleString("en-IN")}</strong>
                            </span>
                          </div>
                        </SelectItem>
                      );
                    })}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Product Type</Label>
                <Select
                  value={elementModalForm.product_type}
                  onValueChange={(v) => setElementModalForm({ ...elementModalForm, product_type: v })}
                >
                  <SelectTrigger className="h-8 text-xs bg-background"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Tanks">Tanks</SelectItem>
                    <SelectItem value="Cover Slabs">Cover Slabs</SelectItem>
                    <SelectItem value="Drains">Drains</SelectItem>
                    <SelectItem value="Compound Wall">Compound Wall</SelectItem>
                    <SelectItem value="Manholes">Manholes</SelectItem>
                    <SelectItem value="Modular Rooms">Modular Rooms</SelectItem>
                    <SelectItem value="Precast Slab">Precast Slab</SelectItem>
                    <SelectItem value="Beam / Column">Beam / Column</SelectItem>
                    <SelectItem value="Other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Product ID (Auto)</Label>
                <Input
                  readOnly
                  className="h-8 text-xs bg-muted/40 font-mono font-bold text-foreground cursor-not-allowed border-border/80 select-none"
                  value={elementModalForm.product_id}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Product Name *</Label>
              <Input
                className="h-8 text-xs bg-background"
                value={elementModalForm.product_name}
                onChange={e => setElementModalForm({ ...elementModalForm, product_name: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Product Rate (₹/unit)</Label>
                <Input
                  type="number"
                  step="any"
                  className="h-8 text-xs bg-background font-mono"
                  value={elementModalForm.product_rate || ""}
                  onChange={e => {
                    const pr = Number(e.target.value);
                    const cap = Number(elementModalForm.capacity_qty) || 1;
                    const autoRate = Math.round(cap * pr);
                    setElementModalForm(prev => ({
                      ...prev,
                      product_rate: pr,
                      rate: autoRate,
                      total: autoRate
                    }));
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Capacity / Qty</Label>
                <Input
                  type="number"
                  step="any"
                  className="h-8 text-xs bg-background font-mono"
                  value={elementModalForm.capacity_qty || ""}
                  onChange={e => {
                    const q = Number(e.target.value);
                    const pr = Number(elementModalForm.product_rate) || 0;
                    const autoRate = pr > 0 ? Math.round(q * pr) : (q * Number(elementModalForm.rate || 0));
                    setElementModalForm(prev => {
                      const synced = prev.isTankAssembly
                        ? syncTankAssemblyFields(q || 6000, pr > 0 ? autoRate : prev.rate, prev.assemblyPieces, undefined, prev.product_name)
                        : {};
                      return {
                        ...prev,
                        capacity_qty: q,
                        rate: pr > 0 ? autoRate : prev.rate,
                        total: autoRate,
                        ...synced,
                      };
                    });
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Dimensions</Label>
                <Input
                  className="h-8 text-xs bg-background font-mono"
                  value={elementModalForm.dimensions}
                  onChange={e => setElementModalForm({ ...elementModalForm, dimensions: e.target.value })}
                />
              </div>
            </div>

            {/* Formula badge */}
            <div className="flex items-center gap-2 pt-0.5">
              <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Calculated Rate:</span>
              <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30 font-mono text-xs font-bold py-0.5">
                {(Number(elementModalForm.capacity_qty) || 1).toLocaleString("en-IN")} × ₹{(Number(elementModalForm.product_rate) || 0).toLocaleString("en-IN")} = ₹{(Number(elementModalForm.rate) || 0).toLocaleString("en-IN")}
              </Badge>
            </div>

            {/* Tank Multi-Piece Assembly Preview for Product Details (2-Piece < 15 KL, 6-Piece >= 15 KL) */}
            {elementModalForm.isTankAssembly && (() => {
              const capVal = Number(elementModalForm.capacity_qty) || 6000;
              const activeElemPieces =
                elementModalForm.assemblyPieces && elementModalForm.assemblyPieces.length > 0
                  ? elementModalForm.assemblyPieces
                  : buildTankAssemblyPieces(capVal, Number(elementModalForm.rate) || 0);
              const isSixPiece = activeElemPieces.length === 6 || capVal >= 15000;
              return (
              <div className="rounded-md border-2 border-primary/30 bg-primary/5 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <PackageCheck className="h-4 w-4 text-primary" />
                    <span className="font-bold text-xs text-primary">
                      Precast Water Tank - {isSixPiece ? "6-Piece" : "2-Piece"} Assembly Configurator
                    </span>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer select-none">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-primary text-primary focus:ring-primary"
                      checked={elementModalForm.splitTwoPiece ?? true}
                      onChange={(e) => setElementModalForm(prev => ({ ...prev, splitTwoPiece: e.target.checked }))}
                    />
                    <span>Split into {activeElemPieces.length} Elements</span>
                  </label>
                </div>

                {elementModalForm.splitTwoPiece && (() => {
                  const totalElemRate = Number(elementModalForm.rate) || 0;
                  const allocatedElem = activeElemPieces.reduce((s, pc) => s + (Number(pc.rate) || 0), 0);
                  const remainingElem = totalElemRate - allocatedElem;
                  return (
                  <div className="space-y-2 pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {activeElemPieces.map((pc, pIdx) => {
                        const isCover = pc.pieceCode === "COVER" || pc.pieceCode === "SS-02";
                        return (
                          <div key={`${pc.pieceCode}-${pIdx}`} className="bg-background rounded border p-2 space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className={cn("font-bold text-[10px]", isCover ? "text-emerald-600" : "text-blue-600")}>
                                PIECE {pIdx + 1}: {pc.pieceCode}{Number(pc.sharePercent) > 0 ? ` (${pc.sharePercent}%)` : ""}
                              </span>
                              <span className={cn("font-mono font-bold", isCover ? "text-emerald-600" : "text-primary")}>
                                ₹{(Number(pc.rate) || 0).toLocaleString("en-IN")}
                              </span>
                            </div>
                            <div className="text-[11px] text-foreground font-medium">{pc.name}</div>
                            <div className="grid grid-cols-2 gap-1.5">
                              <Input
                                type="number"
                                step="any"
                                placeholder="Cost Share %"
                                className="h-6 text-[11px] bg-background font-mono"
                                value={pc.sharePercent ? pc.sharePercent : ""}
                                onChange={e => {
                                  const pct = Number(e.target.value) || 0;
                                  const totalR = Number(elementModalForm.rate) || 0;
                                  const newRate = totalR > 0 && pct > 0 ? Math.round(totalR * (pct / 100)) : 0;
                                  setElementModalForm(prev => {
                                    const list =
                                      prev.assemblyPieces && prev.assemblyPieces.length > 0
                                        ? prev.assemblyPieces
                                        : buildTankAssemblyPieces(capVal, totalR);
                                    const next = list.map((itPc, idx) =>
                                      idx === pIdx ? { ...itPc, sharePercent: pct, rate: newRate } : itPc
                                    );
                                    return { ...prev, assemblyPieces: next };
                                  });
                                }}
                              />
                              <Input
                                type="number"
                                step="any"
                                placeholder="Rate ₹"
                                className="h-6 text-[11px] bg-background font-mono font-bold"
                                value={pc.rate ? pc.rate : ""}
                                onChange={e => {
                                  const newRate = Number(e.target.value) || 0;
                                  const totalR = Number(elementModalForm.rate) || 0;
                                  const pct = totalR > 0 && newRate > 0 ? Number(((newRate / totalR) * 100).toFixed(2)) : 0;
                                  setElementModalForm(prev => {
                                    const list =
                                      prev.assemblyPieces && prev.assemblyPieces.length > 0
                                        ? prev.assemblyPieces
                                        : buildTankAssemblyPieces(capVal, totalR);
                                    const next = list.map((itPc, idx) =>
                                      idx === pIdx ? { ...itPc, rate: newRate, sharePercent: pct } : itPc
                                    );
                                    return { ...prev, assemblyPieces: next };
                                  });
                                }}
                              />
                            </div>
                            <div className="text-[10px] font-mono text-muted-foreground">{pc.dimensions}</div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-background/80 px-2.5 py-1 rounded border border-border text-[11px] font-mono">
                      <span className="text-muted-foreground">
                        Customer Split: <strong className="text-foreground">₹{allocatedElem.toLocaleString("en-IN")}</strong>
                        {totalElemRate > 0 && <> / ₹{totalElemRate.toLocaleString("en-IN")}</>}
                      </span>
                      {totalElemRate > 0 && remainingElem > 0 && activeElemPieces.length >= 2 && (
                        <button
                          type="button"
                          onClick={() => {
                            const lastIdx = activeElemPieces.length - 1;
                            const nextLastRate = (Number(activeElemPieces[lastIdx]?.rate) || 0) + remainingElem;
                            const nextLastPct = Number(((nextLastRate / totalElemRate) * 100).toFixed(2));
                            setElementModalForm(prev => {
                              const list =
                                prev.assemblyPieces && prev.assemblyPieces.length > 0
                                  ? prev.assemblyPieces
                                  : buildTankAssemblyPieces(capVal, totalElemRate);
                              const next = list.map((itPc, idx) =>
                                idx === lastIdx ? { ...itPc, rate: nextLastRate, sharePercent: nextLastPct } : itPc
                              );
                              return { ...prev, assemblyPieces: next };
                            });
                          }}
                          className="text-[10.5px] font-sans font-semibold px-2 py-0.5 rounded bg-primary/10 text-primary hover:bg-primary/20 transition-colors cursor-pointer"
                        >
                          Fill Balance on Last Piece
                        </button>
                      )}
                    </div>
                  </div>
                  );
                })()}
              </div>
              );
            })()}

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">UOM</Label>
                <Input
                  className="h-8 text-xs bg-background"
                  value={elementModalForm.uom}
                  onChange={e => setElementModalForm({ ...elementModalForm, uom: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Rate (₹)</Label>
                <Input
                  type="number"
                  step="any"
                  className="h-8 text-xs bg-background font-mono font-bold text-primary"
                  value={elementModalForm.rate || ""}
                  onChange={e => {
                    const r = Number(e.target.value);
                    const cap = Number(elementModalForm.capacity_qty) || 1;
                    const pr = cap > 0 ? Number((r / cap).toFixed(2)) : 0;
                    setElementModalForm(prev => {
                      const synced = prev.isTankAssembly
                        ? syncTankAssemblyFields(cap, r, prev.assemblyPieces, undefined, prev.product_name)
                        : {};
                      return {
                        ...prev,
                        rate: r,
                        product_rate: pr > 0 ? pr : prev.product_rate,
                        total: r,
                        ...synced,
                      };
                    });
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Total Amount (₹)</Label>
                <Input
                  type="number"
                  step="any"
                  className="h-8 text-xs bg-background font-mono font-bold"
                  value={elementModalForm.total || ""}
                  onChange={e => setElementModalForm({ ...elementModalForm, total: Number(e.target.value) })}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Delivery Date</Label>
                <Input
                  type="date"
                  className="h-8 text-xs bg-background"
                  value={elementModalForm.delivery_date}
                  onChange={e => setElementModalForm({ ...elementModalForm, delivery_date: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Payment Exp Date</Label>
                <Input
                  type="date"
                  className="h-8 text-xs bg-background"
                  value={elementModalForm.payment_exp_date}
                  onChange={e => setElementModalForm({ ...elementModalForm, payment_exp_date: e.target.value })}
                />
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setElementModalOpen(false)}>Cancel</Button>
            <Button size="sm" className="bg-primary text-primary-foreground font-semibold" onClick={handleSaveElementModal}>
              {editingElementIdx !== null ? "Update Product" : "Save Product"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 3. PARTY MASTER (ADD / EDIT CLIENT WITH MULTIPLE ADDRESSES & CONTACTS) */}
      <PartyMasterDialog
        open={partyMasterOpen}
        onOpenChange={setPartyMasterOpen}
        initialData={editingPartyData}
        mode={partyMasterMode}
        onSave={handleSavePartyMaster}
      />

      {/* 5. Address Detail Info Modal */}
      <Dialog open={addrModalOpen} onOpenChange={setAddrModalOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm font-bold text-slate-700 dark:text-slate-300">
              <Info className="h-4 w-4 text-primary" /> Detail Info
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-slate-600 dark:text-slate-400 bg-muted/25 p-4 border rounded-sm font-medium leading-relaxed mt-2">
            {addrDetail || "No info provided"}
          </p>
          <DialogFooter className="pt-2">
            <Button size="sm" onClick={() => setAddrModalOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 6. PRINT PREVIEW DIALOG MODAL */}
      <Dialog open={previewModalOpen} onOpenChange={setPreviewModalOpen}>
        <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto p-4 bg-slate-900 border border-slate-700 text-slate-100">
          <DialogHeader className="no-print pb-2 border-b border-slate-800">
            <DialogTitle className="flex items-center justify-between text-base text-slate-100">
              <span className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-blue-400" /> Sales Order Preview
              </span>
              <Button size="sm" onClick={handlePrintDocument} className="bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5 mr-6">
                <Printer className="h-4 w-4" /> Print Document
              </Button>
            </DialogTitle>
          </DialogHeader>

          {/* Clean White A4 Paper Sheet */}
          <div className="bg-slate-950 p-2 sm:p-4 rounded-lg flex justify-center overflow-x-auto">
            <div
              id="sales-order-print-sheet"
              className="w-full max-w-[720px] bg-white text-black select-text shadow-2xl p-6"
              style={{
                fontFamily: 'Arial, "Helvetica Neue", Helvetica, sans-serif',
                fontSize: "10.5px",
                lineHeight: "1.3",
                color: "#000000",
                backgroundColor: "#ffffff",
                minHeight: "960px"
              }}
            >
              {/* 1. Header: Logo, Company Info, Contact/PAN/GSTIN */}
              <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "8px" }}>
                <tbody>
                  <tr>
                    <td style={{ width: "25%", verticalAlign: "top", padding: 0 }}>
                      <img
                        src={logoUrl}
                        alt="VME Precast"
                        style={{ maxHeight: "52px", width: "auto" }}
                      />
                    </td>
                    <td style={{ width: "45%", verticalAlign: "top", padding: "0 8px", lineHeight: "1.35" }}>
                      <div style={{ fontWeight: "bold", fontSize: "12.5px" }}>VME Precast Products</div>
                      <div>No 114, Shop No 5</div>
                      <div>TS Krishna Nagar, Mugappair East,</div>
                      <div>Chennai - 600037</div>
                      <div>Tamil Nadu</div>
                    </td>
                    <td style={{ width: "30%", verticalAlign: "top", padding: 0, lineHeight: "1.4" }}>
                      <div>Contact Number :</div>
                      <div style={{ height: "14px" }}></div>
                      <div>Pan No : AATFV6546M</div>
                      <div>GSTIN : 33AATFV6546M1ZB</div>
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* 2. Main Continuous Bordered Box */}
              <div style={{ width: "100%", border: "1.5px solid #000", boxSizing: "border-box" }}>
                {/* Title Banner */}
                <div style={{ textAlign: "center", fontWeight: "bold", fontSize: "13.5px", letterSpacing: "0.5px", padding: "5px", borderBottom: "1px solid #000", textTransform: "uppercase" }}>
                  SALES ORDER
                </div>

                {/* Top Order Info (6 columns: 12% / 21% / 14% / 19% / 17% / 17%) */}
                <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: "10.5px" }}>
                  <colgroup>
                    <col style={{ width: "12%" }} />
                    <col style={{ width: "21%" }} />
                    <col style={{ width: "14%" }} />
                    <col style={{ width: "19%" }} />
                    <col style={{ width: "17%" }} />
                    <col style={{ width: "17%" }} />
                  </colgroup>
                  <tbody>
                    <tr>
                      <td style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Order No</td>
                      <td style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{selectedPrintOrder?.wo_number || "93"}</td>
                      <td style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Order Date</td>
                      <td style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{formatDateNumericDMY(selectedPrintOrder?.valid_from || selectedPrintOrder?.orderDate || selectedPrintOrder?.wo_date)}</td>
                      <td style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Vendor Ref No</td>
                      <td style={{ fontWeight: "bold", padding: "3px 5px", borderBottom: "1px solid #000" }}>{selectedPrintOrder?.ref_no || selectedPrintOrder?.work_order_no || selectedPrintOrder?.quotation_no || "800732"}</td>
                    </tr>
                    <tr>
                      <td style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Cost Centre</td>
                      <td colSpan={4} style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>
                        {selectedPrintOrder?.project?.project_name || selectedPrintOrder?.cost_centre_name || "Special Products"}
                      </td>
                      <td style={{ padding: "3px 5px", borderBottom: "1px solid #000" }}>&nbsp;</td>
                    </tr>
                  </tbody>
                </table>

                {/* Vendor & Place of Supply / Work (50%/50% split with 14%/36%/14%/36% equal column alignment) */}
                <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: "10.5px" }}>
                  <colgroup>
                    <col style={{ width: "14%" }} />
                    <col style={{ width: "36%" }} />
                    <col style={{ width: "14%" }} />
                    <col style={{ width: "36%" }} />
                  </colgroup>
                  <tbody>
                    <tr>
                      <td colSpan={2} style={{ width: "50%", textAlign: "center", fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Vendor</td>
                      <td colSpan={2} style={{ width: "50%", textAlign: "center", fontWeight: "bold", padding: "3px 5px", borderBottom: "1px solid #000" }}>Place of Supply/Work</td>
                    </tr>
                    <tr style={{ verticalAlign: "top" }}>
                      <td colSpan={2} style={{ width: "50%", padding: "4px 6px", borderRight: "1px solid #000", borderBottom: "1px solid #000", lineHeight: "1.35", height: "85px" }}>
                        <div style={{ fontWeight: "bold" }}>{selectedPrintOrder?.party?.name || selectedPrintOrder?.contractor?.company_name || selectedPrintOrder?.contractor?.name || "Sri balaji casting pvt ltd"}</div>
                        <div style={{ whiteSpace: "pre-line" }}>{selectedPrintOrder?.party?.address || selectedPrintOrder?.billing_address || "No.106, Jaganathapuram-II Group,\nAthipedu Village Ponneri taluk,\nTiruvallur\nTamil Nadu\nIndia - 600067"}</div>
                      </td>
                      <td colSpan={2} style={{ width: "50%", padding: "4px 6px", borderBottom: "1px solid #000", lineHeight: "1.35", height: "85px" }}>
                        <div style={{ fontWeight: "bold" }}>{selectedPrintOrder?.party?.name || selectedPrintOrder?.contractor?.company_name || selectedPrintOrder?.company || "Sri balaji casting pvt ltd"}</div>
                        <div style={{ whiteSpace: "pre-line" }}>{selectedPrintOrder?.delivery_address || selectedPrintOrder?.party?.address || "No.106, Jaganathapuram-II Group,\nAthipedu Village Ponneri taluk,\nTiruvallur\nTamil Nadu\nIndia - 600067"}</div>
                      </td>
                    </tr>
                    <tr>
                      <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Contact Person</td>
                      <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{selectedPrintOrder?.party?.contactPerson || selectedPrintOrder?.billing_contact || ""}</td>
                      <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Contact Person</td>
                      <td style={{ padding: "3px 5px", borderBottom: "1px solid #000" }}>{selectedPrintOrder?.delivery_contact || selectedPrintOrder?.party?.contactPerson || ""}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Contact No</td>
                      <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{selectedPrintOrder?.party?.mobile || ""}</td>
                      <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Contact No</td>
                      <td style={{ padding: "3px 5px", borderBottom: "1px solid #000" }}>{selectedPrintOrder?.delivery_contact_mobile || selectedPrintOrder?.party?.mobile || ""}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Email ID</td>
                      <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{selectedPrintOrder?.party?.email || ""}</td>
                      <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Email ID</td>
                      <td style={{ padding: "3px 5px", borderBottom: "1px solid #000" }}>{selectedPrintOrder?.party?.email || ""}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>GSTIN</td>
                      <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{selectedPrintOrder?.party?.gst || selectedPrintOrder?.contractor?.gst || "33AABCS4985J1Z1"}</td>
                      <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>GSTIN</td>
                      <td style={{ padding: "3px 5px", borderBottom: "1px solid #000" }}>{selectedPrintOrder?.party?.gst || selectedPrintOrder?.contractor?.gst || "33AABCS4985J1Z1"}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Pan Number</td>
                      <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{selectedPrintOrder?.party?.pan || selectedPrintOrder?.contractor?.pan || "AABCS4985J"}</td>
                      <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Pan Number</td>
                      <td style={{ padding: "3px 5px", borderBottom: "1px solid #000" }}>{selectedPrintOrder?.party?.pan || selectedPrintOrder?.contractor?.pan || "AABCS4985J"}</td>
                    </tr>
                    <tr>
                      <td style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Payment Terms</td>
                      <td style={{ padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{selectedPrintOrder?.payment_terms || ""}</td>
                      <td style={{ fontWeight: "bold", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Delivery Terms</td>
                      <td style={{ padding: "3px 5px", borderBottom: "1px solid #000" }}>{selectedPrintOrder?.delivery_terms || ""}</td>
                    </tr>
                  </tbody>
                </table>

                {/* 3. Items Table */}
                <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: "10.5px" }}>
                  <colgroup>
                    <col style={{ width: "5.5%" }} />
                    <col style={{ width: "44.5%" }} />
                    <col style={{ width: "13%" }} />
                    <col style={{ width: "7.5%" }} />
                    <col style={{ width: "6.5%" }} />
                    <col style={{ width: "11%" }} />
                    <col style={{ width: "12%" }} />
                  </colgroup>
                  <tbody>
                    {/* Items Header */}
                    <tr style={{ backgroundColor: "#b8dcf2", fontWeight: "bold", textAlign: "center" }}>
                      <td style={{ padding: "4px 2px", borderRight: "1px solid #000", borderBottom: "1px solid #000", backgroundColor: "#b8dcf2" }}>SNo</td>
                      <td style={{ padding: "4px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000", textAlign: "center", backgroundColor: "#b8dcf2" }}>Description</td>
                      <td style={{ padding: "4px 2px", borderRight: "1px solid #000", borderBottom: "1px solid #000", backgroundColor: "#b8dcf2" }}>HSN Code</td>
                      <td style={{ padding: "4px 2px", borderRight: "1px solid #000", borderBottom: "1px solid #000", backgroundColor: "#b8dcf2" }}>UOM</td>
                      <td style={{ padding: "4px 2px", borderRight: "1px solid #000", borderBottom: "1px solid #000", textAlign: "right", backgroundColor: "#b8dcf2" }}>Qty</td>
                      <td style={{ padding: "4px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000", textAlign: "right", backgroundColor: "#b8dcf2" }}>Rate</td>
                      <td style={{ padding: "4px 4px", borderBottom: "1px solid #000", textAlign: "right", backgroundColor: "#b8dcf2" }}>Amount</td>
                    </tr>

                    {/* Items Rows */}
                    {printItemsList.map((line: any, idx: number) => {
                      const itemDesc =
                        line.description ||
                        (line.work_type_name && line.work_type_name !== "Sales/Services of Finished Goods" ? line.work_type_name : "");
                      return (
                      <Fragment key={line.id || idx}>
                        <tr>
                          <td style={{ textAlign: "center", verticalAlign: "top", padding: "3px 2px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{idx + 1}</td>
                          <td style={{ verticalAlign: "top", padding: "3px 5px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{itemDesc}</td>
                          <td style={{ textAlign: "center", verticalAlign: "top", padding: "3px 2px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{line.hsn_code || "68109100"}</td>
                          <td style={{ textAlign: "center", verticalAlign: "top", padding: "3px 2px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{line.uom || "Nos"}</td>
                          <td style={{ textAlign: "right", verticalAlign: "top", padding: "3px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{line.qty}</td>
                          <td style={{ textAlign: "right", verticalAlign: "top", padding: "3px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>{Number(line.rate || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          <td style={{ textAlign: "right", verticalAlign: "top", padding: "3px 4px", borderBottom: "1px solid #000" }}>{Number(line.amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 0 })}</td>
                        </tr>
                      </Fragment>
                      );
                    })}

                    {/* Sub Total and Tax Summary */}
                    <tr>
                      <td colSpan={5} style={{ borderRight: "1px solid #000", borderBottom: "1px solid #000" }}></td>
                      <td style={{ textAlign: "right", padding: "3px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>Sub Total</td>
                      <td style={{ textAlign: "right", padding: "3px 4px", borderBottom: "1px solid #000" }}>{printTotals.subtotal.toLocaleString("en-IN", { minimumFractionDigits: 0 })}</td>
                    </tr>
                    <tr>
                      <td colSpan={5} style={{ borderRight: "1px solid #000", borderBottom: "1px solid #000" }}></td>
                      <td style={{ textAlign: "right", padding: "3px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>SGST {printTotals.sgstPct || 9}%</td>
                      <td style={{ textAlign: "right", padding: "3px 4px", borderBottom: "1px solid #000" }}>{printTotals.sgst.toLocaleString("en-IN", { minimumFractionDigits: 0 })}</td>
                    </tr>
                    <tr>
                      <td colSpan={5} style={{ borderRight: "1px solid #000", borderBottom: "1px solid #000" }}></td>
                      <td style={{ textAlign: "right", padding: "3px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>CGST {printTotals.cgstPct || 9}%</td>
                      <td style={{ textAlign: "right", padding: "3px 4px", borderBottom: "1px solid #000" }}>{printTotals.cgst.toLocaleString("en-IN", { minimumFractionDigits: 0 })}</td>
                    </tr>
                    <tr>
                      <td colSpan={5} style={{ borderRight: "1px solid #000", borderBottom: "1px solid #000" }}></td>
                      <td style={{ textAlign: "right", padding: "3px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000" }}>IGST {printTotals.igstPct || 0}%</td>
                      <td style={{ textAlign: "right", padding: "3px 4px", borderBottom: "1px solid #000" }}>{printTotals.igst > 0 ? printTotals.igst.toLocaleString("en-IN", { minimumFractionDigits: 0 }) : "0.00"}</td>
                    </tr>
                    <tr style={{ fontWeight: "bold" }}>
                      <td colSpan={5} style={{ borderRight: "1px solid #000", borderBottom: "1px solid #000" }}></td>
                      <td style={{ textAlign: "right", padding: "3px 4px", borderRight: "1px solid #000", borderBottom: "1px solid #000", fontWeight: "bold" }}>Total</td>
                      <td style={{ textAlign: "right", padding: "3px 4px", borderBottom: "1px solid #000", fontWeight: "bold" }}>₹ {printTotals.total.toLocaleString("en-IN", { minimumFractionDigits: 0 })}</td>
                    </tr>
                  </tbody>
                </table>

                {/* Total in words */}
                <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: "10.5px" }}>
                  <colgroup>
                    <col style={{ width: "18%" }} />
                    <col style={{ width: "82%" }} />
                  </colgroup>
                  <tbody>
                    <tr>
                      <td style={{ fontWeight: "bold", padding: "4px 5px", borderRight: "1px solid #000" }}>Total (in words)</td>
                      <td style={{ fontWeight: "bold", padding: "4px 5px" }}>{numberToWordsIndian(printTotals.total)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* 3. Bottom Box: Terms & Signatures */}
              <table style={{ width: "100%", borderCollapse: "collapse", border: "1.5px solid #000", marginTop: "14px", fontSize: "10.5px" }}>
                <tbody>
                  <tr style={{ verticalAlign: "top" }}>
                    <td style={{ width: "58%", padding: "6px 8px", borderRight: "1px solid #000", height: "90px" }}>
                      <span style={{ fontWeight: "bold" }}>Note : Terms and conditions enclosed.</span>
                    </td>
                    <td style={{ width: "42%", padding: "6px 8px", height: "90px", position: "relative" }}>
                      <div style={{ fontWeight: "bold", textAlign: "left" }}>For VME Precast Products</div>
                      <div style={{ fontWeight: "bold", textAlign: "center", paddingTop: "48px" }}>Authorized Signatory</div>
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* 4. Page footnote */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "10px", marginTop: "6px", padding: "0 4px" }}>
                <span style={{ margin: "0 auto", paddingLeft: "120px" }}>Page : 1 / 1</span>
                <span>Printed on: {formatPrintedDateTime()}</span>
              </div>
            </div>
          </div>

          <DialogFooter className="no-print pt-2 border-t border-slate-800 flex justify-between sm:justify-between items-center">
            <Button variant="outline" size="sm" onClick={() => setPreviewModalOpen(false)}>Close</Button>
            <Button size="sm" onClick={handlePrintDocument} className="bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5 font-semibold">
              <Printer className="h-4 w-4" /> Print Document
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
