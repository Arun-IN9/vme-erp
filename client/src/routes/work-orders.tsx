import { createFileRoute } from "@tanstack/react-router";
import React, { useState, useMemo, useEffect, useCallback, Fragment } from "react";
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
  Search, Filter, Truck, Layers, Grid, ShoppingBag, ShoppingCart, Pencil, Sparkles, Check, RotateCcw,
  Lock, Clock, ChevronDown
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { LABOUR_CATEGORIES } from "@/lib/labor-categories";
import { fetchProductLibrary, StandardProduct, SALES_PRODUCT_CATEGORIES, SalesProductCategory } from "@/lib/product-library";
import { closeConsolidatedOrder, fetchGrns } from "@/lib/purchase-module-types";

type ItemMasterRow = {
  id: string;
  item_no: string;
  item_name: string;
  item_type: string | null;
  item_sub_type: string | null;
  item_category: string | null;
  item_uom: string | null;
  hsn_code: string | null;
};

export const Route = createFileRoute("/work-orders")({
  head: () => ({ meta: [{ title: "Purchase/Service Order Details · Precast ERP" }] }),
  component: OrderCreationPage,
});

const VOUCHER_TYPE_OPTIONS = [
  "Labour Work Order",
  "Purchase Order",
  "Service Order",
  "Sales Order",
];

const INITIAL_INVOICE_DELIVERY_OPTIONS = [
  "VME Precast Products",
  "Aiylacherry",
  "Labour Billing",
  "Suroj-Tada",
  "Baettr",
  "Cheyyar",
  "Kaleeswari",
  "Delivery",
  "TATA ONE BANGAL",
  "Ocean-Ola-Site",
  "CSD-Bargur",
  "CSD-Cheyyar",
  "Ceebros",
  "URC Constructio",
  "Suroji-Chinnamb",
  "NDR Peso",
  "SEW",
  "Madras Fluorine Private Limited",
];

const STATUS_OPTIONS = [
  "Active",
  "Approved",
  "Cancelled",
  "Closed",
  "Inactive",
  "Payment Pending",
  "Pending",
  "Retention Pending",
  "Verified"
];

const INITIAL_DELIVERY_TERMS_OPTIONS = [
  "Immediately",
  "Within 7 Days",
  "Within 15 Days",
  "Within 30 Days",
  "As per Schedule",
];

const INITIAL_ADDRESS_OPTIONS = [
  "Purchase",
  "HO Chennai",
  "Factory Yard",
  "Site Location A",
  "Site Location B",
  "Vendor Warehouse",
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
  sgst: number;
  cgst: number;
  igst: number;
  delivery_date: string;
  payment_exp_date: string;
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

  const isTankOrVolume = category === "Tanks" || capacity > 1 || name.toLowerCase().includes("tank") || name.toLowerCase().includes("kl");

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
  companyName?: string;
  subName?: string;
  company_name?: string;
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
    : options.filter((opt) => {
        const q = search.toLowerCase();
        const nMatch = (opt.name || "").toLowerCase().includes(q);
        const cMatch = ((opt.companyName || opt.company_name) || "").toLowerCase().includes(q);
        const sMatch = (opt.subName || "").toLowerCase().includes(q);
        return nMatch || cMatch || sMatch;
      });

  const exactMatch = options.some((opt) => {
    const q = search.trim().toLowerCase();
    const cName = (opt.companyName || opt.company_name || opt.name || "").toLowerCase();
    const sName = (opt.subName || "").toLowerCase();
    return cName === q || sName === q || (opt.name || "").toLowerCase() === q;
  });

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild disabled={disabled}>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="w-full justify-between h-9 text-left font-normal bg-background border-input text-xs"
        >
          <span className="truncate flex items-center gap-1.5 min-w-0">
            {selectedItem ? (
              (selectedItem.companyName || selectedItem.company_name) ? (
                selectedItem.subName && (selectedItem.companyName || selectedItem.company_name) !== selectedItem.subName ? (
                  <>
                    <span className="font-bold text-foreground truncate">
                      {selectedItem.companyName || selectedItem.company_name}
                    </span>
                    <span className="text-xs text-muted-foreground font-normal shrink-0">
                      ({selectedItem.subName})
                    </span>
                  </>
                ) : (
                  <span className="font-bold text-foreground truncate">
                    {selectedItem.companyName || selectedItem.company_name}
                  </span>
                )
              ) : (
                <span className="truncate">{selectedItem.name}</span>
              )
            ) : (
              <span className="text-muted-foreground">{placeholder}</span>
            )}
          </span>
          <span className="text-muted-foreground ml-2 text-[10px] shrink-0">▼</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[320px] sm:w-[380px] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder={`Search or type to add...`}
            value={search}
            onValueChange={setSearch}
            className="h-9"
          />
          <CommandList className="max-h-[240px] overflow-y-auto">
            {filteredOptions.length > 0 ? (
              <CommandGroup>
                {filteredOptions.map((opt) => {
                  const company = (opt.companyName || opt.company_name || "").trim();
                  const sub = (opt.subName || "").trim();
                  const hasSub = sub && sub !== company;

                  return (
                    <CommandItem
                      key={opt.id}
                      value={opt.id}
                      onSelect={() => {
                        onValueChange(opt.id);
                        setOpen(false);
                        setSearch("");
                      }}
                      className="flex justify-between items-center text-xs py-1.5 px-2.5 cursor-pointer hover:bg-accent/50"
                    >
                      {company ? (
                        <div className="flex flex-col text-left min-w-0 flex-1 pr-2">
                          <span className="font-bold text-foreground text-xs leading-snug truncate">
                            {company}
                          </span>
                          {hasSub && (
                            <span className="text-xs text-muted-foreground font-normal leading-tight mt-0.5 truncate">
                              {sub}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="truncate">{opt.name}</span>
                      )}
                      {value === opt.id && <span className="text-primary font-bold shrink-0 ml-1">✓</span>}
                    </CommandItem>
                  );
                })}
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

// Format date as DD-MMM-YYYY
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

// Helper to normalize Inventory UOM to Work Orders UOM options
function mapInventoryUomToWoUom(invUom?: string): string {
  if (!invUom) return "Nos";
  const norm = invUom.trim().toLowerCase();
  if (norm === "mt") return "MT";
  if (norm === "tn" || norm === "ton") return "Ton";
  if (norm === "kg" || norm === "kilogram") return "kilogram";
  if (norm === "bags" || norm === "bag") return "Bags";
  if (norm === "m³" || norm === "m3" || norm.includes("cum") || norm.includes("cubic")) return "cubic meter";
  if (norm === "sqm" || norm === "m2") return "Square Meter";
  if (norm === "mtr" || norm === "m" || norm.includes("running")) return "Running Meter";
  if (norm === "nos" || norm === "no") return "Nos";
  return invUom;
}

// Helper to convert numbers to Indian Currency Words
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

function OrderCreationPage() {
  const queryClient = useQueryClient();
  const [view, setView] = useState<"list" | "form">("list");
  const [editingId, setEditingId] = useState<string | null>(null);

  // List view filters
  const [listSearch, setListSearch] = useState("");
  const [listTypeFilter, setListTypeFilter] = useState("all");
  const [listStatusFilter, setListStatusFilter] = useState("all");
  const [listColState, setListColState] = useState<ColumnFilterState>(emptyColumnFilterState);
  
  const logoUrl = typeof window !== "undefined" ? window.location.origin + "/vme-logo.png" : "/vme-logo.png";
  
  // Custom Dynamic Dropdown Lists States (Static Fallbacks)
  const [invoiceToOptions, setInvoiceToOptions] = useState<string[]>(INITIAL_INVOICE_DELIVERY_OPTIONS);
  const [deliveryToOptions, setDeliveryToOptions] = useState<string[]>(INITIAL_DELIVERY_TERMS_OPTIONS);
  const [addressOptions, setAddressOptions] = useState<string[]>(INITIAL_ADDRESS_OPTIONS);
  const [contactOptions, setContactOptions] = useState<string[]>(INITIAL_CONTACT_OPTIONS);
  const [deliveryTermOptions, setDeliveryTermOptions] = useState<string[]>(INITIAL_DELIVERY_TERMS_OPTIONS);

  // SECTION 1 — BASIC INFORMATION Form States
  const [voucherType, setVoucherType] = useState("Labour Work Order");
  const [orderNo, setOrderNo] = useState("");
  const [orderDate, setOrderDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [creationDate, setCreationDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [refNo, setRefNo] = useState("");
  const [projectId, setProjectId] = useState("");

  // Dynamic Date Labels according to Voucher Type
  const orderDateLabel = useMemo(() => {
    if (voucherType === "Purchase Order") return "Purchase Order Date";
    if (voucherType === "Service Order") return "Service Order Date";
    if (voucherType === "Labour Work Order") return "Work Order Date";
    if (voucherType === "Sales Order") return "Sales Order Date";
    return "Order Date";
  }, [voucherType]);

  const creationDateLabel = useMemo(() => {
    if (voucherType === "Purchase Order") return "PO Creation Date";
    if (voucherType === "Service Order") return "Service Order Creation Date";
    if (voucherType === "Labour Work Order") return "Work Order Creation Date";
    if (voucherType === "Sales Order") return "SO Creation Date";
    return "Order Creation Date";
  }, [voucherType]);

  const [invoiceTo, setInvoiceTo] = useState("VME Precast Products");
  const [deliveryTo, setDeliveryTo] = useState("VME Precast Products");
  
  const [partyId, setPartyId] = useState(""); // Subcontractor, supplier, client
  const [tcs, setTcs] = useState(0);
  const [tds, setTds] = useState(0);
  const [retention, setRetention] = useState(0);

  // Sales Order Specific Basic Info Fields
  const [workOrderNo, setWorkOrderNo] = useState("");
  const [quotationNo, setQuotationNo] = useState("");
  const [company, setCompany] = useState("VME Precast Products");
  const [advanceAmount, setAdvanceAmount] = useState(0);
  const [advanceRecoveryPct, setAdvanceRecoveryPct] = useState(0);
  const [handoverRetentionPct, setHandoverRetentionPct] = useState(0);
  const [otherDeductionsPct, setOtherDeductionsPct] = useState(0);
  const [handoverDate, setHandoverDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [retentionPeriodMonths, setRetentionPeriodMonths] = useState(0);
  const [deliveryDate, setDeliveryDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().split("T")[0];
  });

  // Sales Order Specific Order Breakup States (Budget & Actual)
  const [budgetProduction, setBudgetProduction] = useState<number>(0);
  const [budgetTransport, setBudgetTransport] = useState<number>(0);
  const [budgetErection, setBudgetErection] = useState<number>(0);
  const [actualProduction, setActualProduction] = useState<string | number>("");
  const [actualTransport, setActualTransport] = useState<string | number>("");
  const [actualErection, setActualErection] = useState<string | number>("");

  // Payment Terms
  const [payTermVal1, setPayTermVal1] = useState(100);
  const [payTermUnit1, setPayTermUnit1] = useState("%");
  const [payTermType1, setPayTermType1] = useState("Advance");
  const [payTermVal2, setPayTermVal2] = useState(0);
  const [payTermUnit2, setPayTermUnit2] = useState("%");
  const [payTermType2, setPayTermType2] = useState("Credit");

  const [deliveryTerms, setDeliveryTerms] = useState("Immediately");
  const [orderStatus, setOrderStatus] = useState("Active");

  // Addresses
  const [billingAddress, setBillingAddress] = useState("Purchase");
  const [deliveryAddress, setDeliveryAddress] = useState("Purchase");
  const [vendorAddress, setVendorAddress] = useState("Purchase");

  // Contacts
  const [billingContact, setBillingContact] = useState("");
  const [deliveryContact, setDeliveryContact] = useState("");
  const [vendorContact, setVendorContact] = useState("");

  const [remarks, setRemarks] = useState("");

  // SECTION 2 — ITEM ENTRY States
  const [activeTab, setActiveTab] = useState("items");
  const [itemsList, setItemsList] = useState<any[]>([]);
  
  // Add Item form states (Generic)
  const [selectedItemName, setSelectedItemName] = useState("");
  const [itemDropdownOpen, setItemDropdownOpen] = useState(false);
  const [itemSearch, setItemSearch] = useState("");
  const [itemUom, setItemUom] = useState("Nos");
  const [itemQty, setItemQty] = useState(1);
  const [itemRate, setItemRate] = useState(0);
  const [itemStage, setItemStage] = useState("UNCLASSIFIED");
  const [itemResourceCategory, setItemResourceCategory] = useState("UNCLASSIFIED");
  const [sgst, setSgst] = useState(9);
  const [cgst, setCgst] = useState(9);
  const [igst, setIgst] = useState(0);
  const [itemDesc, setItemDesc] = useState("");
  const [hsnCode, setHsnCode] = useState("0000");

  // Sales Order Specific Items Modal & Form State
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
  });

  // Section 5: Product / Elements Details Table (Image 4)
  const [elementsList, setElementsList] = useState<SalesOrderElement[]>([]);
  const [elementSearch, setElementSearch] = useState("");
  const [elementModalOpen, setElementModalOpen] = useState(false);
  const [editingElementIdx, setEditingElementIdx] = useState<number | null>(null);
  const [elementModalForm, setElementModalForm] = useState<SalesOrderElement>({
    id: "",
    product_type: "Tanks",
    product_id: "",
    product_name: "",
    product_rate: 15,
    capacity_qty: 12500,
    dimensions: "3x1.8x2.4",
    uom: "Nos",
    rate: 14,
    total: 0,
    sgst: 9,
    cgst: 9,
    igst: 0,
    delivery_date: new Date().toISOString().split("T")[0],
    payment_exp_date: new Date().toISOString().split("T")[0],
  });

  // Client Quick Add / Edit Dialogs
  const [quickAddClientOpen, setQuickAddClientOpen] = useState(false);
  const [newClientForm, setNewClientForm] = useState({
    company_name: "",
    contact_person: "",
    mobile: "",
    email: "",
    gst: "",
    address: ""
  });
  const [editClientOpen, setEditClientOpen] = useState(false);
  const [editClientForm, setEditClientForm] = useState({
    id: "",
    company_name: "",
    contact_person: "",
    mobile: "",
    email: "",
    gst: "",
    address: ""
  });

  // Precast Product Library cache
  const [libraryProducts, setLibraryProducts] = useState<StandardProduct[]>([]);
  useEffect(() => {
    fetchProductLibrary().then(setLibraryProducts).catch(() => {});
  }, []);

  // Address details show modals
  const [addrDetail, setAddrDetail] = useState("");
  const [addrModalOpen, setAddrModalOpen] = useState(false);

  // Print Preview Dialog States
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [selectedPrintOrder, setSelectedPrintOrder] = useState<any | null>(null);

  // Determine Party Type based on Voucher Type
  const isSalesOrder = voucherType.startsWith("Sales");
  const partyLabel = isSalesOrder ? "Client" : (voucherType === "Purchase Order" ? "Supplier" : "Subcontractor");

  // Fetch Projects from database
  const { data: dbProjects = [] } = useQuery({
    queryKey: ["db_projects"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("project_master").select("*").order("project_name");
      return data || [];
    }
  });

  // Fetch subcontractors / suppliers / clients
  const { data: dbSubcontractors = [], refetch: refetchSubcon } = useQuery({
    queryKey: ["db_subcontractors"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("subcontractor_master").select("*").order("company_name");
      return data || [];
    }
  });

  const { data: dbSuppliers = [], refetch: refetchSuppliers } = useQuery({
    queryKey: ["db_suppliers"],
    queryFn: async () => {
      const { data } = await supabase.from("site_daily_suppliers").select("*").order("name");
      return data || [];
    }
  });

  // Fetch raw materials exclusively from item_master
  const { data: itemMasterMaterials = [] } = useQuery<ItemMasterRow[]>({
    queryKey: ["item_master"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("item_master")
        .select("id, item_no, item_name, item_type, item_sub_type, item_category, item_uom, hsn_code")
        .order("item_name", { ascending: true });
      if (error) throw error;
      return (data || []) as ItemMasterRow[];
    },
    staleTime: 60 * 1000,
  });

  const filteredRawMaterials = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    const map = new Map<string, ItemMasterRow>();
    itemMasterMaterials.forEach((m) => {
      const name = String(m.item_name || "").trim();
      if (name && !map.has(name.toLowerCase())) {
        map.set(name.toLowerCase(), m);
      }
    });
    const list = Array.from(map.values()).sort((a, b) => a.item_name.localeCompare(b.item_name));
    if (!q) return list;
    return list.filter((m) => m.item_name.toLowerCase().includes(q));
  }, [itemMasterMaterials, itemSearch]);

  // Mapped options list
  const projectSelectOptions = useMemo(() => {
    return dbProjects.map((p: any) => ({
      id: p.id,
      name: `${p.project_code} - ${p.project_name}`
    }));
  }, [dbProjects]);

  const partyOptions = useMemo(() => {
    if (isSalesOrder) {
      return dbSubcontractors.map((item: any) => {
        const company = (item.company_name || item.name || item.contractor_name || "Unnamed Client").trim();
        const contact = (item.contact_person || item.contractor_name || "").trim();
        return {
          id: item.id,
          name: contact && contact !== company ? `${company} (${contact})` : company,
          companyName: company,
          subName: contact && contact !== company ? contact : undefined,
          company_name: company
        };
      });
    }
    if (voucherType === "Purchase Order") {
      return dbSuppliers.map((s: any) => {
        const company = (s.company_name || s.name || "Supplier").trim();
        const contact = (s.vendor_name || s.contact_person || "").trim();
        const sub = contact && contact !== company ? contact : undefined;
        return {
          id: s.id,
          name: sub ? `${company} (${sub})` : company,
          companyName: company,
          subName: sub,
          company_name: company
        };
      });
    }
    return dbSubcontractors.map((item: any) => {
      const company = (item.company_name || item.name || item.contractor_name || "Unnamed Subcontractor").trim();
      const contact = (item.contact_person || item.contractor_name || "").trim();
      return {
        id: item.id,
        name: contact && contact !== company ? `${company} (${contact})` : company,
        companyName: company,
        subName: contact && contact !== company ? contact : undefined,
        company_name: company
      };
    });
  }, [isSalesOrder, voucherType, dbSubcontractors, dbSuppliers]);

  // Form Option Mappings for Combobox components
  const invoiceOptions = useMemo(() => invoiceToOptions.map(o => ({ id: o, name: o })), [invoiceToOptions]);
  const deliveryToOptionsList = useMemo(() => deliveryToOptions.map(o => ({ id: o, name: o })), [deliveryToOptions]);
  const addrOptionsList = useMemo(() => addressOptions.map(o => ({ id: o, name: o })), [addressOptions]);
  const contactOptionsList = useMemo(() => contactOptions.map(o => ({ id: o, name: o })), [contactOptions]);
  const deliveryTermsOptionsList = useMemo(() => deliveryTermOptions.map(o => ({ id: o, name: o })), [deliveryTermOptions]);

  // Creation Action Handlers
  const handleCreateProject = async (query: string) => {
    const projectCode = "PROJ-" + Math.floor(100 + Math.random() * 900);
    const { data, error } = await (supabase as any).from("project_master").insert({
      project_name: query,
      project_code: projectCode
    }).select().single();
    if (error) throw error;
    queryClient.invalidateQueries({ queryKey: ["db_projects"] });
    toast.success(`Project "${query}" added successfully!`);
    return data.id;
  };

  const handleCreateParty = async (query: string) => {
    if (voucherType === "Purchase Order") {
      const { data, error } = await supabase.from("site_daily_suppliers").insert({
        name: query,
        active: true
      }).select().single();
      if (error) throw error;
      refetchSuppliers();
      toast.success(`Supplier "${query}" added successfully!`);
      return data.id;
    } else {
      const { data, error } = await (supabase as any).from("subcontractor_master").insert({
        code: `CON-${Date.now().toString().slice(-6)}`,
        company_name: query,
        contractor_name: query,
        status: "Active"
      }).select().single();
      if (error) throw error;
      refetchSubcon();
      toast.success(`${partyLabel} "${query}" added successfully!`);
      return data.id;
    }
  };

  // Quick Client Dialog Handlers
  const handleSaveQuickClient = async () => {
    if (!newClientForm.company_name.trim()) {
      toast.error("Please enter Client / Company Name");
      return;
    }
    try {
      const { data, error } = await (supabase as any).from("subcontractor_master").insert({
        code: `CON-${Date.now().toString().slice(-6)}`,
        company_name: newClientForm.company_name.trim(),
        contractor_name: newClientForm.company_name.trim(),
        contact_person: newClientForm.contact_person.trim(),
        mobile: newClientForm.mobile.trim(),
        email: newClientForm.email.trim(),
        gst: newClientForm.gst.trim(),
        address: newClientForm.address.trim(),
        status: "Active"
      }).select().single();
      if (error) throw error;
      
      await refetchSubcon();
      setPartyId(data.id);
      if (newClientForm.address.trim() && !addressOptions.includes(newClientForm.address.trim())) {
        setAddressOptions(prev => [newClientForm.address.trim(), ...prev]);
        setBillingAddress(newClientForm.address.trim());
        setDeliveryAddress(newClientForm.address.trim());
      }
      if (newClientForm.contact_person.trim() && !contactOptions.includes(newClientForm.contact_person.trim())) {
        setContactOptions(prev => [newClientForm.contact_person.trim(), ...prev]);
        setBillingContact(newClientForm.contact_person.trim());
        setDeliveryContact(newClientForm.contact_person.trim());
      }
      toast.success(`Client "${newClientForm.company_name}" created & selected!`);
      setQuickAddClientOpen(false);
      setNewClientForm({ company_name: "", contact_person: "", mobile: "", email: "", gst: "", address: "" });
    } catch (err: any) {
      toast.error("Failed to add client: " + err.message);
    }
  };

  const handleOpenEditClient = () => {
    if (!partyId) {
      toast.error("Please select a client first to edit");
      return;
    }
    const current = dbSubcontractors.find((c: any) => c.id === partyId);
    if (!current) {
      toast.error("Client record not found");
      return;
    }
    setEditClientForm({
      id: current.id,
      company_name: current.company_name || current.name || "",
      contact_person: current.contact_person || current.contactPerson || "",
      mobile: current.mobile || current.phone || "",
      email: current.email || "",
      gst: current.gst || current.gst_details || "",
      address: current.address || ""
    });
    setEditClientOpen(true);
  };

  const handleSaveEditClient = async () => {
    if (!editClientForm.company_name.trim()) {
      toast.error("Please enter Client / Company Name");
      return;
    }
    try {
      const { error } = await (supabase as any).from("subcontractor_master").update({
        company_name: editClientForm.company_name.trim(),
        contact_person: editClientForm.contact_person.trim(),
        mobile: editClientForm.mobile.trim(),
        email: editClientForm.email.trim(),
        gst: editClientForm.gst.trim(),
        address: editClientForm.address.trim(),
      }).eq("id", editClientForm.id);
      if (error) throw error;
      
      await refetchSubcon();
      toast.success(`Client details updated successfully!`);
      setEditClientOpen(false);
    } catch (err: any) {
      toast.error("Failed to update client: " + err.message);
    }
  };

  const handleCreateInvoiceTo = async (query: string) => {
    setInvoiceToOptions(prev => [...prev, query]);
    toast.success(`Invoice location "${query}" added!`);
    return query;
  };

  const handleCreateDeliveryTo = async (query: string) => {
    setDeliveryToOptions(prev => [...prev, query]);
    toast.success(`Delivery location "${query}" added!`);
    return query;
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

  const handleCreateDeliveryTerm = async (query: string) => {
    setDeliveryTermOptions(prev => [...prev, query]);
    toast.success(`Delivery term "${query}" added!`);
    return query;
  };

  const { data: orderList = [], isLoading } = useQuery({
    queryKey: ["work_orders_all"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("work_orders")
        .select("*, project:project_master(*), contractor:subcontractor_master(*), supplier:site_daily_suppliers(*), lines:work_order_lines(*)")
        .order("created_at", { ascending: false });
      return data || [];
    }
  });

  // Query GRNs to dynamically reflect accepted quantities in PO lines and print preview
  const { data: dbGrns = [] } = useQuery({
    queryKey: ["goods_received_notes_list"],
    queryFn: fetchGrns
  });

  const getDynamicOrderLineQty = useCallback((line: any, order: any) => {
    if (!order) return Number(line?.estimated_qty ?? line?.qty ?? 0);

    const isPO = order.wo_type === "Purchase Order" || String(order.wo_type || "").toLowerCase().includes("purchase");
    if (!isPO) {
      return line.estimated_qty !== undefined && line.estimated_qty !== null ? Number(line.estimated_qty) : Number(line.qty || 0);
    }

    const oId = String(order.id || "").trim().toLowerCase();
    const oNum = String(order.wo_number || "").trim().toLowerCase();
    const oDigits = oNum.replace(/\D/g, "");

    const matchingGrns = dbGrns.filter((g: any) => {
      if (g.status === "Rejected") return false;
      const gPoId = String(g.po_id || "").trim().toLowerCase();
      const gPoNum = String(g.po_number || "").trim().toLowerCase();
      const gDigits = gPoNum.replace(/\D/g, "");
      if (oId && (gPoId === oId || gPoNum === oId)) return true;
      if (oNum && (gPoNum === oNum || gPoId === oNum)) return true;
      if (oDigits && (gDigits === oDigits || gPoId.replace(/\D/g, "") === oDigits)) return true;
      return false;
    });

    const lName = String(line.work_type_name || line.description || "").trim().toLowerCase();
    const totalReceived = matchingGrns.reduce((sum: number, grn: any) => {
      const items = Array.isArray(grn.items) ? grn.items : [];
      let m = items.find((gi: any) => {
        const giName = String(gi.item_name || gi.work_type_name || gi.specification || gi.description || "").trim().toLowerCase();
        return giName && (giName === lName || giName.includes(lName) || lName.includes(giName));
      });
      if (!m && (order.lines || []).length === 1 && items.length > 0) {
        m = items[0];
      }
      const q = m 
        ? Number(m.accepted_qty !== undefined ? m.accepted_qty : (m.received_qty ?? 0))
        : ((order.lines || []).length === 1 ? Number(grn.total_accepted_qty || grn.total_received_qty || 0) : 0);
      return sum + (Number.isNaN(q) ? 0 : q);
    }, 0);

    // Check requirement_details if explicitly open or has predefined quantity
    let isConfiguredOpen = false;
    let origOrdered: number | undefined;
    try {
      const rd = typeof order.requirement_details === "string" ? JSON.parse(order.requirement_details) : order.requirement_details;
      if (rd && Array.isArray(rd.items)) {
        const matchRd = rd.items.find((it: any) => it.item === line.work_type_name || it.item_name === line.work_type_name);
        if (matchRd) {
          if (matchRd.has_fixed_qty === false || matchRd.qty === 0) {
            isConfiguredOpen = true;
          }
          if (matchRd.ordered_qty !== undefined) {
            origOrdered = Number(matchRd.ordered_qty);
          } else if (matchRd.qty > 0 && matchRd.has_fixed_qty !== false) {
            origOrdered = Number(matchRd.qty);
          }
        }
      }
    } catch {}

    const rawQ = line.estimated_qty !== undefined && line.estimated_qty !== null ? Number(line.estimated_qty) : Number(line.qty || 0);
    if (!origOrdered && !isConfiguredOpen && rawQ > 0) {
      origOrdered = rawQ;
    }

    if (origOrdered !== undefined && origOrdered > 0 && !isConfiguredOpen) {
      // Predefined PO: dynamic quantity automatically updates to remaining unreceived quantity!
      return Math.max(0, origOrdered - totalReceived);
    }

    // Open PO (Case 1 without fixed quantity): dynamic quantity reflects total received from GRNs
    if (totalReceived > 0) {
      return totalReceived;
    }

    if (isConfiguredOpen || rawQ === 0) {
      return 0;
    }

    return rawQ;
  }, [dbGrns]);

  const getDynamicOrderLineReceivedQty = useCallback((line: any, order: any) => {
    if (!order) return 0;
    const oId = String(order.id || "").trim().toLowerCase();
    const oNum = String(order.wo_number || "").trim().toLowerCase();
    const oDigits = oNum.replace(/\D/g, "");

    const matchingGrns = dbGrns.filter((g: any) => {
      if (g.status === "Rejected") return false;
      const gPoId = String(g.po_id || "").trim().toLowerCase();
      const gPoNum = String(g.po_number || "").trim().toLowerCase();
      const gDigits = gPoNum.replace(/\D/g, "");
      if (oId && (gPoId === oId || gPoNum === oId)) return true;
      if (oNum && (gPoNum === oNum || gPoId === oNum)) return true;
      if (oDigits && (gDigits === oDigits || gPoId.replace(/\D/g, "") === oDigits)) return true;
      return false;
    });

    const lName = String(line.work_type_name || line.description || "").trim().toLowerCase();
    return matchingGrns.reduce((sum: number, grn: any) => {
      const items = Array.isArray(grn.items) ? grn.items : [];
      let m = items.find((gi: any) => {
        const giName = String(gi.item_name || gi.work_type_name || gi.specification || gi.description || "").trim().toLowerCase();
        return giName && (giName === lName || giName.includes(lName) || lName.includes(giName));
      });
      if (!m && (order.lines || []).length === 1 && items.length > 0) {
        m = items[0];
      }
      const q = m 
        ? Number(m.accepted_qty !== undefined ? m.accepted_qty : (m.received_qty ?? 0))
        : ((order.lines || []).length === 1 ? Number(grn.total_accepted_qty || grn.total_received_qty || 0) : 0);
      return sum + (Number.isNaN(q) ? 0 : q);
    }, 0);
  }, [dbGrns]);

  // Extract selected party details
  const selectedPartyDetails = useMemo(() => {
    if (!partyId) return null;
    if (voucherType === "Purchase Order") {
      const supMatch = dbSuppliers.find((s: any) => s.id === partyId) as any;
      if (supMatch) {
        return {
          name: supMatch.company_name || supMatch.name || supMatch.vendor_name || "Supplier",
          address: supMatch.address || "N/A",
          contactPerson: supMatch.vendor_name || supMatch.contact_person || "N/A",
          mobile: supMatch.mobile || supMatch.phone || "N/A",
          email: supMatch.email || "N/A",
          gst: supMatch.gst_no || supMatch.gst || supMatch.gst_details || "URP",
          pan: supMatch.pan_no || supMatch.pan || "N/A",
        };
      }
    }
    const match = dbSubcontractors.find((item: any) => item.id === partyId);
    if (!match) return null;
    return {
      name: match.company_name || match.name || match.contractor_name || "Unnamed Party",
      address: match.address || "N/A",
      contactPerson: match.contact_person || match.contactPerson || "N/A",
      mobile: match.mobile || match.phone || "N/A",
      email: match.email || "N/A",
      gst: match.gst || match.gst_details || "URP",
      pan: match.pan || "N/A",
    };
  }, [partyId, voucherType, dbSubcontractors, dbSuppliers]);

  // Extract project details
  const selectedProjectDetails = useMemo(() => {
    if (!projectId) return null;
    return dbProjects.find((p: any) => p.id === projectId);
  }, [projectId, dbProjects]);

  // Temp order object constructed from the current form input
  const formOrderObject = useMemo(() => {
    return {
      wo_number: orderNo || "Draft",
      wo_type: voucherType,
      valid_from: orderDate,
      created_at: creationDate ? (creationDate.includes("T") ? creationDate : `${creationDate}T00:00:00.000Z`) : new Date().toISOString(),
      ref_no: refNo || workOrderNo,
      work_order_no: workOrderNo,
      quotation_no: quotationNo,
      company: company,
      project: selectedProjectDetails,
      party: selectedPartyDetails,
      tcs,
      tds,
      retention,
      advance_amount: advanceAmount,
      advance_recovery_pct: advanceRecoveryPct,
      handover_retention_pct: handoverRetentionPct,
      other_deductions_pct: otherDeductionsPct,
      handover_date: handoverDate,
      retention_period_months: retentionPeriodMonths,
      delivery_date: deliveryDate,
      payment_terms_value_1: payTermVal1,
      payment_terms_unit_1: payTermUnit1,
      payment_terms_type_1: payTermType1,
      payment_terms_value_2: payTermVal2,
      payment_terms_unit_2: payTermUnit2,
      payment_terms_type_2: payTermType2,
      delivery_terms: deliveryTerms,
      billing_address: billingAddress,
      delivery_address: deliveryAddress,
      vendor_address: vendorAddress,
      billing_contact: billingContact,
      delivery_contact: deliveryContact,
      vendor_contact: vendorContact,
      remarks,
      lines: itemsList.map((it, idx) => ({
        id: it.id || idx,
        work_type_name: it.item,
        order_type: it.order_type || "Inclusive",
        uom: it.uom,
        estimated_qty: it.qty,
        rate: it.rate,
        stage: it.stage || "UNCLASSIFIED",
        resource_category: it.resourceCategory || "UNCLASSIFIED",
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
    orderNo, voucherType, orderDate, creationDate, refNo, workOrderNo, quotationNo, company, selectedProjectDetails, selectedPartyDetails,
    tcs, tds, retention, advanceAmount, advanceRecoveryPct, handoverRetentionPct, otherDeductionsPct,
    handoverDate, retentionPeriodMonths, deliveryDate,
    payTermVal1, payTermUnit1, payTermType1, payTermVal2, payTermUnit2, payTermType2,
    deliveryTerms, billingAddress, deliveryAddress, vendorAddress, billingContact, deliveryContact, vendorContact,
    remarks, itemsList
  ]);

  // Calculated totals of the currently loaded print preview order
  const printTotals = useMemo(() => {
    if (!selectedPrintOrder) return { subtotal: 0, sgst: 0, cgst: 0, igst: 0, tds: 0, retention: 0, tcs: 0, total: 0 };
    
    const lines = selectedPrintOrder.lines || [];
    let subtotal = 0;
    let sgstTotal = 0;
    let cgstTotal = 0;
    let igstTotal = 0;

    lines.forEach((line: any) => {
      const q = getDynamicOrderLineQty(line, selectedPrintOrder);
      const amt = q * Number(line.rate || 0);
      subtotal += amt;
      sgstTotal += amt * (Number(line.sgst || 0) / 100);
      cgstTotal += amt * (Number(line.cgst || 0) / 100);
      igstTotal += amt * (Number(line.igst || 0) / 100);
    });

    const tdsDeduction = subtotal * (Number(selectedPrintOrder.tds || 0) / 100);
    const retentionDeduction = subtotal * (Number(selectedPrintOrder.retention || 0) / 100);
    const tcsAddition = subtotal * (Number(selectedPrintOrder.tcs || 0) / 100);

    const total = subtotal + sgstTotal + cgstTotal + igstTotal - tdsDeduction - retentionDeduction + tcsAddition;

    return {
      subtotal,
      sgst: sgstTotal,
      cgst: cgstTotal,
      igst: igstTotal,
      tds: tdsDeduction,
      retention: retentionDeduction,
      tcs: tcsAddition,
      total
    };
  }, [selectedPrintOrder, getDynamicOrderLineQty]);

  // Save/Submit order
  const handleSave = async () => {
    if (!partyId) {
      toast.error(`Please select a ${partyLabel}`);
      return;
    }

    try {


      const generatedOrderNo = orderNo || String(Math.floor(Math.random() * 900) + 100);
      const totalEstimated = itemsList.reduce((acc, it) => acc + (Number(it.qty || 0) * Number(it.rate || 0)), 0);

      // Serialize Sales Order extra fields and elements into requirement_details
      const requirementDetailsPayload = JSON.stringify({
        work_order_no: workOrderNo,
        quotation_no: quotationNo,
        company: company,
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

      const payload: any = {
        project_id: projectId || null,
        contractor_id: !isSalesOrder && voucherType !== "Purchase Order" ? partyId : null,
        supplier_id: voucherType === "Purchase Order" ? partyId : null,
        wo_number: generatedOrderNo,
        wo_type: voucherType,
        valid_from: orderDate,
        valid_to: deliveryDate || orderDate,
        status: orderStatus,
        remarks: remarks || "",
        total_estimated_value: totalEstimated,
        
        // Extended properties
        ref_no: isSalesOrder ? (workOrderNo || refNo) : refNo,
        invoice_to: isSalesOrder ? company : invoiceTo,
        delivery_to: deliveryTo,
        tcs,
        tds,
        retention,
        payment_terms_value_1: payTermVal1,
        payment_terms_unit_1: payTermUnit1,
        payment_terms_type_1: payTermType1,
        payment_terms_value_2: payTermVal2,
        payment_terms_unit_2: payTermUnit2,
        payment_terms_type_2: payTermType2,
        delivery_terms: deliveryTerms,
        billing_address: billingAddress,
        delivery_address: deliveryAddress,
        vendor_address: vendorAddress,
        billing_contact: billingContact,
        delivery_contact: deliveryContact,
        vendor_contact: vendorContact,
      };

      let savedOrderId = editingId;

      if (editingId) {
        // Run update query
        const { error: updateError } = await (supabase as any).from("work_orders").update(payload).eq("id", editingId);
        if (updateError) throw updateError;

        // Delete existing lines
        const { error: deleteError } = await (supabase as any).from("work_order_lines").delete().eq("wo_id", editingId);
        if (deleteError) throw deleteError;
      } else {
        // Run insert query (created_at fixed to system timestamp, non-editable)
        const insertPayload = {
          ...payload,
          created_at: new Date().toISOString()
        };
        const { data: savedOrder, error: insertError } = await (supabase as any).from("work_orders").insert(insertPayload).select().single();
        if (insertError) throw insertError;
        savedOrderId = savedOrder.id;
      }

      if (itemsList.length > 0 && savedOrderId) {
        const linePayloads = itemsList.map(it => {
          const isPO = voucherType === "Purchase Order";
          const hasFixed = it.has_fixed_qty === true && Number(it.qty) > 0;
          const lineQty = hasFixed ? Number(it.qty) : (isPO ? 0 : (Number(it.qty) || 1));
          return {
            wo_id: savedOrderId,
            work_type_name: it.item,
            rate: Number(it.rate || 0),
            estimated_qty: lineQty,
            estimated_value: lineQty * Number(it.rate || 0),
            uom: it.uom || "Nos",
            sgst: Number(it.sgst || 0),
            cgst: Number(it.cgst || 0),
            igst: Number(it.igst || 0),
            description: it.desc || ""
          };
        });

        const { error: lineError } = await (supabase as any).from("work_order_lines").insert(linePayloads);
        if (lineError) throw lineError;
      }

      toast.success(editingId ? "Order Updated Successfully!" : "Order Saved Successfully!");
      queryClient.invalidateQueries({ queryKey: ["work_orders_all"] });
      queryClient.invalidateQueries({ queryKey: ["consolidated_purchase_orders"] });
      queryClient.invalidateQueries({ queryKey: ["consolidated_orders"] });
      setView("list");
      resetForm();
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Failed to save order");
    }
  };

  const handleEditOrder = (order: any) => {
    setEditingId(order.id);
    setVoucherType(order.wo_type);
    setOrderNo(order.wo_number);
    setOrderDate(order.valid_from ? order.valid_from.split("T")[0] : new Date().toISOString().split("T")[0]);
    setCreationDate(order.created_at ? order.created_at.split("T")[0] : (order.valid_from ? order.valid_from.split("T")[0] : new Date().toISOString().split("T")[0]));
    setRefNo(order.ref_no || "");
    setProjectId(order.project_id || "");
    
    setInvoiceTo(order.invoice_to || "VME Precast Products");
    setCompany(order.invoice_to || "VME Precast Products");
    setDeliveryTo(order.delivery_to || "VME Precast Products");
    setPartyId(order.supplier_id || order.contractor_id || "");
    setTcs(Number(order.tcs) || 0);
    setTds(Number(order.tds) || 0);
    setRetention(Number(order.retention) || 0);

    setPayTermVal1(Number(order.payment_terms_value_1) || 0);
    setPayTermUnit1(order.payment_terms_unit_1 || "%");
    setPayTermType1(order.payment_terms_type_1 || "Advance");
    setPayTermVal2(Number(order.payment_terms_value_2) || 0);
    setPayTermUnit2(order.payment_terms_unit_2 || "%");
    setPayTermType2(order.payment_terms_type_2 || "Credit");

    setDeliveryTerms(order.delivery_terms || "Immediately");
    setOrderStatus(order.status || "Active");

    setBillingAddress(order.billing_address || "Purchase");
    setDeliveryAddress(order.delivery_address || "Purchase");
    setVendorAddress(order.vendor_address || "Purchase");

    setBillingContact(order.billing_contact || "");
    setDeliveryContact(order.delivery_contact || "");
    setVendorContact(order.vendor_contact || "");

    setRemarks(order.remarks || "");

    // Unpack requirement_details metadata for Sales Order
    if (order.requirement_details) {
      try {
        const meta = typeof order.requirement_details === "string" ? JSON.parse(order.requirement_details) : order.requirement_details;
        if (meta) {
          if (meta.work_order_no) setWorkOrderNo(meta.work_order_no);
          if (meta.quotation_no) setQuotationNo(meta.quotation_no);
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
          if (Array.isArray(meta.elements)) {
            setElementsList(meta.elements);
          }
        }
      } catch {}
    }

    // Load lines
    if (order.lines && order.lines.length > 0) {
      setItemsList(order.lines.map((l: any, idx: number) => {
        const lQty = getDynamicOrderLineQty(l, order);
        return {
          id: l.id || `line-${idx}`,
          order_type: l.order_type || "Inclusive",
          item: l.work_type_name,
          uom: l.uom || "Nos",
          qty: lQty,
          rate: Number(l.rate) || 0,
          total: lQty * (Number(l.rate) || 0),
          sgst: Number(l.sgst) || 0,
          cgst: Number(l.cgst) || 0,
          igst: Number(l.igst) || 0,
          production: Number(l.production) || (lQty * (Number(l.rate) || 0)),
          supply: Number(l.supply) || 0,
          erection: Number(l.erection) || 0,
          desc: l.description || "",
          hsnCode: l.hsn_code || "68109100",
          stage: l.stage || "UNCLASSIFIED",
          resourceCategory: l.resource_category || "UNCLASSIFIED"
        };
      }));
    } else {
      setItemsList([]);
    }

    setView("form");
  };

  const handleOpenPrintList = (order: any) => {
    const rawParty = order.supplier || order.contractor;
    setSelectedPrintOrder({
      ...order,
      party: rawParty ? {
        name: rawParty.company_name || rawParty.name || rawParty.contractor_name || "Unnamed Party",
        address: rawParty.address || "N/A",
        contactPerson: rawParty.contact_person || rawParty.contactPerson || "N/A",
        mobile: rawParty.mobile || rawParty.phone || "N/A",
        email: rawParty.email || "N/A",
        gst: rawParty.gst || rawParty.gst_details || "URP",
        pan: rawParty.pan || "N/A"
      } : null
    });
    setPreviewModalOpen(true);
  };

  const handlePrint = () => {
    const printContent = document.getElementById("print-area")?.innerHTML;
    if (!printContent) return;

    const iframe = document.createElement("iframe");
    iframe.style.position = "absolute";
    iframe.style.width = "0px";
    iframe.style.height = "0px";
    iframe.style.border = "none";
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(`
        <html>
          <head>
            <title>Print Order</title>
            <style>
              @import url('https://cdn.jsdelivr.net/npm/tailwindcss@2.2.19/dist/tailwind.min.css');
              body {
                font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
                padding: 10px;
                background: white;
                color: black;
                font-size: 11px;
              }
              table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
              th, td { border: 1px solid #000 !important; padding: 6px; font-size: 11px; color: black !important; }
              .bg-slate-50 dark:bg-slate-900 { background-color: #f8fafc !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
              .bg-slate-100 dark:bg-slate-800, th { background-color: #5b9bd5 !important; color: white !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
              .font-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace !important; }
              .border { border: 1px solid #000 !important; }
              .border-r { border-right: 1px solid #000 !important; }
              .border-b { border-bottom: 1px solid #000 !important; }
              .border-t { border-top: 1px solid #000 !important; }
              .divide-x > * + * { border-left: 1px solid #000 !important; }
              .divide-y > * + * { border-top: 1px solid #000 !important; }
              
              @page {
                size: A4;
                margin: 15mm 10mm 15mm 10mm;
              }
            </style>
          </head>
          <body>
            <div>${printContent}</div>
            <script>
              window.onload = function() {
                window.print();
                setTimeout(function() {
                  window.parent.document.body.removeChild(iframe);
                }, 500);
              };
            </script>
          </body>
        </html>
      `);
      doc.close();
    }
  };

  const resetForm = () => {
    setEditingId(null);
    const today = new Date().toISOString().split("T")[0];
    setOrderDate(today);
    setCreationDate(today);
    setOrderNo("");
    setRefNo("");
    setWorkOrderNo("");
    setQuotationNo("");
    setCompany("VME Precast Products");
    setProjectId("");
    setPartyId("");
    setTcs(0);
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

  // Add Item to details (Generic for Labour / Purchase orders)
  const addItemToDetails = () => {
    if (!selectedItemName) {
      toast.error(voucherType === "Labour Work Order" ? "Please enter/select Work Name" : "Please enter/select Item Name");
      return;
    }

    const isPO = voucherType === "Purchase Order";
    const numQty = Number(itemQty) || 0;
    const hasFixed = numQty > 0;

    const newItem = {
      id: "item-" + Date.now(),
      order_type: "Inclusive",
      item: selectedItemName,
      uom: itemUom || (isPO ? "MT" : "Nos"),
      qty: hasFixed ? numQty : 0,
      has_fixed_qty: hasFixed,
      rate: itemRate || 0,
      total: (hasFixed ? numQty : 0) * (itemRate || 0),
      stage: itemStage,
      resourceCategory: itemResourceCategory,
      sgst,
      cgst,
      igst,
      production: (hasFixed ? numQty : 0) * (itemRate || 0),
      supply: 0,
      erection: 0,
      desc: itemDesc,
      hsnCode
    };

    setItemsList([...itemsList, newItem]);
    setSelectedItemName("");
    setItemQty(isPO ? 0 : 1);
    setItemRate(0);
    setItemStage("UNCLASSIFIED");
    setItemResourceCategory("UNCLASSIFIED");
    setItemDesc("");
    toast.success(
      isPO && !hasFixed 
        ? "Item added with Open Quantity (Weighbridge Section will apply in GRN)" 
        : "Line item added successfully"
    );
  };

  const handleClosePO = async (order: any) => {
    try {
      const { error } = await (supabase as any)
        .from("work_orders")
        .update({ status: "Closed" })
        .eq("id", order.id);
      if (error) console.warn("Supabase update error:", error);

      await closeConsolidatedOrder(order.id);
      queryClient.invalidateQueries({ queryKey: ["work_orders_all"] });
      queryClient.invalidateQueries({ queryKey: ["consolidated_purchase_orders"] });
      toast.success(`Purchase Order ${order.wo_number} closed successfully. It will no longer appear in GRN creation.`);
    } catch (err: any) {
      toast.error("Failed to close Purchase Order: " + (err.message || "Unknown error"));
    }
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
      capacity: 1,
      sgst: 9,
      cgst: 9,
      igst: 0,
      production: 0,
      supply: 0,
      erection: 0,
      desc: "",
      hsnCode: "68109100",
    });
    setItemModalOpen(true);
  };

  const handleOpenEditItemModal = (idx: number) => {
    setEditingItemIdx(idx);
    const it = itemsList[idx];
    const { capacity, unitRate } = parseCapacityAndRateFromProduct(it.item, it.unit_price, it.capacity);
    setItemModalForm({
      ...it,
      capacity: it.capacity || capacity || 1,
      unit_price: it.unit_price !== undefined ? it.unit_price : (it.rate && capacity > 1 ? Number((it.rate / capacity).toFixed(2)) : it.rate || 0)
    });
    setItemModalOpen(true);
  };

  const handleSaveItemModal = () => {
    if (!itemModalForm.item.trim()) {
      toast.error("Please enter or select a Product / Item Name");
      return;
    }
    const calcTotal = Number(itemModalForm.qty || 0) * Number(itemModalForm.rate || 0);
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

    // Auto-update budget production if currently zero
    if (budgetProduction === 0) {
      setBudgetProduction(calcTotal);
    }

    setItemModalOpen(false);
  };

  // Sales Order Elements Breakdown Handlers
  const handleOpenAddElementModal = () => {
    setEditingElementIdx(null);
    setElementModalForm({
      id: "elem-" + Date.now(),
      product_type: "Tanks",
      product_id: "TNK-" + Math.floor(100 + Math.random() * 900),
      product_name: "",
      product_rate: 15,
      capacity_qty: 12500,
      dimensions: "3x1.8x2.4",
      uom: "Nos",
      rate: 14,
      total: 0,
      sgst: 9,
      cgst: 9,
      igst: 0,
      delivery_date: deliveryDate || new Date().toISOString().split("T")[0],
      payment_exp_date: new Date().toISOString().split("T")[0],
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
    const computedTotal = Number(elementModalForm.capacity_qty || 1) * Number(elementModalForm.rate || 0);
    const resolved = {
      ...elementModalForm,
      total: elementModalForm.total || computedTotal,
    };

    if (editingElementIdx !== null) {
      const copy = [...elementsList];
      copy[editingElementIdx] = resolved;
      setElementsList(copy);
      toast.success("Element updated");
    } else {
      setElementsList([...elementsList, resolved]);
      toast.success("Element added to details");
    }
    setElementModalOpen(false);
  };

  const handleDeleteElement = (idx: number) => {
    setElementsList(elementsList.filter((_, i) => i !== idx));
    toast.success("Element removed");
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
        const prodIdPrefix = it.item.toLowerCase().includes("tank") ? "TNK" : (it.item.toLowerCase().includes("cover") ? "CSL" : "ELE");
        generated.push({
          id: `gen-${idx}-${i}-${Date.now()}`,
          product_type: it.item.toLowerCase().includes("tank") ? "Tanks" : "Precast Element",
          product_id: `${prodIdPrefix}-${Math.floor(100 + Math.random() * 900)}`,
          product_name: it.item,
          product_rate: it.rate || 15,
          capacity_qty: 1,
          dimensions: "Standard",
          uom: it.uom || "Nos",
          rate: it.rate || 0,
          total: Number(it.rate || 0),
          sgst: it.sgst || 9,
          cgst: it.cgst || 9,
          igst: it.igst || 0,
          delivery_date: deliveryDate || orderDate,
          payment_exp_date: deliveryDate || orderDate,
        });
      }
    });

    setElementsList(generated);
    toast.success(`Generated ${generated.length} element rows from order items!`);
  };

  // Filtered Elements List based on search input
  const filteredElements = useMemo(() => {
    const q = elementSearch.trim().toLowerCase();
    if (!q) return elementsList;
    return elementsList.filter(el =>
      [el.product_type, el.product_id, el.product_name, el.dimensions, el.uom, String(el.rate), String(el.total)]
        .filter(Boolean)
        .some(v => v.toLowerCase().includes(q))
    );
  }, [elementsList, elementSearch]);

  const handleCreateNewOrderClick = async () => {
    resetForm();
    setView("form");
    try {
      const { data } = await (supabase as any)
        .from("work_orders")
        .select("wo_number")
        .order("created_at", { ascending: false });
      
      let maxNum = 99; // start counting from 100
      if (data && data.length > 0) {
        data.forEach((row: any) => {
          const num = parseInt(row.wo_number, 10);
          if (!isNaN(num) && num > maxNum) {
            maxNum = num;
          }
        });
      }
      setOrderNo(String(maxNum + 1));
    } catch (err) {
      console.error("Failed to auto-generate order number:", err);
      setOrderNo(String(Math.floor(Math.random() * 900) + 100));
    }
  };

  const workOrderAccessor = (order: any, key: string) => {
    if (key === "wo_date") {
      return formatDateDMY(order.valid_from);
    }
    if (key === "created_at") {
      return formatDateDMY(order.created_at);
    }
    if (key === "supplier") {
      const rawParty = order.supplier || order.contractor;
      return rawParty?.company_name || rawParty?.name || rawParty?.contractor_name || "N/A";
    }
    if (key === "cost_centre") {
      return order.project?.factory_costcentre || order.project?.project_code || "—";
    }
    if (key === "total") {
      const isPO = order.wo_type === "Purchase Order" || String(order.wo_type || "").toLowerCase().includes("purchase");
      if (isPO) {
        const lines = order.lines || [];
        const calcSub = lines.reduce((s: number, l: any) => s + (getDynamicOrderLineQty(l, order) * Number(l.rate || 0)), 0);
        return fmtExactINR(calcSub);
      }
      return fmtExactINR(order.total_amount || 0);
    }
    if (key === "status") {
      return order.status || "Active";
    }
    return String(order[key] || "");
  };

  const filteredOrderList = useMemo(() => {
    const base = orderList.filter((order: any) => {
      const matchType = listTypeFilter === "all" || order.wo_type === listTypeFilter;
      const matchStatus = listStatusFilter === "all" || (order.status || "Active") === listStatusFilter;
      const q = listSearch.trim().toLowerCase();
      const rawParty = order.supplier || order.contractor;
      const partyName = rawParty?.company_name || rawParty?.name || rawParty?.contractor_name || "";
      const projName = order.project?.project_name || "";
      const matchSearch =
        !q ||
        [order.wo_number, order.wo_type, partyName, projName]
          .filter(Boolean)
          .some((v: string) => v.toLowerCase().includes(q));
      return matchType && matchStatus && matchSearch;
    });

    return applyColumnFilters(base, listColState, workOrderAccessor);
  }, [orderList, listSearch, listTypeFilter, listStatusFilter, listColState]);

  return (
    <div className="min-h-screen bg-background pb-20">
      <PageHeader
        title={view === "form" ? (isSalesOrder ? "Sales Order Details" : "Purchase/Service Order Details") : "Purchase/Service Order"}
        subtitle={view === "form" ? "Create custom orders with detailed tax, items, and billing logistics" : "Manage purchase, service, and sales orders"}
        actions={
          view === "list" ? (
            <Button size="sm" onClick={handleCreateNewOrderClick} className="gap-1.5 bg-primary text-primary-foreground font-semibold">
              <Plus className="h-3.5 w-3.5" /> Create New Order
            </Button>
          ) : (
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setView("list")}>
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
                <span className="font-semibold text-sm text-foreground">Orders List</span>
                <span className="text-xs text-muted-foreground">({filteredOrderList.length} of {orderList.length})</span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                <div className="relative w-full sm:w-60">
                  <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                  <Input
                    placeholder="Search order #, supplier, project..."
                    value={listSearch}
                    onChange={(e) => setListSearch(e.target.value)}
                    className="h-8 pl-8 text-xs bg-background"
                  />
                </div>

                <Select value={listTypeFilter} onValueChange={setListTypeFilter}>
                  <SelectTrigger className="h-8 w-36 text-xs bg-background">
                    <SelectValue placeholder="All Order Types" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Order Types</SelectItem>
                    {VOUCHER_TYPE_OPTIONS.map((vt) => (
                      <SelectItem key={vt} value={vt}>{vt}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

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
                    <ColumnFilterHeader label="Order Type" columnKey="wo_type" data={orderList} accessor={workOrderAccessor} state={listColState} onStateChange={setListColState} />
                  </TableHead>
                  <TableHead className="border-r border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-300">
                    <ColumnFilterHeader label="Party / Client" columnKey="supplier" data={orderList} accessor={workOrderAccessor} state={listColState} onStateChange={setListColState} />
                  </TableHead>
                  <TableHead className="border-r border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-300">
                    <ColumnFilterHeader label="Order Date" columnKey="wo_date" data={orderList} accessor={workOrderAccessor} state={listColState} onStateChange={setListColState} />
                  </TableHead>
                  <TableHead className="border-r border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-300">
                    <ColumnFilterHeader label="Creation Date" columnKey="created_at" data={orderList} accessor={workOrderAccessor} state={listColState} onStateChange={setListColState} />
                  </TableHead>
                  <TableHead className="border-r border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-300">
                    <ColumnFilterHeader label="CostCentre" columnKey="cost_centre" data={orderList} accessor={workOrderAccessor} state={listColState} onStateChange={setListColState} />
                  </TableHead>
                  <TableHead className="text-right border-r border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-300">
                    <ColumnFilterHeader label="Total" columnKey="total" data={orderList} accessor={workOrderAccessor} state={listColState} onStateChange={setListColState} className="justify-end" />
                  </TableHead>
                  <TableHead className="w-[140px] border-r border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-300">
                    <ColumnFilterHeader label="Status" columnKey="status" data={orderList} accessor={workOrderAccessor} state={listColState} onStateChange={setListColState} />
                  </TableHead>
                  <TableHead className="w-[100px] text-right font-bold text-slate-700 dark:text-slate-300">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow><TableCell colSpan={9} className="text-center py-6 text-slate-500 dark:text-slate-400">Loading...</TableCell></TableRow>
                ) : filteredOrderList.map((order: any) => {
                  const rawParty = order.supplier || order.contractor;
                  const partyName = rawParty?.company_name || rawParty?.name || rawParty?.contractor_name || "N/A";
                  
                  return (
                    <TableRow key={order.id} className="hover:bg-muted/10 text-xs border-b border-slate-200 dark:border-slate-700">
                      <td className="font-mono font-medium text-slate-600 dark:text-slate-400 border-r border-slate-200 dark:border-slate-700 p-2.5">
                        <button
                          type="button"
                          onClick={() => handleOpenPrintList(order)}
                          className="font-bold text-sky-600 dark:text-sky-400 hover:text-sky-800 dark:hover:text-sky-300 hover:underline cursor-pointer text-left transition-colors font-mono"
                          title="Click to preview Work Order"
                        >
                          {order.wo_number}
                        </button>
                      </td>
                      <td className="text-slate-600 dark:text-slate-400 border-r border-slate-200 dark:border-slate-700 p-2.5">
                        <Badge variant="outline" className={order.wo_type === "Sales Order" ? "border-primary text-primary font-semibold" : ""}>
                          {order.wo_type}
                        </Badge>
                      </td>
                      <td className="font-medium text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700 p-2.5">{partyName}</td>
                      <td className="text-slate-500 dark:text-slate-400 font-mono border-r border-slate-200 dark:border-slate-700 p-2.5">{formatDateDMY(order.valid_from)}</td>
                      <td className="text-slate-500 dark:text-slate-400 font-mono border-r border-slate-200 dark:border-slate-700 p-2.5">
                        <span className="flex items-center gap-1.5" title={`System Creation Date: ${formatDateDMY(order.created_at)}`}>
                          <Clock className="w-3 h-3 text-muted-foreground shrink-0" />
                          {formatDateDMY(order.created_at)}
                        </span>
                      </td>
                      <td className="text-slate-600 dark:text-slate-400 font-medium border-r border-slate-200 dark:border-slate-700 p-2.5">{order.project?.project_name || "N/A"}</td>
                      <td className="text-right font-semibold font-mono border-r border-slate-200 dark:border-slate-700 p-2.5">
                        {(() => {
                          const isPO = order.wo_type === "Purchase Order" || String(order.wo_type || "").toLowerCase().includes("purchase");
                          const orderDisplayTotal = isPO
                            ? (order.lines || []).reduce((s: number, l: any) => s + (getDynamicOrderLineQty(l, order) * Number(l.rate || 0)), 0)
                            : Number(order.total_estimated_value || 0);
                          return `₹${orderDisplayTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`;
                        })()}
                      </td>
                      <td className="border-r border-slate-200 dark:border-slate-700 p-2.5">
                        <Badge 
                          className={`
                            border-0 font-semibold px-2 py-0.5 rounded-sm text-[10px] 
                            ${order.status === "Approved" ? "bg-teal-100 text-teal-700 hover:bg-teal-100" : ""}
                            ${order.status === "Active" ? "bg-blue-100 text-blue-700 dark:text-blue-400 hover:bg-blue-100" : ""}
                            ${order.status === "Verified" ? "bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-400 hover:bg-red-100 dark:bg-red-900/40" : ""}
                            ${order.status === "Closed" ? "bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200 hover:bg-slate-200" : ""}
                            ${!["Approved", "Active", "Verified", "Closed"].includes(order.status) ? "bg-muted text-muted-foreground hover:bg-muted" : ""}
                          `}
                        >
                          {order.status || "Active"}
                        </Badge>
                      </td>
                      <td className="text-right flex justify-end items-center gap-1.5 p-2.5">
                        {order.status !== "Closed" && (order.wo_type === "Purchase Order" || !order.wo_type?.toLowerCase().includes("sales")) && (
                          <Button 
                            variant="outline" 
                            size="sm" 
                            onClick={() => handleClosePO(order)} 
                            className="h-7 px-2 text-xs border-amber-500/60 text-amber-600 hover:bg-amber-50 hover:text-amber-700 dark:hover:bg-amber-950/40 font-medium"
                            title="Close this Purchase Order (it will no longer appear in GRN creation)"
                          >
                            <Lock className="h-3 w-3 mr-1" /> Close PO
                          </Button>
                        )}
                        <Button variant="ghost" size="icon" onClick={() => handleEditOrder(order)} className="h-7 w-7 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800">
                          <Edit3 className="h-3.5 w-3.5 text-primary" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => handleOpenPrintList(order)} className="h-7 w-7 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800">
                          <Printer className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </TableRow>
                  );
                })}
                {!isLoading && filteredOrderList.length === 0 && (
                  <TableRow><TableCell colSpan={9} className="text-center py-12 text-muted-foreground text-sm">No orders found matching the filter criteria.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        ) : isSalesOrder ? (
          /* ========================================================================= */
          /* SALES ORDER DEDICATED VIEW (WITH PROJECT THEME & BRAND COLORS)            */
          /* ========================================================================= */
          <div className="space-y-6">
            
            {/* CARD 1: BASIC INFORMATION */}
            <Card className="border border-border rounded-sm overflow-hidden shadow-xs">
              <div className="bg-primary text-primary-foreground px-6 py-3 flex items-center justify-between">
                <h3 className="font-bold text-[13px] font-mono uppercase tracking-[0.15em]">Basic Information</h3>
                <Badge className="bg-primary-foreground/10 text-primary-foreground uppercase text-[10px] tracking-wide border-0 font-mono">Voucher Details</Badge>
              </div>
              <CardContent className="p-6 space-y-5 bg-card">
                {/* Row 1: Voucher Type, Order No, Order Date, SO Creation Date, Work Order No, Quotation No */}
                <div className="grid grid-cols-1 md:grid-cols-6 gap-4">
                  <div className="space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold">Voucher Type *</Label>
                    <Select value={voucherType} onValueChange={setVoucherType}>
                      <SelectTrigger className="h-9 bg-background"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {VOUCHER_TYPE_OPTIONS.map((v) => (
                          <SelectItem key={v} value={v} className="text-xs">{v}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold">Order No</Label>
                    <Input
                      readOnly
                      className="h-9 bg-muted/40 font-mono font-bold text-foreground cursor-not-allowed border-border/80 select-none"
                      placeholder="Auto-generated"
                      value={orderNo}
                    />
                  </div>
                  <div className="space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold">{orderDateLabel}</Label>
                    <Input type="date" className="h-9 bg-background" value={orderDate} onChange={e => setOrderDate(e.target.value)} />
                  </div>
                  <div className="space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold flex items-center gap-1">
                      <span>{creationDateLabel}</span>
                      <Lock className="w-3 h-3 text-muted-foreground" />
                    </Label>
                    <Input
                      type="date"
                      readOnly
                      disabled
                      className="h-9 bg-muted/40 font-mono text-muted-foreground cursor-not-allowed border-border/80 select-none"
                      value={creationDate}
                      title="System generated timestamp - non-editable"
                    />
                  </div>
                  <div className="space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold">Work Order No</Label>
                    <Input className="h-9 bg-background" placeholder="e.g. 800732" value={workOrderNo} onChange={e => setWorkOrderNo(e.target.value)} />
                  </div>
                  <div className="space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold">Quotation No</Label>
                    <Input className="h-9 bg-background" placeholder="Enter Quotation No" value={quotationNo} onChange={e => setQuotationNo(e.target.value)} />
                  </div>
                </div>

                {/* Row 2: Company, Client (with action buttons), Project */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                  <div className="md:col-span-4 space-y-1.5">
                    <Label className="text-xs font-semibold">Company</Label>
                    <Input className="h-9 bg-background" placeholder="VME Precast Products" value={company} onChange={e => setCompany(e.target.value)} />
                  </div>
                  <div className="md:col-span-5 space-y-1.5">
                    <Label className="text-xs font-semibold flex justify-between">Client *</Label>
                    <div className="flex items-center gap-1.5">
                      <div className="flex-1">
                        <SearchableCreatableSelect
                          value={partyId}
                          onValueChange={setPartyId}
                          options={partyOptions}
                          placeholder="Select Client (e.g. Sri Balaji Casting Pvt Ltd)"
                          onCreate={handleCreateParty}
                        />
                      </div>
                      <Button
                        type="button"
                        size="icon"
                        variant="default"
                        title="Refresh Clients List"
                        className="h-9 w-9 bg-primary text-primary-foreground hover:bg-primary/90 shrink-0 rounded-sm"
                        onClick={() => { refetchSubcon(); toast.info("Client list refreshed"); }}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="default"
                        title="Add New Client"
                        className="h-9 w-9 bg-primary text-primary-foreground hover:bg-primary/90 shrink-0 rounded-sm"
                        onClick={() => setQuickAddClientOpen(true)}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="default"
                        title="Edit Selected Client"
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
                      placeholder="Select Project (e.g. 2002 - Tanks-Factory)"
                      onCreate={handleCreateProject}
                    />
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
                <h3 className="font-bold text-[13px] font-mono uppercase tracking-[0.15em]">Address / Contact Information</h3>
                <Badge className="bg-primary-foreground/10 text-primary-foreground uppercase text-[10px] tracking-wide border-0 font-mono">Logistics</Badge>
              </div>
              <CardContent className="p-6 space-y-4 bg-card">
                {/* Row 1: Addresses */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Billing Address</Label>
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
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Delivery Address</Label>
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
                  </div>
                </div>

                {/* Row 2: Contacts */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Billing Contact</Label>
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
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Delivery Contact</Label>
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
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* CARD 3: ORDER BREAKUP INFORMATION */}
            <Card className="border border-border rounded-sm overflow-hidden shadow-xs">
              <div className="bg-primary text-primary-foreground px-6 py-3 flex items-center justify-between">
                <h3 className="font-bold text-[13px] font-mono uppercase tracking-[0.15em]">Order Breakup Information</h3>
                <Badge className="bg-primary-foreground/10 text-primary-foreground uppercase text-[10px] tracking-wide border-0 font-mono">Cost Breakup</Badge>
              </div>
              <CardContent className="p-6 space-y-5 bg-card">
                {/* Budget */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-foreground tracking-wide">Budget</h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs text-muted-foreground">Production</Label>
                      <Input type="number" className="h-9 bg-background font-mono" placeholder="562500" value={budgetProduction} onChange={e => setBudgetProduction(Number(e.target.value))} />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs text-muted-foreground">Transport</Label>
                      <Input type="number" className="h-9 bg-background font-mono" placeholder="0" value={budgetTransport} onChange={e => setBudgetTransport(Number(e.target.value))} />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs text-muted-foreground">Erection</Label>
                      <Input type="number" className="h-9 bg-background font-mono" placeholder="0" value={budgetErection} onChange={e => setBudgetErection(Number(e.target.value))} />
                    </div>
                  </div>
                </div>

                {/* Actual */}
                <div className="space-y-2 pt-2 border-t border-border">
                  <h4 className="text-xs font-bold text-foreground tracking-wide">Actual</h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs text-muted-foreground">Production</Label>
                      <Input className="h-9 bg-background font-mono" placeholder="Production value" value={actualProduction} onChange={e => setActualProduction(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs text-muted-foreground">Transport</Label>
                      <Input className="h-9 bg-background font-mono" placeholder="Transport value" value={actualTransport} onChange={e => setActualTransport(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs text-muted-foreground">Erection</Label>
                      <Input className="h-9 bg-background font-mono" placeholder="Erection value" value={actualErection} onChange={e => setActualErection(e.target.value)} />
                    </div>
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
                      <>
                        <TableRow key={it.id || idx} className="hover:bg-muted/10 text-xs border-b border-border">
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
                        {/* Subline Row for Product Name / Spec */}
                        <TableRow className="bg-muted/5 border-b border-border">
                          <TableCell colSpan={12} className="py-2 px-6 text-xs text-muted-foreground">
                            <span className="font-semibold text-foreground">{it.item}</span>
                            {it.desc && <span className="ml-2 italic text-muted-foreground">— {it.desc}</span>}
                          </TableCell>
                        </TableRow>
                      </>
                    ))}
                    {itemsList.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={12} className="text-center py-10 text-muted-foreground text-xs">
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

            {/* CARD 5: PRODUCT / ELEMENTS DETAILS TABLE */}
            <Card className="border border-border rounded-sm overflow-hidden shadow-xs">
              <div className="bg-primary text-primary-foreground px-6 py-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4" />
                  <h3 className="font-bold text-[13px] font-mono uppercase tracking-[0.15em]">Product / Elements Details</h3>
                  <Badge className="bg-primary-foreground/15 text-primary-foreground uppercase text-[10px] tracking-wide border-0 font-mono">
                    {filteredElements.length} Elements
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
                    Auto-Generate
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 text-xs gap-1.5 bg-primary-foreground/20 hover:bg-primary-foreground/30 text-primary-foreground font-semibold border-0"
                    onClick={handleOpenAddElementModal}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Element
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
                        <TableCell colSpan={15} className="text-center py-8 text-muted-foreground text-xs">
                          No precast elements details added yet. Click <span className="font-semibold text-primary">"Auto-Generate"</span> or <span className="font-semibold text-primary">"+ Add Element"</span> to populate rows.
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
        ) : (
          /* ========================================================================= */
          /* GENERIC ORDER CREATION VIEW (LABOUR WORK ORDER / PURCHASE / SERVICE)       */
          /* ========================================================================= */
          <div className="space-y-6">
            {/* SECTION 1 — BASIC INFORMATION (Blue header band card) */}
            <Card className="border border-border rounded-sm overflow-hidden">
              <div className="bg-primary text-primary-foreground px-6 py-3 flex items-center justify-between">
                <h3 className="font-bold text-[13px] font-mono uppercase tracking-[0.15em]">Basic Information</h3>
                <Badge className="bg-primary-foreground/10 text-primary-foreground uppercase text-[10px] tracking-wide border-0 font-mono">Voucher Details</Badge>
              </div>
              <CardContent className="p-6 space-y-5 bg-card">
                {/* Row 1: Voucher Type, Order No, Order Date, Order Creation Date, Ref No, Project */}
                <div className="grid grid-cols-1 md:grid-cols-6 gap-4">
                  <div className="space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold">Voucher Type *</Label>
                    <Select value={voucherType} onValueChange={setVoucherType}>
                      <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {VOUCHER_TYPE_OPTIONS.map((v) => (
                          <SelectItem key={v} value={v}>{v}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold">Order No</Label>
                    <Input
                      readOnly
                      className="h-9 bg-muted/40 font-mono font-bold text-foreground cursor-not-allowed border-border/80 select-none"
                      placeholder="Auto-generated"
                      value={orderNo}
                    />
                  </div>
                  <div className="space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold">{orderDateLabel}</Label>
                    <Input type="date" className="h-9" value={orderDate} onChange={e => setOrderDate(e.target.value)} />
                  </div>
                  <div className="space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold flex items-center gap-1">
                      <span>{creationDateLabel}</span>
                      <Lock className="w-3 h-3 text-muted-foreground" />
                    </Label>
                    <Input
                      type="date"
                      readOnly
                      disabled
                      className="h-9 bg-muted/40 font-mono text-muted-foreground cursor-not-allowed border-border/80 select-none"
                      value={creationDate}
                      title="System generated timestamp - non-editable"
                    />
                  </div>
                  <div className="space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold">Ref No</Label>
                    <Input className="h-9" placeholder="Enter the ref no" value={refNo} onChange={e => setRefNo(e.target.value)} />
                  </div>
                  <div className="space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold">Project</Label>
                    <SearchableCreatableSelect
                      value={projectId}
                      onValueChange={setProjectId}
                      options={projectSelectOptions}
                      placeholder="Select Project"
                      onCreate={handleCreateProject}
                    />
                  </div>
                </div>

                {/* Row 2 */}
                <div className="grid grid-cols-1 md:grid-cols-6 gap-4">
                  <div className="space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold">Invoice to</Label>
                    <SearchableCreatableSelect
                      value={invoiceTo}
                      onValueChange={setInvoiceTo}
                      options={invoiceOptions}
                      placeholder="Invoice location"
                      onCreate={handleCreateInvoiceTo}
                    />
                  </div>
                  <div className="space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold">Delivery to</Label>
                    <SearchableCreatableSelect
                      value={deliveryTo}
                      onValueChange={setDeliveryTo}
                      options={deliveryToOptionsList}
                      placeholder="Delivery location"
                      onCreate={handleCreateDeliveryTo}
                    />
                  </div>
                  <div className="md:col-span-2 space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold flex justify-between">{partyLabel} *</Label>
                    <SearchableCreatableSelect
                      value={partyId}
                      onValueChange={setPartyId}
                      options={partyOptions}
                      placeholder={`Select ${partyLabel}`}
                      onCreate={handleCreateParty}
                    />
                  </div>
                  <div className="space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold">TCS (%)</Label>
                    <Input type="number" className="h-9" value={tcs} onChange={e => setTcs(Number(e.target.value))} />
                  </div>
                  <div className="space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold">TDS (%)</Label>
                    <Input type="number" className="h-9" value={tds} onChange={e => setTds(Number(e.target.value))} />
                  </div>
                </div>

                {/* Row 3 */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                  <div className="md:col-span-6 space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold">Payment Terms *</Label>
                    <div className="flex gap-1 items-center bg-muted/20 p-2 rounded-sm border border-border">
                      <Input type="number" className="h-8 w-16 text-center" value={payTermVal1} onChange={e => setPayTermVal1(Number(e.target.value))} />
                      <Select value={payTermUnit1} onValueChange={setPayTermUnit1}>
                        <SelectTrigger className="h-8 w-[70px]"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="%">%</SelectItem>
                          <SelectItem value="Days">Days</SelectItem>
                          <SelectItem value="Rs.">Rs.</SelectItem>
                        </SelectContent>
                      </Select>
                      <Select value={payTermType1} onValueChange={setPayTermType1}>
                        <SelectTrigger className="h-8 w-[140px]"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Advance">Advance</SelectItem>
                          <SelectItem value="Credit">Credit</SelectItem>
                          <SelectItem value="PDC">PDC</SelectItem>
                          <SelectItem value="On Completion">On Completion</SelectItem>
                          <SelectItem value="After Bill Received">After Bill Received</SelectItem>
                        </SelectContent>
                      </Select>
                      <span className="text-xs font-bold text-muted-foreground px-1">Bal</span>
                      <Input type="number" className="h-8 w-16 text-center" value={payTermVal2} onChange={e => setPayTermVal2(Number(e.target.value))} />
                      <Select value={payTermUnit2} onValueChange={setPayTermUnit2}>
                        <SelectTrigger className="h-8 w-[70px]"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="%">%</SelectItem>
                          <SelectItem value="Days">Days</SelectItem>
                          <SelectItem value="Rs.">Rs.</SelectItem>
                        </SelectContent>
                      </Select>
                      <Select value={payTermType2} onValueChange={setPayTermType2}>
                        <SelectTrigger className="h-8 w-[150px]"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Before Dispatch">Before Dispatch</SelectItem>
                          <SelectItem value="Credit">Credit</SelectItem>
                          <SelectItem value="Against Proforma">Against Proforma</SelectItem>
                          <SelectItem value="After Completion">After Completion</SelectItem>
                          <SelectItem value="After Bill Received">After Bill Received</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="md:col-span-3 space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold">Delivery Terms *</Label>
                    <SearchableCreatableSelect
                      value={deliveryTerms}
                      onValueChange={setDeliveryTerms}
                      options={deliveryTermsOptionsList}
                      placeholder="Select delivery terms"
                      onCreate={handleCreateDeliveryTerm}
                    />
                  </div>
                  <div className="md:col-span-3 space-y-1.5 flex flex-col justify-end">
                    <Label className="text-xs font-semibold">Order Status</Label>
                    <Select value={orderStatus} onValueChange={setOrderStatus}>
                      <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {STATUS_OPTIONS.map(s => (
                          <SelectItem key={s} value={s}>{s}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Row 4 — Addresses */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Billing Address</Label>
                    <div className="flex gap-1.5">
                      <div className="flex-1">
                        <SearchableCreatableSelect
                          value={billingAddress}
                          onValueChange={setBillingAddress}
                          options={addrOptionsList}
                          placeholder="Select Billing Address"
                          onCreate={handleCreateAddress}
                        />
                      </div>
                      <Button variant="outline" size="icon" className="h-9 w-9 text-primary border-input hover:bg-accent/10" onClick={() => { setAddrDetail(billingAddress); setAddrModalOpen(true); }}>
                        <Info className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Delivery Address</Label>
                    <div className="flex gap-1.5">
                      <div className="flex-1">
                        <SearchableCreatableSelect
                          value={deliveryAddress}
                          onValueChange={setDeliveryAddress}
                          options={addrOptionsList}
                          placeholder="Select Delivery Address"
                          onCreate={handleCreateAddress}
                        />
                      </div>
                      <Button variant="outline" size="icon" className="h-9 w-9 text-primary border-input hover:bg-accent/10" onClick={() => { setAddrDetail(deliveryAddress); setAddrModalOpen(true); }}>
                        <Info className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">{partyLabel} Address</Label>
                    <div className="flex gap-1.5">
                      <div className="flex-1">
                        <SearchableCreatableSelect
                          value={vendorAddress}
                          onValueChange={setVendorAddress}
                          options={addrOptionsList}
                          placeholder={`Select ${partyLabel} Address`}
                          onCreate={handleCreateAddress}
                        />
                      </div>
                      <Button variant="outline" size="icon" className="h-9 w-9 text-primary border-input hover:bg-accent/10" onClick={() => { setAddrDetail(vendorAddress); setAddrModalOpen(true); }}>
                        <Info className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>

                {/* Row 5 — Contacts */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Billing Contact</Label>
                    <div className="flex gap-1.5">
                      <div className="flex-1">
                        <SearchableCreatableSelect
                          value={billingContact}
                          onValueChange={setBillingContact}
                          options={contactOptionsList}
                          placeholder="Select Billing Contact"
                          onCreate={handleCreateContact}
                        />
                      </div>
                      <Button variant="outline" size="icon" className="h-9 w-9 text-primary border-input hover:bg-accent/10" onClick={() => { setAddrDetail(billingContact); setAddrModalOpen(true); }}>
                        <Info className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Delivery Contact</Label>
                    <div className="flex gap-1.5">
                      <div className="flex-1">
                        <SearchableCreatableSelect
                          value={deliveryContact}
                          onValueChange={setDeliveryContact}
                          options={contactOptionsList}
                          placeholder="Select Delivery Contact"
                          onCreate={handleCreateContact}
                        />
                      </div>
                      <Button variant="outline" size="icon" className="h-9 w-9 text-primary border-input hover:bg-accent/10" onClick={() => { setAddrDetail(deliveryContact); setAddrModalOpen(true); }}>
                        <Info className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">{partyLabel} Contact</Label>
                    <div className="flex gap-1.5">
                      <div className="flex-1">
                        <SearchableCreatableSelect
                          value={vendorContact}
                          onValueChange={setVendorContact}
                          options={contactOptionsList}
                          placeholder={`Select ${partyLabel} Contact`}
                          onCreate={handleCreateContact}
                        />
                      </div>
                      <Button variant="outline" size="icon" className="h-9 w-9 text-primary border-input hover:bg-accent/10" onClick={() => { setAddrDetail(vendorContact); setAddrModalOpen(true); }}>
                        <Info className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Remarks / Scope details</Label>
                  <Textarea className="h-16" placeholder="Enter remarks or scope details" value={remarks} onChange={e => setRemarks(e.target.value)} />
                </div>
              </CardContent>
            </Card>

            {/* SECTION 2 — ITEM ENTRY & DETAILS (SINGLE UNIFIED VIEW) */}
            <Card className="border border-border rounded-sm overflow-hidden">
              <div className="bg-muted/15 border-b border-border px-6 py-3 flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    {voucherType === "Labour Work Order" ? "Work Scope & Line Items" : "Item Entry & Details"}
                  </span>
                  <span className="text-[11px] font-medium text-muted-foreground">
                    ({itemsList.length} {itemsList.length === 1 ? "item" : "items"})
                  </span>
                </div>
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Total: <span className="text-primary font-mono font-bold text-sm">₹{itemsList.reduce((acc: number, it: any) => acc + (Number(it.qty) * Number(it.rate)), 0).toLocaleString("en-IN")}</span>
                </div>
              </div>

              <div className="p-6 space-y-6">
                {/* 1. Add Line Item Entry Form */}
                <div className="p-4 bg-muted/20 border border-border/80 rounded-sm space-y-4">
                  {/* Labour Category Quick-Picker for Labour Work Orders */}
                  {voucherType === "Labour Work Order" && (
                    <div className="p-3.5 bg-primary/5 rounded-lg border border-primary/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-2">
                      <div className="space-y-0.5">
                        <Label className="text-xs font-bold text-primary">Predefined Labour Categories</Label>
                        <p className="text-[11px] text-muted-foreground">
                          Select from official categories (Designation - Per Day Salary) to automatically fill scope, UOM, and hourly rate.
                        </p>
                      </div>
                      <div className="w-full sm:w-80">
                        <Select
                          onValueChange={(catId) => {
                            const match = LABOUR_CATEGORIES.find((c) => c.id === catId);
                            if (match) {
                              setSelectedItemName(match.label);
                              setItemUom("Hrs");
                              setItemRate(match.perHourSalary);
                              setItemDesc(`${match.designation} work @ ₹${match.perDaySalary}/Day (₹${match.perHourSalary}/Hr)`);
                            }
                          }}
                        >
                          <SelectTrigger className="h-9 text-xs bg-background">
                            <SelectValue placeholder="Choose Labour Category..." />
                          </SelectTrigger>
                          <SelectContent className="max-h-[280px] overflow-y-auto">
                            {LABOUR_CATEGORIES.map((cat) => (
                              <SelectItem key={cat.id} value={cat.id}>
                                <div className="flex items-center justify-between gap-3 text-xs w-full">
                                  <span className="font-bold">{cat.label}</span>
                                  <span className="text-[11px] text-muted-foreground font-mono">
                                    ₹{cat.perDaySalary}/Day • ₹{cat.perHourSalary}/Hr
                                  </span>
                                </div>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}

                  {/* Form Inputs Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">
                        {voucherType === "Labour Work Order" ? "Work Name / Scope *" : "Item Selection / Work Name *"}
                      </Label>
                      {voucherType === "Labour Work Order" ? (
                        <Input 
                          placeholder="e.g. Welder - 1000" 
                          value={selectedItemName} 
                          onChange={e => setSelectedItemName(e.target.value)} 
                          className="h-9 bg-background text-xs"
                        />
                      ) : (
                        <Popover open={itemDropdownOpen} onOpenChange={setItemDropdownOpen}>
                          <PopoverTrigger asChild>
                            <div className="relative">
                              <Input 
                                placeholder="Search or select raw material..." 
                                value={selectedItemName} 
                                onChange={e => {
                                  setSelectedItemName(e.target.value);
                                  setItemSearch(e.target.value);
                                  if (!itemDropdownOpen) setItemDropdownOpen(true);
                                }} 
                                onClick={() => setItemDropdownOpen(true)}
                                className="h-9 bg-background text-xs font-medium pr-8"
                              />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setItemDropdownOpen(prev => !prev);
                                }}
                                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5"
                                tabIndex={-1}
                              >
                                <ChevronDown className="h-4 w-4 opacity-70" />
                              </button>
                            </div>
                          </PopoverTrigger>
                          <PopoverContent className="w-[320px] p-2" align="start">
                            <div className="relative mb-2">
                              <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                              <Input
                                value={itemSearch}
                                onChange={e => setItemSearch(e.target.value)}
                                placeholder="Search raw material name..."
                                className="h-8 pl-8 text-xs"
                                autoFocus
                              />
                            </div>
                            <div className="max-h-60 overflow-y-auto space-y-0.5">
                              {filteredRawMaterials.length === 0 ? (
                                <div className="py-4 text-center text-xs text-muted-foreground">
                                  No raw materials found.
                                  {itemSearch.trim() && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedItemName(itemSearch.trim());
                                        setItemDropdownOpen(false);
                                      }}
                                      className="block mx-auto mt-1 text-primary hover:underline font-semibold"
                                    >
                                      Use "{itemSearch.trim()}"
                                    </button>
                                  )}
                                </div>
                              ) : (
                                filteredRawMaterials.map(mat => (
                                  <button
                                    key={mat.id}
                                    type="button"
                                    onClick={() => {
                                      setSelectedItemName(mat.item_name);
                                      const u = mapInventoryUomToWoUom(mat.item_uom || undefined);
                                      if (u) setItemUom(u);
                                      setItemDropdownOpen(false);
                                      setItemSearch("");
                                    }}
                                    className={cn(
                                      "w-full flex items-center justify-between px-3 py-1.5 rounded text-xs text-left hover:bg-muted/80 transition-colors",
                                      selectedItemName === mat.item_name && "bg-primary/10 text-primary font-semibold"
                                    )}
                                  >
                                    <span className="truncate">{mat.item_name}</span>
                                    {selectedItemName === mat.item_name && (
                                      <Check className="h-3.5 w-3.5 text-primary shrink-0 ml-2" />
                                    )}
                                  </button>
                                ))
                              )}
                            </div>
                          </PopoverContent>
                        </Popover>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">UOM</Label>
                      <Select value={itemUom} onValueChange={setItemUom}>
                        <SelectTrigger className="h-9 bg-background"><SelectValue /></SelectTrigger>
                        <SelectContent className="max-h-[250px] overflow-y-auto">
                          <SelectItem value="Ton">Ton</SelectItem>
                          <SelectItem value="MT">MT</SelectItem>
                          <SelectItem value="Nos">Nos</SelectItem>
                          <SelectItem value="kilogram">kilogram</SelectItem>
                          <SelectItem value="Bags">Bags</SelectItem>
                          <SelectItem value="cubic meter">cubic meter</SelectItem>
                          <SelectItem value="Running Meter">Running Meter</SelectItem>
                          <SelectItem value="Square Feet">Square Feet</SelectItem>
                          <SelectItem value="Square Meter">Square Meter</SelectItem>
                          <SelectItem value="Hrs">Hrs</SelectItem>
                          <SelectItem value="Days">Days</SelectItem>
                          <SelectItem value="Lump Sum">Lump Sum</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-semibold">
                          {voucherType === "Labour Work Order" ? "Est. Hours / Quantity" : "Quantity"}
                        </Label>
                        {voucherType === "Purchase Order" && (
                          <span className="text-[10px] text-amber-600 font-medium">Optional (Open Qty)</span>
                        )}
                      </div>
                      <Input
                        type="number"
                        className="h-9 bg-background"
                        placeholder={voucherType === "Purchase Order" ? "Leave empty for Open Qty" : "0"}
                        value={itemQty === 0 && voucherType === "Purchase Order" ? "" : itemQty}
                        onChange={e => setItemQty(e.target.value === "" ? 0 : Number(e.target.value))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">
                        {voucherType === "Labour Work Order" ? "Applicable Rate (₹/Hr or ₹/Unit) *" : "Rate *"}
                      </Label>
                      <Input type="number" className="h-9 bg-background" value={itemRate} onChange={e => setItemRate(Number(e.target.value))} />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">SGST (%)</Label>
                      <Input type="number" className="h-9 bg-background" value={sgst} onChange={e => setSgst(Number(e.target.value))} />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">CGST (%)</Label>
                      <Input type="number" className="h-9 bg-background" value={cgst} onChange={e => setCgst(Number(e.target.value))} />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">IGST (%)</Label>
                      <Input type="number" className="h-9 bg-background" value={igst} onChange={e => setIgst(Number(e.target.value))} />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Sub-description / Remarks</Label>
                      <Input placeholder="e.g. Scope details or technical notes" className="h-9 bg-background" value={itemDesc} onChange={e => setItemDesc(e.target.value)} />
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <Button 
                      size="sm" 
                      className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold gap-1.5 h-9 px-4 cursor-pointer" 
                      onClick={addItemToDetails}
                    >
                      <Plus className="w-4 h-4" />
                      Add Line Item
                    </Button>
                  </div>
                </div>

                {/* 2. Items Table (Stage and Category removed) */}
                <div className="border border-border rounded-sm overflow-hidden">
                  <Table className="border-collapse border border-slate-200 dark:border-slate-700">
                    <TableHeader className="bg-muted/40">
                      <TableRow className="border-b border-slate-200 dark:border-slate-700">
                        <TableHead className="font-bold text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700">Item</TableHead>
                        <TableHead className="font-bold text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700">UOM</TableHead>
                        <TableHead className="font-bold text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700 text-right">Quantity</TableHead>
                        <TableHead className="font-bold text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700 text-right">Rate</TableHead>
                        <TableHead className="font-bold text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700 text-right">Total</TableHead>
                        <TableHead className="font-bold text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700 text-right">SGST (%)</TableHead>
                        <TableHead className="font-bold text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700 text-right">CGST (%)</TableHead>
                        <TableHead className="font-bold text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700 text-right">IGST (%)</TableHead>
                        <TableHead className="w-[80px] font-bold text-slate-700 dark:text-slate-300 text-center">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {itemsList.map((it: any) => (
                        <React.Fragment key={it.id}>
                          <TableRow className="hover:bg-muted/5 border-b border-slate-200 dark:border-slate-700 text-xs">
                            <TableCell className="font-medium text-slate-900 dark:text-slate-50 border-r border-slate-200 dark:border-slate-700 p-2.5">{it.item}</TableCell>
                            <TableCell className="border-r border-slate-200 dark:border-slate-700 p-2.5">{it.uom}</TableCell>
                            <TableCell className="text-right border-r border-slate-200 dark:border-slate-700 p-2.5">
                              {it.qty && it.qty > 0 ? (
                                it.qty
                              ) : (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                                  Open Qty
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-right border-r border-slate-200 dark:border-slate-700 p-2.5">₹{it.rate}</TableCell>
                            <TableCell className="text-right font-bold border-r border-slate-200 dark:border-slate-700 p-2.5">
                              {it.qty && it.qty > 0 ? `₹${(it.qty * it.rate).toLocaleString("en-IN")}` : `₹${it.rate} / ${it.uom || 'Unit'}`}
                            </TableCell>
                            <TableCell className="text-right border-r border-slate-200 dark:border-slate-700 p-2.5">{it.sgst}%</TableCell>
                            <TableCell className="text-right border-r border-slate-200 dark:border-slate-700 p-2.5">{it.cgst}%</TableCell>
                            <TableCell className="text-right border-r border-slate-200 dark:border-slate-700 p-2.5">{it.igst}%</TableCell>
                            <TableCell className="text-center p-2">
                              <Button variant="ghost" size="icon" onClick={() => deleteItem(it.id)} className="h-8 w-8 text-red-600 dark:text-red-400 hover:bg-red-50 dark:bg-red-950/30">
                                <Trash2 className="h-4 w-4 text-red-600 dark:text-red-400" />
                              </Button>
                            </TableCell>
                          </TableRow>
                          {it.desc && (
                            <TableRow className="bg-muted/5 border-0">
                              <TableCell colSpan={9} className="text-xs text-slate-500 dark:text-slate-400 italic pl-10 py-1.5 border-0">
                                — {it.desc}
                              </TableCell>
                            </TableRow>
                          )}
                        </React.Fragment>
                      ))}
                      {itemsList.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={9} className="text-center py-8 text-slate-400">
                            No items added yet. Use the form above to add line items to this order.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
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

      {/* ========================================================================= */}
      {/* DIALOGS & MODALS                                                          */}
      {/* ========================================================================= */}

      {/* 1. SALES ORDER: ADD / EDIT ITEM MODAL */}
      <Dialog open={itemModalOpen} onOpenChange={setItemModalOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-primary" />
              {editingItemIdx !== null ? "Edit Sales Order Item" : "Add New Item to Sales Order"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            {/* Library Picker */}
            <div className="space-y-1.5 bg-muted/20 p-2.5 rounded-sm border border-border">
              <Label className="text-xs font-semibold text-foreground">Select from Precast Library Catalog</Label>
              <Select
                value={itemModalForm.selected_product_id || ""}
                onValueChange={(prodId) => {
                  const match = libraryProducts.find(p => p.id === prodId);
                  if (match) {
                    const { capacity, unitRate, calculatedTotalRate } = parseCapacityAndRateFromProduct(match);
                    const q = Number(itemModalForm.qty) || 1;
                    setItemModalForm(prev => ({
                      ...prev,
                      selected_product_id: prodId,
                      item: match.name,
                      uom: match.unit || "Nos",
                      capacity: capacity,
                      unit_price: unitRate,
                      rate: calculatedTotalRate,
                      production: q * calculatedTotalRate,
                      desc: match.default_description || match.specs?.dimensions || `${match.name} (${capacity > 1 ? capacity + ' Litres' : ''})`,
                      hsnCode: match.hsn_sac || "68109100"
                    }));
                  }
                }}
              >
                <SelectTrigger className="h-8 text-xs bg-background">
                  <SelectValue placeholder="-- Choose from Precast Products Library --" />
                </SelectTrigger>
                <SelectContent className="max-h-[260px] overflow-y-auto">
                  {libraryProducts.map(prod => {
                    const { capacity, unitRate, calculatedTotalRate } = parseCapacityAndRateFromProduct(prod);
                    return (
                      <SelectItem key={prod.id} value={prod.id} className="text-xs">
                        <div className="flex items-center justify-between w-full gap-3">
                          <span className="font-medium">{prod.name} ({prod.category})</span>
                          <span className="font-mono text-muted-foreground text-[11px]">
                            {capacity > 1 ? `${capacity.toLocaleString("en-IN")} L @ ₹${unitRate} = ` : ""}
                            <strong className="text-primary font-bold">₹{calculatedTotalRate.toLocaleString("en-IN")}</strong>
                          </span>
                        </div>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            {/* Item Name */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Item / Product Name *</Label>
              <Input
                className="h-8 text-xs bg-background"
                value={itemModalForm.item}
                onChange={e => {
                  const val = e.target.value;
                  const matched = libraryProducts.find(p => p.name.toLowerCase() === val.toLowerCase() || p.code.toLowerCase() === val.toLowerCase());
                  if (matched) {
                    const { capacity, unitRate, calculatedTotalRate } = parseCapacityAndRateFromProduct(matched);
                    const q = Number(itemModalForm.qty) || 1;
                    setItemModalForm(prev => ({
                      ...prev,
                      item: val,
                      selected_product_id: matched.id,
                      capacity,
                      unit_price: unitRate,
                      rate: calculatedTotalRate,
                      production: q * calculatedTotalRate,
                      desc: matched.default_description || prev.desc
                    }));
                  } else {
                    const { capacity } = parseCapacityAndRateFromProduct(val);
                    const up = Number(itemModalForm.unit_price) || 0;
                    const newRate = (capacity > 1 && up > 0) ? Math.round(capacity * up) : itemModalForm.rate;
                    const q = Number(itemModalForm.qty) || 1;
                    setItemModalForm(prev => ({
                      ...prev,
                      item: val,
                      capacity: capacity > 1 ? capacity : prev.capacity,
                      rate: newRate,
                      production: q * newRate
                    }));
                  }
                }}
              />
            </div>

            {/* Live Capacity & Unit Price Rate Engine */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-muted/20 p-2.5 rounded-sm border border-border">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Capacity (Litres / Qty)</Label>
                  <Input
                    type="number"
                    step="any"
                    className="h-8 text-xs bg-background font-mono font-semibold"
                    value={itemModalForm.capacity ?? ""}
                    onChange={e => {
                      const cap = Number(e.target.value) || 0;
                      const up = Number(itemModalForm.unit_price) || 0;
                      const autoRate = up > 0 ? Math.round(cap * up) : Number(itemModalForm.rate || 0);
                      const q = Number(itemModalForm.qty) || 1;
                      setItemModalForm(prev => ({
                        ...prev,
                        capacity: cap,
                        rate: autoRate,
                        production: q * autoRate
                      }));
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Unit Price (₹/unit)</Label>
                  <Input
                    type="number"
                    step="any"
                    className="h-8 text-xs bg-background font-mono font-semibold"
                    value={itemModalForm.unit_price ?? ""}
                    onChange={e => {
                      const up = Number(e.target.value) || 0;
                      const cap = Number(itemModalForm.capacity) || 1;
                      const autoRate = Math.round(cap * up);
                      const q = Number(itemModalForm.qty) || 1;
                      setItemModalForm(prev => ({
                        ...prev,
                        unit_price: up,
                        rate: autoRate,
                        production: q * autoRate
                      }));
                    }}
                  />
                </div>
              </div>
              <div className="flex flex-col justify-center space-y-1 bg-background/50 p-2 rounded border border-border/50">
                <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">Auto Rate Calculation</span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30 font-mono text-xs font-bold py-0.5">
                    {(Number(itemModalForm.capacity) || 1).toLocaleString("en-IN")} × ₹{(Number(itemModalForm.unit_price) || 0).toLocaleString("en-IN")} = ₹{(Number(itemModalForm.rate) || 0).toLocaleString("en-IN")}
                  </Badge>
                </div>
              </div>
            </div>

            {/* Order Type, UOM, Qty, Rate */}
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
                    <SelectItem value="Ton">Ton</SelectItem>
                    <SelectItem value="MT">MT</SelectItem>
                    <SelectItem value="Nos">Nos</SelectItem>
                    <SelectItem value="Kgs">Kgs</SelectItem>
                    <SelectItem value="Bags">Bags</SelectItem>
                    <SelectItem value="m">m</SelectItem>
                    <SelectItem value="Sqm">Sqm</SelectItem>
                    <SelectItem value="Cum">Cum</SelectItem>
                    <SelectItem value="Litres">Litres</SelectItem>
                    <SelectItem value="Kl">Kl</SelectItem>
                    <SelectItem value="Km">Km</SelectItem>
                    <SelectItem value="l">l</SelectItem>
                    <SelectItem value="ls">ls</SelectItem>
                    <SelectItem value="mm">mm</SelectItem>
                    <SelectItem value="Mon">Mon</SelectItem>
                    <SelectItem value="m2">m2</SelectItem>
                    <SelectItem value="m3">m3</SelectItem>
                    <SelectItem value="Sqft">Sqft</SelectItem>
                    <SelectItem value="₹/hr">₹/hr</SelectItem>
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
                    const up = cap > 0 ? Number((r / cap).toFixed(2)) : r;
                    const q = Number(itemModalForm.qty) || 1;
                    setItemModalForm(prev => ({
                      ...prev,
                      rate: r,
                      unit_price: up,
                      production: q * r
                    }));
                  }}
                />
              </div>
            </div>

            {/* Taxes */}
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

            {/* Breakup Values */}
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

            {/* Description */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Sub-Description / Scope</Label>
              <Input
                className="h-8 text-xs bg-background"
                value={itemModalForm.desc || ""}
                onChange={e => setItemModalForm({ ...itemModalForm, desc: e.target.value })}
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setItemModalOpen(false)}>Cancel</Button>
            <Button size="sm" className="bg-primary text-primary-foreground font-semibold" onClick={handleSaveItemModal}>
              {editingItemIdx !== null ? "Update Item" : "Add Item"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 2. SALES ORDER: ADD / EDIT ELEMENT BREAKDOWN MODAL */}
      <Dialog open={elementModalOpen} onOpenChange={setElementModalOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2">
              <Layers className="h-4 w-4 text-primary" />
              {editingElementIdx !== null ? "Edit Precast Element" : "Add Precast Element Detail"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            {/* Catalog Selector */}
            <div className="space-y-1.5 bg-muted/20 p-2.5 rounded-sm border border-border">
              <Label className="text-xs font-semibold text-foreground">Select from Precast Library Catalog</Label>
              <Select
                value={elementModalForm.product_id ? (libraryProducts.find(p => p.id === elementModalForm.product_id || p.code === elementModalForm.product_id)?.id || "") : ""}
                onValueChange={(prodId) => {
                  const match = libraryProducts.find(p => p.id === prodId);
                  if (match) {
                    const { capacity, unitRate, calculatedTotalRate } = parseCapacityAndRateFromProduct(match);
                    setElementModalForm(prev => ({
                      ...prev,
                      product_id: match.code || match.id,
                      product_type: match.category || "Tanks",
                      product_name: match.name,
                      product_rate: unitRate,
                      capacity_qty: capacity,
                      dimensions: match.dimensions || match.specs?.dimensions || "",
                      uom: match.unit || "Nos",
                      rate: calculatedTotalRate,
                      total: calculatedTotalRate
                    }));
                  }
                }}
              >
                <SelectTrigger className="h-8 text-xs bg-background">
                  <SelectValue placeholder="-- Choose from Precast Products Library --" />
                </SelectTrigger>
                <SelectContent className="max-h-[260px] overflow-y-auto">
                  {libraryProducts.map(prod => {
                    const { capacity, unitRate, calculatedTotalRate } = parseCapacityAndRateFromProduct(prod);
                    return (
                      <SelectItem key={prod.id} value={prod.id} className="text-xs">
                        <div className="flex items-center justify-between w-full gap-3">
                          <span>{prod.name} ({prod.category})</span>
                          <span className="font-mono text-muted-foreground text-[11px]">
                            {capacity > 1 ? `${capacity.toLocaleString("en-IN")} L @ ₹${unitRate} = ` : ""}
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
                    setElementModalForm(prev => ({
                      ...prev,
                      capacity_qty: q,
                      rate: pr > 0 ? autoRate : prev.rate,
                      total: autoRate
                    }));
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
                    setElementModalForm(prev => ({
                      ...prev,
                      rate: r,
                      product_rate: pr > 0 ? pr : prev.product_rate,
                      total: r
                    }));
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
              {editingElementIdx !== null ? "Update Element" : "Save Element"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 3. QUICK ADD CLIENT DIALOG */}
      <Dialog open={quickAddClientOpen} onOpenChange={setQuickAddClientOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2">
              <Plus className="h-4 w-4 text-primary" />
              Add New Client
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Company / Client Name *</Label>
              <Input
                className="h-8 text-xs bg-background"
                placeholder="e.g. Sri Balaji Casting Pvt Ltd"
                value={newClientForm.company_name}
                onChange={e => setNewClientForm({ ...newClientForm, company_name: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Contact Person</Label>
                <Input
                  className="h-8 text-xs bg-background"
                  placeholder="e.g. Mr. Rajesh Kumar"
                  value={newClientForm.contact_person}
                  onChange={e => setNewClientForm({ ...newClientForm, contact_person: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Phone / Mobile</Label>
                <Input
                  className="h-8 text-xs bg-background"
                  placeholder="e.g. 9884812345"
                  value={newClientForm.mobile}
                  onChange={e => setNewClientForm({ ...newClientForm, mobile: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Email ID</Label>
                <Input
                  className="h-8 text-xs bg-background"
                  placeholder="client@company.com"
                  value={newClientForm.email}
                  onChange={e => setNewClientForm({ ...newClientForm, email: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">GSTIN</Label>
                <Input
                  className="h-8 text-xs bg-background"
                  placeholder="33AATFV6546M1ZB"
                  value={newClientForm.gst}
                  onChange={e => setNewClientForm({ ...newClientForm, gst: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Billing & Delivery Address</Label>
              <Textarea
                className="h-16 text-xs bg-background resize-none"
                placeholder="Enter client registered address"
                value={newClientForm.address}
                onChange={e => setNewClientForm({ ...newClientForm, address: e.target.value })}
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setQuickAddClientOpen(false)}>Cancel</Button>
            <Button size="sm" className="bg-primary text-primary-foreground font-semibold" onClick={handleSaveQuickClient}>
              Create Client
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 4. EDIT CLIENT DIALOG */}
      <Dialog open={editClientOpen} onOpenChange={setEditClientOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2">
              <Edit3 className="h-4 w-4 text-primary" />
              Edit Client Details
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Company / Client Name *</Label>
              <Input
                className="h-8 text-xs bg-background"
                value={editClientForm.company_name}
                onChange={e => setEditClientForm({ ...editClientForm, company_name: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Contact Person</Label>
                <Input
                  className="h-8 text-xs bg-background"
                  value={editClientForm.contact_person}
                  onChange={e => setEditClientForm({ ...editClientForm, contact_person: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Phone / Mobile</Label>
                <Input
                  className="h-8 text-xs bg-background"
                  value={editClientForm.mobile}
                  onChange={e => setEditClientForm({ ...editClientForm, mobile: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Email ID</Label>
                <Input
                  className="h-8 text-xs bg-background"
                  value={editClientForm.email}
                  onChange={e => setEditClientForm({ ...editClientForm, email: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">GSTIN</Label>
                <Input
                  className="h-8 text-xs bg-background"
                  value={editClientForm.gst}
                  onChange={e => setEditClientForm({ ...editClientForm, gst: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Address</Label>
              <Textarea
                className="h-16 text-xs bg-background resize-none"
                value={editClientForm.address}
                onChange={e => setEditClientForm({ ...editClientForm, address: e.target.value })}
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setEditClientOpen(false)}>Cancel</Button>
            <Button size="sm" className="bg-primary text-primary-foreground font-semibold" onClick={handleSaveEditClient}>
              Update Client
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader className="no-print">
            <DialogTitle className="flex items-center justify-between">
              <span>Order Print Preview</span>
              <Button size="sm" onClick={handlePrint} className="bg-primary text-primary-foreground gap-1.5 mr-6">
                <Printer className="h-4 w-4" /> Print Document
              </Button>
            </DialogTitle>
          </DialogHeader>

          {/* PRINT AREA CONTAINER (Strict VME Document Structure) */}
          <div id="print-area" className="p-8 text-black bg-white dark:bg-slate-950 font-sans text-xs border border-black">
            {/* Document Header */}
            <div className="flex justify-between items-start border-b-2 border-black pb-4 mb-4">
              {/* Left Side: VME Logo & Info */}
              <div className="flex items-start gap-4">
                <img src={logoUrl} alt="VME Precast Logo" className="h-12 w-auto object-contain mt-1" style={{ height: "45px", minWidth: "100px" }} />
                <div>
                  <h2 className="font-bold text-sm text-black">VME Precast Products</h2>
                  <p>No 114, Shop No 5</p>
                  <p>TS Krishna Nagar, Mugappair East,</p>
                  <p>Chennai - 600037</p>
                  <p>Tamil Nadu</p>
                </div>
              </div>
              {/* Right Side: Representative Details */}
              <div className="text-right text-black">
                <p><span className="font-bold">Contact Person:</span> Mr. Purushothaman</p>
                <p><span className="font-bold">Contact Number:</span> +91 9884817830</p>
                <p><span className="font-bold">Email:</span> purchase@vmeprecastproducts.com</p>
                <p><span className="font-bold">Pan No:</span> AATFV6546M</p>
                <p><span className="font-bold">GSTIN:</span> 33AATFV6546M1ZB</p>
              </div>
            </div>

            {/* Document Title Banner */}
            <div className="border border-black text-center py-2 mb-4">
              <h1 className="font-bold text-base uppercase tracking-wider text-black">
                {selectedPrintOrder?.wo_type || "Purchase Order"}
              </h1>
            </div>

            {/* Basic Information Grid Table */}
            <table className="w-full border-collapse border border-black mb-4">
              <tbody>
                <tr className="border-b border-black">
                  <td className="font-bold bg-slate-50 dark:bg-slate-900 border-r border-black p-2 w-[15%]">Order No</td>
                  <td className="w-[18%] border-r border-black p-2 font-bold">{selectedPrintOrder?.wo_number || "N/A"}</td>
                  <td className="font-bold bg-slate-50 dark:bg-slate-900 border-r border-black p-2 w-[15%]">
                    {selectedPrintOrder?.wo_type === "Purchase Order" ? "Purchase Order Date" : (selectedPrintOrder?.wo_type === "Service Order" ? "Service Order Date" : "Order Date")}
                  </td>
                  <td className="w-[18%] border-r border-black p-2 font-bold">{selectedPrintOrder?.valid_from ? formatDateDMY(selectedPrintOrder.valid_from) : "N/A"}</td>
                  <td className="font-bold bg-slate-50 dark:bg-slate-900 border-r border-black p-2 w-[15%]">Ref / WO No</td>
                  <td className="w-[19%] p-2 font-bold">{selectedPrintOrder?.ref_no || selectedPrintOrder?.work_order_no || "N/A"}</td>
                </tr>
                <tr>
                  <td className="font-bold bg-slate-50 dark:bg-slate-900 border-r border-black p-2">Cost Centre / Project</td>
                  <td colSpan={5} className="p-2 font-bold">{selectedPrintOrder?.project?.project_name || "N/A"}</td>
                </tr>
              </tbody>
            </table>

            {/* Vendor / Supplier and Place of Work */}
            <table className="w-full border-collapse border border-black mb-4">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900 text-center font-bold border-b border-black">
                  <td className="w-[50%] border-r border-black p-2">{isSalesOrder ? "Client" : "Vendor"}</td>
                  <td className="w-[50%] p-2">Place of Supply/Work</td>
                </tr>
              </thead>
              <tbody>
                <tr className="align-top border-b border-black h-[100px]">
                  <td className="p-2 border-r border-black space-y-1">
                    <p className="font-bold text-[11px]">{selectedPrintOrder?.party?.name || "N/A"}</p>
                    <p className="text-[10px] leading-tight text-slate-700 dark:text-slate-300">{selectedPrintOrder?.party?.address || "N/A"}</p>
                  </td>
                  <td className="p-2 space-y-1">
                    <p className="font-bold text-[11px]">{selectedPrintOrder?.invoice_to || "VME Precast Products"}</p>
                    <p className="text-[10px] leading-tight text-slate-700 dark:text-slate-300">c/o {selectedPrintOrder?.project?.project_name || "N/A"}, {selectedPrintOrder?.delivery_address || "Factory Yard"}</p>
                  </td>
                </tr>
                <tr className="border-b border-black">
                  <td className="p-2 border-r border-black"><span className="font-bold">Contact Person:</span> {selectedPrintOrder?.party?.contactPerson || selectedPrintOrder?.vendor_contact || "N/A"}</td>
                  <td className="p-2"><span className="font-bold">Contact Person:</span> {selectedPrintOrder?.delivery_contact || "Mr. Seenu"}</td>
                </tr>
                <tr className="border-b border-black">
                  <td className="p-2 border-r border-black"><span className="font-bold">Contact No:</span> {selectedPrintOrder?.party?.mobile || "N/A"}</td>
                  <td className="p-2"><span className="font-bold">Contact No:</span> 93455 89645</td>
                </tr>
                <tr className="border-b border-black">
                  <td className="p-2 border-r border-black"><span className="font-bold">Email ID:</span> {selectedPrintOrder?.party?.email || "N/A"}</td>
                  <td className="p-2"><span className="font-bold">Email ID:</span> purchase@vmeprecastproducts.com</td>
                </tr>
                <tr className="border-b border-black">
                  <td className="p-2 border-r border-black"><span className="font-bold">GSTIN:</span> {selectedPrintOrder?.party?.gst || "URP"}</td>
                  <td className="p-2"><span className="font-bold">GSTIN:</span> 37AAEEA2757K1ZK</td>
                </tr>
                <tr className="border-b border-black">
                  <td className="p-2 border-r border-black"><span className="font-bold">Pan Number:</span> {selectedPrintOrder?.party?.pan || "N/A"}</td>
                  <td className="p-2"><span className="font-bold">Pan Number:</span> AATFV6546M</td>
                </tr>
                <tr className="font-bold bg-slate-50 dark:bg-slate-900">
                  <td className="p-2 border-r border-black">
                    Payment Terms: {selectedPrintOrder?.payment_terms_value_1}{selectedPrintOrder?.payment_terms_unit_1} {selectedPrintOrder?.payment_terms_type_1}
                  </td>
                  <td className="p-2">
                    Delivery Terms: {selectedPrintOrder?.delivery_terms || "Immediately"}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Items Table */}
            <table className="w-full border-collapse border border-black mb-4">
              <thead>
                <tr className="bg-[#5b9bd5] text-white border-b border-black">
                  <th className="border border-black p-2 text-center w-[5%]">SNo</th>
                  <th className="border border-black p-2 text-left w-[35%]">Description</th>
                  <th className="border border-black p-2 text-center w-[10%]">HSN Code</th>
                  <th className="border border-black p-2 text-center w-[8%]">UOM</th>
                  {selectedPrintOrder?.wo_type === "Purchase Order" ? (
                    <>
                      <th className="border border-black p-2 text-right w-[8%]">Ordered</th>
                      <th className="border border-black p-2 text-right w-[8%]">Received</th>
                      <th className="border border-black p-2 text-right w-[8%]">Remaining</th>
                    </>
                  ) : (
                    <th className="border border-black p-2 text-right w-[8%]">Qty</th>
                  )}
                  <th className="border border-black p-2 text-right w-[8%]">Rate</th>
                  <th className="border border-black p-2 text-right w-[10%]">Amount</th>
                </tr>
              </thead>
              <tbody>
                {(selectedPrintOrder?.lines || []).map((line: any, idx: number) => {
                  const isPO = selectedPrintOrder?.wo_type === "Purchase Order" || String(selectedPrintOrder?.wo_type || "").toLowerCase().includes("purchase");
                  const orderedQty = Number(line.estimated_qty !== undefined && line.estimated_qty !== null ? line.estimated_qty : (line.qty || 0));
                  const totalReceived = getDynamicOrderLineReceivedQty(line, selectedPrintOrder);
                  const isLineOpen = line.has_fixed_qty === false || orderedQty <= 0;
                  const remainingQty = isLineOpen ? "Open" : Math.max(0, orderedQty - totalReceived);
                  const lineRate = Number(line.rate || 0);
                  const lineAmt = (isLineOpen ? totalReceived : orderedQty) * lineRate;

                  return (
                    <React.Fragment key={line.id || idx}>
                      <tr>
                        <td className="border border-black p-2 text-center">{idx + 1}</td>
                        <td className="border border-black p-2 font-medium">{line.work_type_name}</td>
                        <td className="border border-black p-2 text-center font-mono">{line.hsn_code || "68109100"}</td>
                        <td className="border border-black p-2 text-center">{line.uom}</td>
                        {isPO ? (
                          <>
                            <td className="border border-black p-2 text-right font-mono">{isLineOpen ? "Open" : orderedQty}</td>
                            <td className="border border-black p-2 text-right font-mono font-bold text-emerald-700">{totalReceived}</td>
                            <td className="border border-black p-2 text-right font-mono font-medium text-amber-700">{remainingQty}</td>
                          </>
                        ) : (
                          <td className="border border-black p-2 text-right">{orderedQty}</td>
                        )}
                        <td className="border border-black p-2 text-right">₹{lineRate.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                        <td className="border border-black p-2 text-right font-semibold">
                          ₹{lineAmt.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                      {line.description && (
                        <tr>
                          <td className="border border-black p-1"></td>
                          <td colSpan={isPO ? 8 : 6} className="border border-black p-2 text-[10px] text-slate-500 dark:text-slate-400 italic">
                            — {line.description}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
                {(selectedPrintOrder?.lines || []).length === 0 && (
                  <tr>
                    <td colSpan={selectedPrintOrder?.wo_type === "Purchase Order" ? 9 : 7} className="border border-black p-4 text-center text-slate-400">
                      No items added yet
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            {/* Calculations Breakdown */}
            <div className="flex justify-end mb-4">
              <table className="w-[50%] border-collapse border border-black">
                <tbody>
                  <tr className="border-b border-black">
                    <td className="p-2 font-bold bg-slate-50 dark:bg-slate-900">Sub Total</td>
                    <td className="p-2 text-right font-semibold">₹{printTotals.subtotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                  </tr>
                  {printTotals.sgst > 0 && (
                    <tr className="border-b border-black">
                      <td className="p-2">SGST</td>
                      <td className="p-2 text-right">₹{printTotals.sgst.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                    </tr>
                  )}
                  {printTotals.cgst > 0 && (
                    <tr className="border-b border-black">
                      <td className="p-2">CGST</td>
                      <td className="p-2 text-right">₹{printTotals.cgst.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                    </tr>
                  )}
                  {printTotals.igst > 0 && (
                    <tr className="border-b border-black">
                      <td className="p-2">IGST</td>
                      <td className="p-2 text-right">₹{printTotals.igst.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                    </tr>
                  )}
                  {printTotals.tds > 0 && (
                    <tr className="border-b border-black text-red-600 dark:text-red-400 font-medium">
                      <td className="p-2">TDS Deduction</td>
                      <td className="p-2 text-right">-₹{printTotals.tds.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                    </tr>
                  )}
                  {printTotals.retention > 0 && (
                    <tr className="border-b border-black text-red-600 dark:text-red-400 font-medium">
                      <td className="p-2">Retention Deduct</td>
                      <td className="p-2 text-right">-₹{printTotals.retention.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                    </tr>
                  )}
                  {printTotals.tcs > 0 && (
                    <tr className="border-b border-black text-green-700 dark:text-green-400 font-medium">
                      <td className="p-2">TCS Addition</td>
                      <td className="p-2 text-right">+₹{printTotals.tcs.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                    </tr>
                  )}
                  <tr className="bg-slate-50 dark:bg-slate-900 font-bold border-t border-black">
                    <td className="p-2">Total</td>
                    <td className="p-2 text-right text-sm">₹{printTotals.total.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Total in Words */}
            <div className="border border-black p-2 mb-4 bg-slate-50 dark:bg-slate-900 font-medium">
              <span className="font-bold">Total (in words):</span> {numberToWordsIndian(printTotals.total)}
            </div>

            {/* Note & Signature Box */}
            <table className="w-full border-collapse border border-black">
              <tbody>
                <tr className="align-top">
                  <td className="p-2 w-[60%] space-y-1">
                    <span className="font-bold text-[10px]">Note : Terms and conditions enclosed.</span>
                    <p className="text-[9px] text-slate-500 dark:text-slate-400">1. All billing is subject to verification of work at site.</p>
                    <p className="text-[9px] text-slate-500 dark:text-slate-400">2. Discrepancies must be notified within 24 hours of issue.</p>
                  </td>
                  <td className="p-2 w-[40%] text-center border-l border-black">
                    <div className="font-bold mb-10 text-[10px]">For VME Precast Products</div>
                    <div className="border-t border-black pt-1 mx-auto w-[80%] font-bold text-[9px] mt-4">Authorized Signatory</div>
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Stamp */}
            <div className="flex justify-between text-[10px] text-slate-400 mt-6 pt-2 border-t border-slate-200 dark:border-slate-700">
              <span>Page : 1 / 1</span>
              <span>Printed on: {new Date().toLocaleDateString("en-IN")} {new Date().toLocaleTimeString("en-IN", { hour12: false })}</span>
            </div>
          </div>

          <DialogFooter className="no-print">
            <Button variant="outline" onClick={() => setPreviewModalOpen(false)}>Close</Button>
            <Button onClick={handlePrint} className="bg-primary text-primary-foreground gap-1.5">
              <Printer className="h-4 w-4" /> Print
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
