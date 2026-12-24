import { createFileRoute } from "@tanstack/react-router";
import { salesOrderSortKey } from "@/lib/sales-order-number";
import { useState, useMemo, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { PageHeader } from "@/components/PageHeader";
import { 
  Truck, Plus, Search, Filter, Printer, FileSpreadsheet, Edit3, Trash2, 
  Eye, CheckCircle2, XCircle, Clock, MapPin, Building2, User, Phone, 
  ShieldCheck, AlertTriangle, Layers3, RefreshCw, ArrowRight, ArrowLeft,
  Calendar, Check, Ban, FileText, Sparkles, Scale, ExternalLink, QrCode,
  Download, Copy, CheckSquare, Square, PackageCheck, Briefcase, Navigation
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { 
  DeliveryChallan, 
  DeliveryChallanItem, 
  DeliveryChallanStatus,
  VME_COMPANY_DETAILS,
  VEHICLE_TYPES,
  UOM_OPTIONS,
  ELEMENT_TYPE_WEIGHTS,
  generateNextDCNumber,
  sanitizeDeliveryChallanForDb,
  numberToWordsIndian
} from "@/lib/delivery-challan-types";

export interface DeliveryAddressOption {
  id: string;
  label: string;
  address_type?: string;
  company_name?: string;
  address: string;
  contact_person?: string;
  contact_no?: string;
  email?: string;
  gstin?: string;
  pan?: string;
  source: string;
}

function getDimensionsForType(type?: string): string {
  if (!type) return "Standard Spec";
  if (type.includes("Column")) return "400 x 400 x 6000 mm";
  if (type.includes("Beam")) return "300 x 600 x 7100 mm";
  if (type.includes("Slab")) return "150 x 1200 x 4000 mm";
  if (type.includes("Wall")) return "200 x 2400 x 3000 mm";
  if (type.includes("Staircase")) return "1200 x 1500 x 2800 mm";
  if (type.includes("Drain Base")) return "800 x 300 x 2400 mm";
  if (type.includes("Drain Wall")) return "200 x 1500 x 2400 mm";
  if (type.includes("Drain Cover")) return "600 x 100 x 1200 mm";
  if (type.includes("Culvert")) return "2000 x 2000 x 1500 mm";
  return "200 x 1000 x 3000 mm";
}

function getUnitRateForType(type?: string): number {
  if (!type) return 5000;
  if (type.includes("Column")) return 16500;
  if (type.includes("Beam")) return 24000;
  if (type.includes("Slab")) return 11200;
  if (type.includes("Wall")) return 18500;
  if (type.includes("Staircase")) return 19000;
  if (type.includes("Drain Base")) return 5500;
  if (type.includes("Drain Wall")) return 4800;
  if (type.includes("Drain Cover")) return 2200;
  if (type.includes("Culvert")) return 32000;
  return 5500;
}

export const Route = createFileRoute("/sales/delivery-challan")({
  head: () => ({
    meta: [
      { title: "Delivery Challan (Delivery Note) · VME Precast ERP" },
      { name: "description", content: "Official VME Precast Delivery Note & Challan generation and printing matching DC 809 standard format." }
    ]
  }),
  component: SalesDeliveryChallanPage,
});

function formatDateDMY(dateStr?: string) {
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

function formatCurrency(val?: number) {
  if (val === undefined || val === null) return "0.00";
  return Number(val).toLocaleString("en-IN", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2
  });
}

function formatPrintTimestamp() {
  const d = new Date();
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = String(d.getFullYear()).slice(-2);
  const hours = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  return `${day}-${month}-${year} ${hours}:${mins}`;
}

function renderStatusBadge(status: DeliveryChallanStatus) {
  switch (status) {
    case "In-Transit":
      return (
        <Badge className="border-0 text-[10px] px-2 py-0.5 bg-blue-500/15 text-blue-700 dark:text-blue-400 font-semibold gap-1">
          <Truck className="h-3 w-3" /> In-Transit
        </Badge>
      );
    case "Delivered":
      return (
        <Badge className="border-0 text-[10px] px-2 py-0.5 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-semibold gap-1">
          <CheckCircle2 className="h-3 w-3" /> Delivered
        </Badge>
      );
    case "Dispatched":
      return (
        <Badge className="border-0 text-[10px] px-2 py-0.5 bg-amber-500/15 text-amber-700 dark:text-amber-400 font-semibold gap-1">
          <Clock className="h-3 w-3" /> Dispatched
        </Badge>
      );
    case "Cancelled":
      return (
        <Badge className="border-0 text-[10px] px-2 py-0.5 bg-rose-500/15 text-rose-700 dark:text-rose-400 font-normal line-through gap-1">
          <Ban className="h-3 w-3" /> Cancelled
        </Badge>
      );
    case "Draft":
    default:
      return (
        <Badge className="border-0 text-[10px] px-2 py-0.5 bg-slate-500/15 text-slate-700 dark:text-slate-400 font-medium gap-1">
          <FileText className="h-3 w-3" /> Draft
        </Badge>
      );
  }
}

function SalesDeliveryChallanPage() {
  const queryClient = useQueryClient();

  // Filters & State
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [projectFilter, setProjectFilter] = useState<string>("all");

  // Modals
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingDC, setEditingDC] = useState<DeliveryChallan | null>(null);
  const [viewingDC, setViewingDC] = useState<DeliveryChallan | null>(null);
  const [copyTitle, setCopyTitle] = useState<string>("ORIGINAL FOR CONSIGNEE");

  // Purge old mock storage key if present
  useEffect(() => {
    try {
      localStorage.removeItem("vme_sales_delivery_challans_v1");
    } catch {}
  }, []);

  // ----------------------------------------------------
  // DATA FETCHING
  // ----------------------------------------------------
  // DATA FETCHING
  // ----------------------------------------------------

  // 1. Projects Master (strictly from Supabase project_master, no mock fallbacks)
  const { data: projects = [], isLoading: isProjectsLoading } = useQuery({
    queryKey: ["projects_for_dc"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("project_master")
        .select("*")
        .order("project_name", { ascending: true });
      if (error) {
        console.error("Error fetching project_master:", error);
        return [];
      }
      return Array.isArray(data) ? data : [];
    }
  });

  // 1b. Sales Enquiries (for pulling exact customer info, site details, contact person, phone, email, and enquiry items)
  const { data: salesEnquiries = [] } = useQuery({
    queryKey: ["sales_enquiries_for_dc"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("sales_enquiries")
          .select("*")
          .order("enquiry_date", { ascending: false });
        if (!error && data) return data;
      } catch (e) {
        console.error("Error fetching sales_enquiries:", e);
      }
      return [];
    }
  });

  // 1c. Subcontractors / Client Master (for client addresses, GSTIN, PAN, contact numbers)
  const { data: clientMasters = [] } = useQuery({
    queryKey: ["client_masters_for_dc"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("subcontractor_master")
          .select("*")
          .order("company_name", { ascending: true });
        if (!error && data) return data;
      } catch (e) {
        console.error("Error fetching subcontractor_master:", e);
      }
      return [];
    }
  });

  // 1d. Customer Master
  const { data: customerMasters = [] } = useQuery({
    queryKey: ["customer_masters_for_dc"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("customer_master")
          .select("*")
          .order("customer_name", { ascending: true });
        if (!error && data) return data;
      } catch (e) {
        console.error("Error fetching customer_master:", e);
      }
      return [];
    }
  });

  // 1e. Sales Orders & Work Orders strictly from Supabase PostgreSQL
  const { data: allSalesOrders = [] } = useQuery({
    queryKey: ["sales_orders_for_dc"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("work_orders")
        .select("*, project:project_master(*), contractor:subcontractor_master(*), supplier:site_daily_suppliers(*), lines:work_order_lines(*)")
        .order("created_at", { ascending: false });
      if (error) {
        console.warn("Supabase query warning for work_orders:", error);
        return [];
      }
      const remoteData = Array.isArray(data) ? data : [];
      return remoteData.sort((a: any, b: any) => {
        const numA = salesOrderSortKey(a.wo_number);
        const numB = salesOrderSortKey(b.wo_number);
        return numB - numA;
      });
    }
  });

  // 2. Project Elements for Selected Project
  const { data: allProjectElements = [] } = useQuery({
    queryKey: ["project_elements_for_dc"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("project_elements")
          .select("*")
          .order("mark");
        if (!error && data && data.length > 0) return data;
      } catch {}
      return [];
    }
  });

  // 3. Delivery Challans
  const { data: deliveryChallans = [], isLoading, refetch } = useQuery<DeliveryChallan[]>({
    queryKey: ["sales_delivery_challans_list_v2"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("delivery_challans")
          .select("*")
          .order("dc_date", { ascending: false });
        if (!error && data && Array.isArray(data)) return data;
      } catch (e) {}
      return [];
    }
  });

  // ----------------------------------------------------
  // FORM STATE FOR NEW / EDIT DC
  // ----------------------------------------------------
  const [selectedWorkOrderId, setSelectedWorkOrderId] = useState("");
  const [isAddressPickerOpen, setIsAddressPickerOpen] = useState(false);
  const [availableDeliveryAddresses, setAvailableDeliveryAddresses] = useState<DeliveryAddressOption[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [dcNumber, setDcNumber] = useState("");
  const [dcDate, setDcDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [orderNo, setOrderNo] = useState("");
  const [orderDate, setOrderDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [ewayBillNo, setEwayBillNo] = useState("");
  const [transporterName, setTransporterName] = useState("");
  const [vehicleNumber, setVehicleNumber] = useState("");

  // Bill To
  const [billToName, setBillToName] = useState("");
  const [billToAddress, setBillToAddress] = useState("");
  const [billToContactPerson, setBillToContactPerson] = useState("");
  const [billToContactNo, setBillToContactNo] = useState("");
  const [billToEmail, setBillToEmail] = useState("");
  const [billToGstin, setBillToGstin] = useState("");
  const [billToPan, setBillToPan] = useState("");

  // Place of Supply / Work
  const [placeOfSupplyName, setPlaceOfSupplyName] = useState("");
  const [placeOfSupplyAddress, setPlaceOfSupplyAddress] = useState("");
  const [placeOfSupplyContactPerson, setPlaceOfSupplyContactPerson] = useState("");
  const [placeOfSupplyContactNo, setPlaceOfSupplyContactNo] = useState("");
  const [placeOfSupplyEmail, setPlaceOfSupplyEmail] = useState("");
  const [placeOfSupplyGstin, setPlaceOfSupplyGstin] = useState("");
  const [placeOfSupplyPan, setPlaceOfSupplyPan] = useState("");

  // Items in Form
  const [dcItems, setDcItems] = useState<DeliveryChallanItem[]>([]);

  // Casted Products Picker Dialog state
  const [isCastedPickerOpen, setIsCastedPickerOpen] = useState(false);
  const [castedPickerSearch, setCastedPickerSearch] = useState("");
  const [castedPickerCategory, setCastedPickerCategory] = useState("all");
  const [selectedCastedElementIds, setSelectedCastedElementIds] = useState<string[]>([]);

  // Apply selected delivery address from modal
  const handleApplyDeliveryAddress = (opt: DeliveryAddressOption) => {
    setPlaceOfSupplyName(opt.company_name || billToName || "Site Destination");
    setPlaceOfSupplyAddress(opt.address);
    if (opt.contact_person) setPlaceOfSupplyContactPerson(opt.contact_person);
    if (opt.contact_no) setPlaceOfSupplyContactNo(opt.contact_no);
    if (opt.email) setPlaceOfSupplyEmail(opt.email);
    if (opt.gstin) setPlaceOfSupplyGstin(opt.gstin);
    if (opt.pan) setPlaceOfSupplyPan(opt.pan);
    setIsAddressPickerOpen(false);
    toast.success(`Delivery address set to: ${opt.label}`);
  };

  // Auto-fill when Work Order is selected from Sales Orders
  const handleWorkOrderSelect = (woId: string) => {
    if (!woId || woId === "none") {
      setSelectedWorkOrderId("");
      return;
    }
    setSelectedWorkOrderId(woId);

    const order = allSalesOrders.find((o: any) => o.id === woId);
    if (!order) return;

    const woNo = order.work_order_no || order.wo_number || order.ref_no || "";
    setOrderNo(woNo);
    if (order.valid_from) {
      setOrderDate(order.valid_from);
    } else if (order.created_at) {
      setOrderDate(order.created_at.split("T")[0]);
    }

    // 1. Resolve remarks meta
    let meta: any = {};
    try {
      meta = typeof order.remarks === "string" ? JSON.parse(order.remarks) : (order.remarks || {});
    } catch {}

    // 2. Resolve Bill To Details
    const clientName = 
      meta.client_name_override ||
      order.contractor?.company_name || 
      order.contractor?.name || 
      order.company_name || 
      meta.company || 
      order.invoice_to || 
      "";

    const billingAddr = 
      order.billing_address || 
      meta.billingAddress || 
      order.contractor?.address || 
      "";

    const billContact = 
      order.billing_contact || 
      meta.billingContact || 
      order.contractor?.contact_person || 
      "";

    const billPhone = 
      order.contractor?.mobile || 
      order.contractor?.phone || 
      "";

    const billEmail = 
      order.contractor?.email || 
      "";

    const billGst = 
      order.contractor?.gst || 
      order.contractor?.gstin || 
      "";

    const billPan = 
      order.contractor?.pan || 
      order.contractor?.pan_no || 
      (billGst && billGst.length >= 12 ? billGst.substring(2, 12) : "");

    setBillToName(clientName);
    setBillToAddress(billingAddr);
    setBillToContactPerson(billContact);
    setBillToContactNo(billPhone);
    setBillToEmail(billEmail);
    setBillToGstin(billGst);
    setBillToPan(billPan);

    // 3. Resolve Project
    if (order.project_id) {
      setSelectedProjectId(order.project_id);
    } else if (order.project?.id || order.project?.project_code) {
      setSelectedProjectId(order.project.id || order.project.project_code);
    }

    // 4. Resolve Delivery / Site Addresses & check if multiple addresses exist
    const addressList: DeliveryAddressOption[] = [];
    const addedAddressTexts = new Set<string>();

    const normalizeAddr = (txt?: string) => (txt || "").trim().toLowerCase().replace(/\s+/g, ' ');

    // A. Work Order primary delivery address
    const woDeliveryAddr = order.delivery_address || meta.deliveryAddress;
    if (woDeliveryAddr && woDeliveryAddr.trim()) {
      addressList.push({
        id: "wo-primary-delivery",
        label: "Work Order Delivery Address",
        address_type: "Delivery",
        company_name: clientName,
        address: woDeliveryAddr.trim(),
        contact_person: order.delivery_contact || meta.deliveryContact || billContact,
        contact_no: billPhone,
        email: billEmail,
        gstin: billGst,
        pan: billPan,
        source: "Sales Work Order"
      });
      addedAddressTexts.add(normalizeAddr(woDeliveryAddr));
    }

    // B. Linked Client's registered addresses (Party Master / Client Master)
    const clientObj = order.contractor || clientMasters.find((c: any) => c.id === order.contractor_id || c.company_name === clientName);
    if (clientObj?.addresses && Array.isArray(clientObj.addresses)) {
      clientObj.addresses.forEach((ad: any) => {
        const full = [ad.address_line1, ad.address_line2, ad.city, ad.state, ad.pincode ? `PIN - ${ad.pincode}` : ""].filter(Boolean).join(", ");
        const norm = normalizeAddr(full);
        if (full && !addedAddressTexts.has(norm)) {
          addressList.push({
            id: `client-addr-${ad.id || Math.random()}`,
            label: ad.label || (ad.address_type === "Billing" ? "Client Billing / Head Office" : "Site Delivery Location"),
            address_type: ad.address_type || "Delivery",
            company_name: ad.company_name || clientName,
            address: full,
            contact_person: billContact,
            contact_no: billPhone,
            email: billEmail,
            gstin: ad.gstin || billGst,
            pan: ad.pan || billPan,
            source: "Party Master Branch"
          });
          addedAddressTexts.add(norm);
        }
      });
    }

    // C. Project Site Address (if linked)
    const linkedProj = projects.find((p: any) => p.id === order.project_id || p.project_code === order.project_code || p.id === order.project?.id);
    if (linkedProj?.site_address) {
      const norm = normalizeAddr(linkedProj.site_address);
      if (!addedAddressTexts.has(norm)) {
        addressList.push({
          id: `proj-site-${linkedProj.id}`,
          label: `Project Site: ${linkedProj.project_name}`,
          address_type: "Site",
          company_name: linkedProj.project_name,
          address: linkedProj.site_address,
          contact_person: billContact,
          contact_no: billPhone,
          email: billEmail,
          gstin: linkedProj.client_gstin || billGst,
          pan: billPan,
          source: "Project Master"
        });
        addedAddressTexts.add(norm);
      }
    }

    // D. Client Main Address if not added
    if (billingAddr && !addedAddressTexts.has(normalizeAddr(billingAddr))) {
      addressList.push({
        id: "client-main-billing",
        label: "Billing / Main Office Address",
        address_type: "Billing",
        company_name: clientName,
        address: billingAddr,
        contact_person: billContact,
        contact_no: billPhone,
        email: billEmail,
        gstin: billGst,
        pan: billPan,
        source: "Client Master Record"
      });
      addedAddressTexts.add(normalizeAddr(billingAddr));
    }

    setAvailableDeliveryAddresses(addressList);

    // If multiple delivery addresses exist (> 1), open the selector modal!
    if (addressList.length > 1) {
      // Default Place of Supply to Option 1
      const first = addressList[0];
      setPlaceOfSupplyName(first.company_name || clientName);
      setPlaceOfSupplyAddress(first.address);
      setPlaceOfSupplyContactPerson(first.contact_person || billContact);
      setPlaceOfSupplyContactNo(first.contact_no || billPhone);
      setPlaceOfSupplyEmail(first.email || billEmail);
      setPlaceOfSupplyGstin(first.gstin || billGst);
      setPlaceOfSupplyPan(first.pan || billPan);

      setIsAddressPickerOpen(true);
    } else if (addressList.length === 1) {
      const single = addressList[0];
      setPlaceOfSupplyName(single.company_name || clientName);
      setPlaceOfSupplyAddress(single.address);
      setPlaceOfSupplyContactPerson(single.contact_person || billContact);
      setPlaceOfSupplyContactNo(single.contact_no || billPhone);
      setPlaceOfSupplyEmail(single.email || billEmail);
      setPlaceOfSupplyGstin(single.gstin || billGst);
      setPlaceOfSupplyPan(single.pan || billPan);
    } else {
      setPlaceOfSupplyName(clientName);
      setPlaceOfSupplyAddress(billingAddr);
      setPlaceOfSupplyContactPerson(billContact);
      setPlaceOfSupplyContactNo(billPhone);
      setPlaceOfSupplyEmail(billEmail);
      setPlaceOfSupplyGstin(billGst);
      setPlaceOfSupplyPan(billPan);
    }

    // 5. Populate Product Line Items from Work Order
    let mappedOrderItems: DeliveryChallanItem[] = [];

    if (Array.isArray(meta.elements) && meta.elements.length > 0) {
      mappedOrderItems = meta.elements.map((el: any, idx: number) => {
        const qty = Number(el.capacity_qty || el.qty || 1);
        const rate = Number(el.rate || el.product_rate || 0);
        const total = Number(el.total || (qty * rate));
        return {
          id: `dc-item-${Date.now()}-${idx}-${Math.random().toString(36).substr(2, 4)}`,
          s_no: idx + 1,
          description: el.product_name || el.product_type || "Precast Product",
          hsn_code: el.hsn_code || "68109100",
          uom: el.uom || "Nos",
          quantity: qty,
          rate: rate,
          amount: total,
          element_type: el.product_type || "Precast",
          dimensions: el.dimensions || "",
          concrete_grade: el.concrete_grade || "M40"
        };
      });
    } else if (Array.isArray(meta.items) && meta.items.length > 0) {
      mappedOrderItems = meta.items.map((it: any, idx: number) => {
        const qty = Number(it.qty || 1);
        const rate = Number(it.rate || 0);
        const total = Number(it.total || (qty * rate));
        return {
          id: `dc-item-${Date.now()}-${idx}-${Math.random().toString(36).substr(2, 4)}`,
          s_no: idx + 1,
          description: it.item || it.desc || "Precast Product",
          hsn_code: it.hsnCode || "68109100",
          uom: it.uom || "Nos",
          quantity: qty,
          rate: rate,
          amount: total,
          element_type: "Precast",
          dimensions: "",
          concrete_grade: "M40"
        };
      });
    } else if (Array.isArray(order.lines) && order.lines.length > 0) {
      mappedOrderItems = order.lines.map((ln: any, idx: number) => {
        const qty = Number(ln.estimated_qty || 1);
        const rate = Number(ln.rate || 0);
        const total = Number(ln.estimated_value || (qty * rate));
        return {
          id: `dc-item-${Date.now()}-${idx}-${Math.random().toString(36).substr(2, 4)}`,
          s_no: idx + 1,
          description: ln.work_type_name || ln.description || "Precast Product",
          hsn_code: "68109100",
          uom: ln.uom || "Nos",
          quantity: qty,
          rate: rate,
          amount: total,
          element_type: "Precast",
          dimensions: "",
          concrete_grade: "M40"
        };
      });
    }

    if (mappedOrderItems.length > 0) {
      setDcItems(mappedOrderItems);
    }

    toast.success(`Work Order #${woNo} loaded with ${mappedOrderItems.length} product(s) & client details!`);
  };

  // Auto fill when Project is selected from Project Master
  const handleProjectSelect = (projId: string) => {
    setSelectedProjectId(projId);
    if (!projId) return;

    const p = projects.find((x: any) => x.id === projId || x.project_code === projId);
    if (!p) return;

    const pName = (p.project_name || "").trim();
    const pCode = (p.project_code || "").trim();
    const pNameLower = pName.toLowerCase();
    const pCodeLower = pCode.toLowerCase();

    // 1. Find matched Enquiry in sales_enquiries
    const matchedEnquiry = salesEnquiries.find((enq: any) => {
      if (!enq) return false;
      const enqCust = (enq.customer_name || "").toLowerCase();
      const enqNo = (enq.enquiry_no || "").toLowerCase();
      const enqProd = (enq.product_type || "").toLowerCase();
      const enqLoc = (enq.location || "").toLowerCase();
      let enqReqStr = "";
      try {
        enqReqStr = typeof enq.requirement_details === "string" ? enq.requirement_details.toLowerCase() : JSON.stringify(enq.requirement_details).toLowerCase();
      } catch {}

      if (pCodeLower && (enqNo.includes(pCodeLower) || enqProd.includes(pCodeLower) || enqReqStr.includes(pCodeLower))) return true;
      if (pNameLower && (enqCust.includes(pNameLower) || pNameLower.includes(enqCust) || enqProd.includes(pNameLower) || enqReqStr.includes(pNameLower))) return true;
      if (p.client_name && enqCust && (enqCust.includes(p.client_name.toLowerCase()) || p.client_name.toLowerCase().includes(enqCust))) return true;
      return false;
    });

    // Parse enquiry details if present
    let enquiryItems: any[] = [];
    let enquiryAddress = "";
    let enquiryGstin = "";
    let enquiryPan = "";

    if (matchedEnquiry) {
      if (matchedEnquiry.requirement_details) {
        try {
          const parsed = typeof matchedEnquiry.requirement_details === "string" 
            ? JSON.parse(matchedEnquiry.requirement_details) 
            : matchedEnquiry.requirement_details;
          if (parsed && Array.isArray(parsed.items)) {
            enquiryItems = parsed.items;
          }
          if (parsed?.gstin) enquiryGstin = parsed.gstin;
          if (parsed?.pan) enquiryPan = parsed.pan;
          if (parsed?.address) enquiryAddress = parsed.address;
        } catch {}
      }
      if (!enquiryAddress) {
        enquiryAddress = [matchedEnquiry.address_line1, matchedEnquiry.address_line2, matchedEnquiry.location].filter(Boolean).join(", ");
      }
    }

    // 2. Find matched Client / Subcontractor
    const matchedClient = clientMasters.find((c: any) => {
      if (!c) return false;
      if (p.client_id && c.id === p.client_id) return true;
      const cName = (c.company_name || c.name || "").toLowerCase();
      if (p.client_name && cName && (cName.includes(p.client_name.toLowerCase()) || p.client_name.toLowerCase().includes(cName))) return true;
      if (matchedEnquiry?.customer_name && cName && (cName.includes(matchedEnquiry.customer_name.toLowerCase()) || matchedEnquiry.customer_name.toLowerCase().includes(cName))) return true;
      if (pNameLower && cName && (pNameLower.includes(cName) || cName.includes(pNameLower))) return true;
      return false;
    });

    const matchedCustomer = customerMasters.find((c: any) => {
      if (!c) return false;
      if (p.client_id && c.id === p.client_id) return true;
      const cName = (c.customer_name || "").toLowerCase();
      if (p.client_name && cName && (cName.includes(p.client_name.toLowerCase()) || p.client_name.toLowerCase().includes(cName))) return true;
      if (matchedEnquiry?.customer_name && cName && (cName.includes(matchedEnquiry.customer_name.toLowerCase()) || matchedEnquiry.customer_name.toLowerCase().includes(cName))) return true;
      return false;
    });

    // 3. Resolve Company / Client Name for Bill To
    const finalClientName = 
      matchedEnquiry?.customer_name ||
      matchedClient?.company_name ||
      matchedClient?.name ||
      matchedCustomer?.customer_name ||
      p.client_name ||
      p.project_name ||
      "";

    // 4. Resolve Address for Bill To
    const finalBillAddress = 
      enquiryAddress ||
      matchedClient?.address ||
      matchedClient?.billing_address ||
      matchedCustomer?.address ||
      p.site_address ||
      p.site_costcentre ||
      "";

    // 5. Resolve Contact Details
    const contactPerson = 
      matchedEnquiry?.contact_person ||
      matchedClient?.contact_person ||
      matchedClient?.primary_contact ||
      "";

    const contactNo = 
      matchedEnquiry?.phone ||
      matchedEnquiry?.mobile ||
      matchedClient?.phone ||
      matchedClient?.mobile ||
      matchedClient?.contact_no ||
      "";

    const email = 
      matchedEnquiry?.email ||
      matchedClient?.email ||
      matchedCustomer?.email ||
      "";

    // 6. Resolve GSTIN & PAN
    const gstin = 
      enquiryGstin ||
      matchedClient?.gstin ||
      matchedClient?.gst_number ||
      matchedCustomer?.gstin ||
      p.client_gstin ||
      "";

    const pan = 
      enquiryPan ||
      matchedClient?.pan ||
      matchedClient?.pan_number ||
      (gstin && gstin.length >= 12 ? gstin.substring(2, 12) : "");

    // 7. Resolve Place of Supply / Site
    const siteName = p.site_costcentre || p.project_name || finalClientName;
    const siteAddress = p.site_address || enquiryAddress || finalBillAddress;
    const siteGstin = p.client_gstin || gstin;
    const sitePan = siteGstin && siteGstin.length >= 12 ? siteGstin.substring(2, 12) : pan;

    // Apply to Form State
    setBillToName(finalClientName);
    setBillToAddress(finalBillAddress);
    setBillToContactPerson(contactPerson);
    setBillToContactNo(contactNo);
    setBillToEmail(email);
    setBillToGstin(gstin);
    setBillToPan(pan);

    setPlaceOfSupplyName(siteName);
    setPlaceOfSupplyAddress(siteAddress);
    setPlaceOfSupplyContactPerson(contactPerson);
    setPlaceOfSupplyContactNo(contactNo);
    setPlaceOfSupplyEmail(email);
    setPlaceOfSupplyGstin(siteGstin);
    setPlaceOfSupplyPan(sitePan);

    setOrderNo(p.project_code || matchedEnquiry?.enquiry_no || "");

    // 8. If enquiry has line items and DC items are empty or blank, populate with enquiry line items
    if (enquiryItems && enquiryItems.length > 0) {
      const isCurrentlyEmpty = dcItems.length === 0 || (dcItems.length === 1 && !dcItems[0].description.trim());
      if (isCurrentlyEmpty) {
        const mappedItems: DeliveryChallanItem[] = enquiryItems.map((it: any, idx: number) => {
          const desc = it.product_name || `${it.product_category || 'Precast'} ${it.dimensions || ''}`.trim();
          const rate = Number(it.indicative_rate || it.rate || getUnitRateForType(it.product_name || it.product_category));
          const qty = Number(it.qty) || 1;
          const uom = it.unit || (it.product_category === "Water Tank" ? "Nos" : (it.product_category === "Drain" ? "m" : "Nos"));
          return {
            id: `item-${Date.now()}-${idx}-${Math.random().toString(36).substr(2, 4)}`,
            s_no: idx + 1,
            description: desc,
            hsn_code: "68109100",
            uom: uom,
            quantity: qty,
            rate: rate,
            amount: Number((qty * rate).toFixed(2)),
            element_type: it.product_category || "Precast",
            dimensions: it.dimensions || "",
            concrete_grade: "M40"
          };
        });
        setDcItems(mappedItems);
        toast.success(`Project "${p.project_name}" selected. Loaded client details & ${mappedItems.length} item(s) from enquiry.`);
        return;
      }
    }

    toast.success(`Project "${p.project_name}" selected. Exact client information loaded from Project Master.`);
  };

  const currentSelectedProject = useMemo(() => {
    return projects.find((p: any) => p.id === selectedProjectId || p.project_code === selectedProjectId);
  }, [selectedProjectId, projects]);

  // Available elements for selected project from database project_elements + linked enquiry items
  const availableElementsForProject = useMemo(() => {
    if (selectedProjectId) {
      const p = projects.find((x: any) => x.id === selectedProjectId || x.project_code === selectedProjectId);
      const code = p?.project_code || selectedProjectId || "";
      const pName = (p?.project_name || "").trim();

      // 1. Direct matches from project_elements table for this specific project
      const matched = allProjectElements.filter((el: any) => {
        return (
          el.project_id === selectedProjectId ||
          (code && el.project_code === code) ||
          (el.project_code && code && el.project_code.toLowerCase() === code.toLowerCase())
        );
      });

      if (matched.length > 0) {
        return matched.map((el: any) => ({
          id: el.id,
          mark: el.mark,
          element_type: el.element_type || el.type || "Precast",
          type: el.element_type || el.type || "Precast",
          dimensions: el.mould_data?.dimensions || el.dimensions || getDimensionsForType(el.element_type || el.type),
          concrete_grade: el.mould_data?.grade || el.concrete_grade || "M40",
          unit_rate: Number(el.unit_rate || el.rate || getUnitRateForType(el.element_type || el.type)),
          status: el.status || "Casted",
          hsn_code: "68109100",
          uom: (el.element_type || el.type)?.toLowerCase().includes("drain") ? "m" : "Nos",
          project_code: el.project_code || code,
          project_name: pName
        }));
      }

      // 2. Check if linked enquiry has items
      const matchedEnquiry = salesEnquiries.find((enq: any) => {
        if (!p || !enq) return false;
        const pNameLower = pName.toLowerCase();
        const pCodeLower = code.toLowerCase();
        const enqCust = (enq.customer_name || "").toLowerCase();
        const enqNo = (enq.enquiry_no || "").toLowerCase();
        const enqProd = (enq.product_type || "").toLowerCase();
        return (
          (pCodeLower && (enqNo.includes(pCodeLower) || enqProd.includes(pCodeLower))) ||
          (pNameLower && (enqCust.includes(pNameLower) || enqProd.includes(pNameLower))) ||
          (p.client_name && enqCust.includes(p.client_name.toLowerCase()))
        );
      });

      if (matchedEnquiry?.requirement_details) {
        try {
          const parsed = typeof matchedEnquiry.requirement_details === "string" 
            ? JSON.parse(matchedEnquiry.requirement_details) 
            : matchedEnquiry.requirement_details;
          if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0) {
            return parsed.items.map((it: any, idx: number) => ({
              id: `enq-item-${it.id || idx}`,
              mark: it.product_name || `${it.product_category || 'Element'} ${it.dimensions || ''}`.trim(),
              element_type: it.product_category || "Precast",
              type: it.product_category || "Precast",
              dimensions: it.dimensions || getDimensionsForType(it.product_category),
              concrete_grade: "M40",
              unit_rate: Number(it.indicative_rate || getUnitRateForType(it.product_name || it.product_category)),
              status: "Casted",
              hsn_code: "68109100",
              uom: it.unit || (it.product_category?.toLowerCase().includes("drain") ? "m" : "Nos"),
              project_code: code || matchedEnquiry.enquiry_no || "PRJ",
              project_name: pName
            }));
          }
        } catch {}
      }

      return [];
    }

    // Default when no project is selected: show all elements from Supabase project_elements
    if (allProjectElements.length > 0) {
      return allProjectElements.map((el: any) => {
        const proj = projects.find((p: any) => p.id === el.project_id || p.project_code === el.project_code);
        return {
          id: el.id,
          mark: el.mark,
          element_type: el.element_type || el.type || "Precast",
          type: el.element_type || el.type || "Precast",
          dimensions: el.mould_data?.dimensions || el.dimensions || getDimensionsForType(el.element_type || el.type),
          concrete_grade: el.mould_data?.grade || el.concrete_grade || "M40",
          unit_rate: Number(el.unit_rate || el.rate || getUnitRateForType(el.element_type || el.type)),
          status: el.status || "Casted",
          hsn_code: "68109100",
          uom: (el.element_type || el.type)?.toLowerCase().includes("drain") ? "m" : "Nos",
          project_code: el.project_code || proj?.project_code || "GEN",
          project_name: proj?.project_name || el.project_code || "General Precast"
        };
      });
    }

    return [];
  }, [selectedProjectId, projects, allProjectElements, salesEnquiries]);

  // Filtered elements for modal picker
  const filteredPickerElements = useMemo(() => {
    return availableElementsForProject.filter((el: any) => {
      const matchSearch = !castedPickerSearch || 
        el.mark.toLowerCase().includes(castedPickerSearch.toLowerCase()) || 
        el.element_type.toLowerCase().includes(castedPickerSearch.toLowerCase()) ||
        (el.dimensions && el.dimensions.toLowerCase().includes(castedPickerSearch.toLowerCase()));
      const matchCat = castedPickerCategory === "all" || el.element_type === castedPickerCategory;
      return matchSearch && matchCat;
    });
  }, [availableElementsForProject, castedPickerSearch, castedPickerCategory]);

  // Add Element from DB to DC Items
  const handleAddElementFromDb = (el: any) => {
    const desc = el.mark || `Precast Element ${dcItems.length + 1}`;
    const rate = Number(el.unit_rate || el.rate || 5000);
    const qty = 1;
    const amount = rate * qty;
    const hsn = el.hsn_code || "68109100";
    const uom = el.uom || (el.element_type?.includes("Drain") ? "m" : "Nos");

    const newItem: DeliveryChallanItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      s_no: dcItems.length + 1,
      description: desc,
      hsn_code: hsn,
      uom: uom,
      quantity: qty,
      rate: rate,
      amount: amount,
      element_id: el.id,
      element_mark: el.mark,
      element_type: el.element_type || "Precast",
      dimensions: el.dimensions || el.mould_data?.dimensions || "",
      concrete_grade: el.concrete_grade || el.mould_data?.grade || ""
    };

    setDcItems(prev => {
      if (prev.length === 1 && !prev[0].description.trim()) {
        return [{ ...newItem, s_no: 1 }];
      }
      return [...prev, newItem];
    });
    toast.success(`Added ${desc} to delivery note items.`);
  };

  // Select Element for an individual line item row
  const handleSelectElementForItem = (itemId: string, elementId: string) => {
    if (!elementId || elementId === "manual") return;
    const el = availableElementsForProject.find((e: any) => e.id === elementId);
    if (!el) return;

    const desc = el.mark || "Precast Element";
    const rate = Number(el.unit_rate || el.rate || 5000);
    const qty = 1;
    const hsn = el.hsn_code || "68109100";
    const uom = el.uom || (el.element_type?.includes("Drain") ? "m" : "Nos");

    setDcItems(prev => prev.map(item => {
      if (item.id !== itemId) return item;
      return {
        ...item,
        description: desc,
        hsn_code: hsn,
        uom: uom,
        quantity: qty,
        rate: rate,
        amount: Number((qty * rate).toFixed(2)),
        element_id: el.id,
        element_mark: el.mark,
        element_type: el.element_type || "Precast",
        dimensions: el.dimensions || el.mould_data?.dimensions || "",
        concrete_grade: el.concrete_grade || el.mould_data?.grade || ""
      };
    }));
    toast.success(`Selected casted product: ${desc}`);
  };

  // Bulk add selected casted products from modal
  const handleAddSelectedCastedProducts = () => {
    if (selectedCastedElementIds.length === 0) {
      toast.error("Please select at least one casted product");
      return;
    }

    const selectedElements = availableElementsForProject.filter((e: any) => selectedCastedElementIds.includes(e.id));
    if (selectedElements.length === 0) return;

    const newItems: DeliveryChallanItem[] = selectedElements.map((el: any, idx: number) => {
      const desc = el.mark || `Precast Element ${dcItems.length + idx + 1}`;
      const rate = Number(el.unit_rate || el.rate || 5000);
      const qty = 1;
      const hsn = el.hsn_code || "68109100";
      const uom = el.uom || (el.element_type?.includes("Drain") ? "m" : "Nos");

      return {
        id: `item-${Date.now()}-${idx}-${Math.random().toString(36).substr(2, 4)}`,
        s_no: dcItems.length + idx + 1,
        description: desc,
        hsn_code: hsn,
        uom: uom,
        quantity: qty,
        rate: rate,
        amount: Number((qty * rate).toFixed(2)),
        element_id: el.id,
        element_mark: el.mark,
        element_type: el.element_type || "Precast",
        dimensions: el.dimensions || el.mould_data?.dimensions || "",
        concrete_grade: el.concrete_grade || el.mould_data?.grade || ""
      };
    });

    setDcItems(prev => {
      if (prev.length === 1 && !prev[0].description.trim()) {
        return newItems.map((it, idx) => ({ ...it, s_no: idx + 1 }));
      }
      const combined = [...prev, ...newItems];
      return combined.map((it, idx) => ({ ...it, s_no: idx + 1 }));
    });

    setIsCastedPickerOpen(false);
    setSelectedCastedElementIds([]);
    toast.success(`Added ${newItems.length} casted product(s) to Delivery Challan`);
  };

  // Add New Blank Item Field
  const handleAddNewBlankItem = () => {
    const newItem: DeliveryChallanItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      s_no: dcItems.length + 1,
      description: "",
      hsn_code: "68109100",
      uom: "m",
      quantity: 1,
      rate: 0,
      amount: 0
    };
    setDcItems(prev => [...prev, newItem]);
  };

  // Remove Item Row
  const handleRemoveItem = (id: string) => {
    setDcItems(prev => {
      const updated = prev.filter(i => i.id !== id);
      if (updated.length === 0) {
        return [{
          id: `item-${Date.now()}`,
          s_no: 1,
          description: "",
          hsn_code: "68109100",
          uom: "m",
          quantity: 1,
          rate: 0,
          amount: 0
        }];
      }
      return updated.map((item, idx) => ({ ...item, s_no: idx + 1 }));
    });
  };

  // Update item field dynamically
  const handleUpdateItemField = (id: string, field: keyof DeliveryChallanItem, value: any) => {
    setDcItems(prev => prev.map(item => {
      if (item.id !== id) return item;
      const updated = { ...item, [field]: value };
      if (field === "quantity" || field === "rate") {
        const q = field === "quantity" ? Number(value) || 0 : Number(item.quantity) || 0;
        const r = field === "rate" ? Number(value) || 0 : Number(item.rate) || 0;
        updated.amount = Number((q * r).toFixed(2));
      }
      return updated;
    }));
  };

  // Form Tax & Totals Calculation
  const formCalculations = useMemo(() => {
    const subTotal = dcItems.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const isInterstate = billToGstin && !billToGstin.startsWith("33");
    const sgstRate = isInterstate ? 0 : 9;
    const cgstRate = isInterstate ? 0 : 9;
    const igstRate = isInterstate ? 18 : 0;
    
    const sgstAmount = Math.round((subTotal * sgstRate) / 100);
    const cgstAmount = Math.round((subTotal * cgstRate) / 100);
    const igstAmount = Math.round((subTotal * igstRate) / 100);
    const totalAmount = subTotal + sgstAmount + cgstAmount + igstAmount;
    const words = numberToWordsIndian(totalAmount);

    return {
      subTotal,
      sgstRate,
      sgstAmount,
      cgstRate,
      cgstAmount,
      igstRate,
      igstAmount,
      totalAmount,
      words
    };
  }, [dcItems, billToGstin]);

  // Open Create Dialog
  const handleOpenCreate = () => {
    setEditingDC(null);
    setSelectedWorkOrderId("");
    setAvailableDeliveryAddresses([]);
    setIsAddressPickerOpen(false);
    const nextNo = generateNextDCNumber(deliveryChallans);
    setDcNumber(nextNo);
    setDcDate(new Date().toISOString().split("T")[0]);
    setOrderNo("");
    setOrderDate(new Date().toISOString().split("T")[0]);
    setEwayBillNo("");
    setTransporterName("");
    setVehicleNumber("");
    setSelectedProjectId("");
    
    setBillToName("");
    setBillToAddress("");
    setBillToContactPerson("");
    setBillToContactNo("");
    setBillToEmail("");
    setBillToGstin("");
    setBillToPan("");

    setPlaceOfSupplyName("");
    setPlaceOfSupplyAddress("");
    setPlaceOfSupplyContactPerson("");
    setPlaceOfSupplyContactNo("");
    setPlaceOfSupplyEmail("");
    setPlaceOfSupplyGstin("");
    setPlaceOfSupplyPan("");

    setDcItems([
      {
        id: `item-${Date.now()}`,
        s_no: 1,
        description: "",
        hsn_code: "68109100",
        uom: "Nos",
        quantity: 1,
        rate: 0,
        amount: 0
      }
    ]);
    setIsCreateOpen(true);
  };

  // Open Edit Dialog
  const handleOpenEdit = (dc: DeliveryChallan) => {
    setEditingDC(dc);
    setSelectedProjectId(dc.project_id || "");
    setDcNumber(dc.dc_number);
    setDcDate(dc.dc_date);
    setOrderNo(dc.order_no || "");
    setOrderDate(dc.order_date || dc.dc_date);
    setEwayBillNo(dc.eway_bill_no || "");
    setTransporterName(dc.transporter_name || "");
    setVehicleNumber(dc.vehicle_number);

    // Sync selected work order if matched
    const matchingOrder = allSalesOrders.find((o: any) => 
      o.work_order_no === dc.order_no || 
      o.wo_number === dc.order_no || 
      o.ref_no === dc.order_no || 
      o.id === dc.order_no
    );
    setSelectedWorkOrderId(matchingOrder?.id || "");
    setAvailableDeliveryAddresses([]);
    setIsAddressPickerOpen(false);

    setBillToName(dc.bill_to_name);
    setBillToAddress(dc.bill_to_address);
    setBillToContactPerson(dc.bill_to_contact_person || "");
    setBillToContactNo(dc.bill_to_contact_no || "");
    setBillToEmail(dc.bill_to_email || "");
    setBillToGstin(dc.bill_to_gstin || "");
    setBillToPan(dc.bill_to_pan || "");

    setPlaceOfSupplyName(dc.place_of_supply_name);
    setPlaceOfSupplyAddress(dc.place_of_supply_address);
    setPlaceOfSupplyContactPerson(dc.place_of_supply_contact_person || "");
    setPlaceOfSupplyContactNo(dc.place_of_supply_contact_no || "");
    setPlaceOfSupplyEmail(dc.place_of_supply_email || "");
    setPlaceOfSupplyGstin(dc.place_of_supply_gstin || "");
    setPlaceOfSupplyPan(dc.place_of_supply_pan || "");

    const items = (dc.items || []).map((it, idx) => ({
      ...it,
      s_no: idx + 1,
      hsn_code: it.hsn_code || "68109100",
      uom: it.uom || "m",
      rate: Number(it.rate || it.unit_rate || 0),
      amount: Number(it.amount || it.total_value || 0)
    }));
    setDcItems(items);
    setIsCreateOpen(true);
  };

  // Save Delivery Challan
  const handleSaveDC = async () => {
    if (!dcNumber.trim()) {
      toast.error("Please enter DC Number");
      return;
    }
    if (!vehicleNumber.trim()) {
      toast.error("Please enter Vehicle Number (e.g. TN13M6273)");
      return;
    }
    if (!billToName.trim()) {
      toast.error("Please enter Bill To Company Name");
      return;
    }
    const validItems = dcItems
      .filter(i => i.description.trim().length > 0)
      .map((item, idx) => ({ ...item, s_no: idx + 1 }));

    if (validItems.length === 0) {
      toast.error("Please enter a description for at least one item in the fields below");
      return;
    }

    const dcId = editingDC?.id || `dc-${Date.now()}`;
    const proj = projects.find((p: any) => p.id === selectedProjectId || p.project_code === selectedProjectId);

    const payload: DeliveryChallan = {
      id: dcId,
      dc_number: dcNumber.trim(),
      dc_date: dcDate,
      order_no: orderNo.trim() || undefined,
      order_date: orderDate || undefined,
      eway_bill_no: ewayBillNo.trim() || undefined,
      transporter_name: transporterName.trim() || undefined,
      vehicle_number: vehicleNumber.trim().toUpperCase(),
      vehicle_type: "Trailer / Flatbed (40ft)",
      
      supplier_name: VME_COMPANY_DETAILS.supplier.name,
      supplier_address: `${VME_COMPANY_DETAILS.supplier.line1}, ${VME_COMPANY_DETAILS.supplier.line2}, ${VME_COMPANY_DETAILS.supplier.line3}`,
      supplier_gstin: VME_COMPANY_DETAILS.supplier.gstin,

      dispatch_name: VME_COMPANY_DETAILS.dispatchFrom.name,
      dispatch_address: `${VME_COMPANY_DETAILS.dispatchFrom.line1}, ${VME_COMPANY_DETAILS.dispatchFrom.line2}, ${VME_COMPANY_DETAILS.dispatchFrom.line3}`,
      dispatch_gstin: VME_COMPANY_DETAILS.dispatchFrom.gstin,

      bill_to_name: billToName.trim(),
      bill_to_address: billToAddress.trim(),
      bill_to_contact_person: billToContactPerson.trim() || undefined,
      bill_to_contact_no: billToContactNo.trim() || undefined,
      bill_to_email: billToEmail.trim() || undefined,
      bill_to_gstin: billToGstin.trim() || undefined,
      bill_to_pan: billToPan.trim() || (billToGstin.length >= 12 ? billToGstin.substring(2, 12) : undefined),

      place_of_supply_name: placeOfSupplyName.trim() || billToName.trim(),
      place_of_supply_address: placeOfSupplyAddress.trim() || billToAddress.trim(),
      place_of_supply_contact_person: placeOfSupplyContactPerson.trim() || undefined,
      place_of_supply_contact_no: placeOfSupplyContactNo.trim() || undefined,
      place_of_supply_email: placeOfSupplyEmail.trim() || undefined,
      place_of_supply_gstin: placeOfSupplyGstin.trim() || billToGstin.trim() || undefined,
      place_of_supply_pan: placeOfSupplyPan.trim() || (placeOfSupplyGstin.length >= 12 ? placeOfSupplyGstin.substring(2, 12) : undefined),

      items: validItems,
      sub_total: formCalculations.subTotal,
      sgst_rate: formCalculations.sgstRate,
      sgst_amount: formCalculations.sgstAmount,
      cgst_rate: formCalculations.cgstRate,
      cgst_amount: formCalculations.cgstAmount,
      igst_rate: formCalculations.igstRate,
      igst_amount: formCalculations.igstAmount,
      total_amount: formCalculations.totalAmount,
      total_amount_in_words: formCalculations.words,

      project_id: selectedProjectId || undefined,
      project_code: proj?.project_code || "VME-PRJ",
      project_name: proj?.project_name || billToName.trim(),
      status: editingDC?.status || "Dispatched",
      created_by: "Sales / Dispatch Desk",
      created_at: editingDC?.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
      dispatched_at: editingDC?.dispatched_at || new Date().toISOString()
    };

    const cleanDb = sanitizeDeliveryChallanForDb(payload);

    // 1. Supabase Persistence
    try {
      await (supabase as any).from("delivery_challans").upsert(cleanDb, { onConflict: "id" });

      if (payload.status === "Dispatched" || payload.status === "Delivered") {
        const elementIds = validItems.map((it: any) => it.element_id).filter(Boolean);
        const marks = validItems.map((it: any) => it.mark).filter(Boolean);
        if (elementIds.length > 0) {
          await (supabase as any)
            .from("project_elements")
            .update({ status: "Dispatched" })
            .in("id", elementIds);
        } else if (marks.length > 0) {
          await (supabase as any)
            .from("project_elements")
            .update({ status: "Dispatched" })
            .in("mark", marks);
        }
      }
    } catch (e) {
      console.warn("Supabase upsert warning:", e);
    }

    toast.success(editingDC ? `Delivery Note DC ${payload.dc_number} updated!` : `Delivery Note DC ${payload.dc_number} created successfully!`);
    queryClient.invalidateQueries({ queryKey: ["sales_delivery_challans_list_v2"] });
    queryClient.invalidateQueries({ queryKey: ["tank-tracking-grid"] });
    setIsCreateOpen(false);
  };

  // Delete DC
  const handleDeleteDC = async (id: string, dcNo: string) => {
    if (!window.confirm(`Are you sure you want to delete Delivery Note DC "${dcNo}"?`)) return;

    try {
      await (supabase as any).from("delivery_challans").delete().eq("id", id);
    } catch (e) {}

    toast.success(`Delivery Note DC ${dcNo} deleted.`);
    queryClient.invalidateQueries({ queryKey: ["sales_delivery_challans_list_v2"] });
    if (viewingDC?.id === id) setViewingDC(null);
  };

  // Filtered List
  const filteredDCs = useMemo(() => {
    return deliveryChallans.filter(dc => {
      const matchStatus = statusFilter === "all" || dc.status === statusFilter;
      const matchProj = projectFilter === "all" || dc.project_id === projectFilter || dc.project_code === projectFilter;
      const q = searchTerm.trim().toLowerCase();
      const matchSearch = !q || 
        dc.dc_number.toLowerCase().includes(q) ||
        (dc.order_no && dc.order_no.toLowerCase().includes(q)) ||
        (dc.bill_to_name && dc.bill_to_name.toLowerCase().includes(q)) ||
        (dc.place_of_supply_name && dc.place_of_supply_name.toLowerCase().includes(q)) ||
        (dc.vehicle_number && dc.vehicle_number.toLowerCase().includes(q)) ||
        (dc.eway_bill_no && dc.eway_bill_no.toLowerCase().includes(q));

      return matchStatus && matchProj && matchSearch;
    });
  }, [deliveryChallans, statusFilter, projectFilter, searchTerm]);

  // Overall KPI metrics
  const kpiSummary = useMemo(() => {
    const totalCount = deliveryChallans.length;
    const totalAmount = deliveryChallans
      .filter(d => d.status !== "Cancelled")
      .reduce((sum, d) => sum + Number(d.total_amount || d.total_declared_value || 0), 0);
    const dispatchedCount = deliveryChallans.filter(d => d.status === "Dispatched" || d.status === "In-Transit").length;
    const deliveredCount = deliveryChallans.filter(d => d.status === "Delivered").length;

    return {
      totalCount,
      totalAmount,
      dispatchedCount,
      deliveredCount
    };
  }, [deliveryChallans]);

  return (
    <div className="min-h-screen bg-slate-50/50 dark:bg-slate-950/40 p-4 md:p-6 space-y-6">
      {/* Header */}
      <PageHeader
        title="Delivery Challan"
        subtitle="Create, track, and print official VME Precast Delivery Notes compliant with statutory dispatch & GST requirements."
        actions={
          <Button
            onClick={handleOpenCreate}
            className="bg-sky-600 hover:bg-sky-700 text-white shadow-sm font-medium gap-2"
          >
            <Plus className="h-4 w-4" /> New Delivery Challan
          </Button>
        }
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border border-slate-200/80 dark:border-slate-800 shadow-sm bg-white dark:bg-slate-900">
          <CardContent className="p-4 flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Total Delivery Notes</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100">{kpiSummary.totalCount}</p>
              <p className="text-[11px] text-slate-500">All registered challans</p>
            </div>
            <div className="h-10 w-10 rounded-lg bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center">
              <FileText className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border border-slate-200/80 dark:border-slate-800 shadow-sm bg-white dark:bg-slate-900">
          <CardContent className="p-4 flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">In-Transit / Dispatched</p>
              <p className="text-2xl font-bold text-amber-600 dark:text-amber-400">{kpiSummary.dispatchedCount}</p>
              <p className="text-[11px] text-slate-500">Active trailers on route</p>
            </div>
            <div className="h-10 w-10 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Truck className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border border-slate-200/80 dark:border-slate-800 shadow-sm bg-white dark:bg-slate-900">
          <CardContent className="p-4 flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Delivered & Acknowledged</p>
              <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">{kpiSummary.deliveredCount}</p>
              <p className="text-[11px] text-slate-500">Completed shipments</p>
            </div>
            <div className="h-10 w-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border border-slate-200/80 dark:border-slate-800 shadow-sm bg-white dark:bg-slate-900">
          <CardContent className="p-4 flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Total Dispatched Value</p>
              <p className="text-2xl font-bold text-indigo-600 dark:text-indigo-400">₹ {formatCurrency(kpiSummary.totalAmount)}</p>
              <p className="text-[11px] text-slate-500">Invoice value including GST</p>
            </div>
            <div className="h-10 w-10 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <Scale className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filter and Search Bar */}
      <Card className="border border-slate-200/80 dark:border-slate-800 shadow-sm bg-white dark:bg-slate-900">
        <CardContent className="p-4 flex flex-col md:flex-row gap-3 items-center justify-between">
          <div className="relative w-full md:w-96">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search DC No, Order No, Client, Vehicle No..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-xs h-9"
            />
          </div>

          <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto">
            <Select value={projectFilter} onValueChange={setProjectFilter}>
              <SelectTrigger className="w-[180px] text-xs h-9 bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800">
                <SelectValue placeholder="All Projects" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Projects</SelectItem>
                {projects.map((p: any) => (
                  <SelectItem key={p.id} value={p.id} className="text-xs">
                    {p.project_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[140px] text-xs h-9 bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800">
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="Draft">Draft</SelectItem>
                <SelectItem value="Dispatched">Dispatched</SelectItem>
                <SelectItem value="In-Transit">In-Transit</SelectItem>
                <SelectItem value="Delivered">Delivered</SelectItem>
                <SelectItem value="Cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>

            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              className="h-9 px-3 text-xs gap-1.5 border-slate-200 dark:border-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Delivery Challans Data Table */}
      <Card className="border border-slate-200/80 dark:border-slate-800 shadow-sm bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-slate-50 dark:bg-slate-800/50">
              <TableRow className="border-b border-slate-200 dark:border-slate-800 text-xs">
                <TableHead className="font-semibold text-slate-700 dark:text-slate-300 w-24">DC No</TableHead>
                <TableHead className="font-semibold text-slate-700 dark:text-slate-300 w-28">DC Date</TableHead>
                <TableHead className="font-semibold text-slate-700 dark:text-slate-300">Order No & Date</TableHead>
                <TableHead className="font-semibold text-slate-700 dark:text-slate-300">Bill To / Client</TableHead>
                <TableHead className="font-semibold text-slate-700 dark:text-slate-300">Place of Supply / Site</TableHead>
                <TableHead className="font-semibold text-slate-700 dark:text-slate-300">Vehicle / Transporter</TableHead>
                <TableHead className="font-semibold text-slate-700 dark:text-slate-300 text-center">Items</TableHead>
                <TableHead className="font-semibold text-slate-700 dark:text-slate-300 text-right">Total Amount (₹)</TableHead>
                <TableHead className="font-semibold text-slate-700 dark:text-slate-300 text-center w-28">Status</TableHead>
                <TableHead className="font-semibold text-slate-700 dark:text-slate-300 text-right w-36">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={10} className="h-32 text-center text-slate-500 text-xs">
                    <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2 text-sky-600" />
                    Loading delivery challans...
                  </TableCell>
                </TableRow>
              ) : filteredDCs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={10} className="h-44 text-center">
                    <div className="flex flex-col items-center justify-center space-y-2 text-slate-500">
                      <FileText className="h-8 w-8 text-slate-300" />
                      <p className="font-medium text-sm text-slate-700 dark:text-slate-300">No Delivery Challans Found</p>
                      <p className="text-xs text-slate-400 max-w-sm">
                        Create your first official VME Precast Delivery Note using the button below.
                      </p>
                      <Button
                        onClick={handleOpenCreate}
                        size="sm"
                        className="mt-2 bg-sky-600 hover:bg-sky-700 text-white text-xs gap-1.5"
                      >
                        <Plus className="h-3.5 w-3.5" /> Create Delivery Challan
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filteredDCs.map((dc) => (
                  <TableRow
                    key={dc.id}
                    className="border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 text-xs transition-colors"
                  >
                    <TableCell>
                      <button
                        type="button"
                        onClick={() => setViewingDC(dc)}
                        className="font-bold text-sky-600 dark:text-sky-400 hover:text-sky-800 dark:hover:text-sky-300 hover:underline cursor-pointer text-left transition-colors font-mono"
                        title="Click to preview Delivery Note"
                      >
                        {dc.dc_number}
                      </button>
                    </TableCell>
                    <TableCell className="text-slate-600 dark:text-slate-300">
                      {formatDateDMY(dc.dc_date)}
                    </TableCell>
                    <TableCell>
                      <div className="space-y-0.5">
                        <p className="font-medium text-slate-800 dark:text-slate-200">{dc.order_no || "—"}</p>
                        {dc.order_date && (
                          <p className="text-[10px] text-slate-400">Dt: {formatDateDMY(dc.order_date)}</p>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="space-y-0.5 max-w-[200px]">
                        <p className="font-medium text-slate-900 dark:text-slate-100 truncate">{dc.bill_to_name}</p>
                        <p className="text-[10px] text-slate-400 truncate">GST: {dc.bill_to_gstin || "—"}</p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="space-y-0.5 max-w-[200px]">
                        <p className="font-medium text-slate-800 dark:text-slate-200 truncate">{dc.place_of_supply_name}</p>
                        <p className="text-[10px] text-slate-400 truncate">{dc.place_of_supply_address}</p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="space-y-0.5">
                        <p className="font-semibold text-slate-800 dark:text-slate-200">{dc.vehicle_number}</p>
                        <p className="text-[10px] text-slate-500">{dc.transporter_name || "—"}</p>
                      </div>
                    </TableCell>
                    <TableCell className="text-center font-medium">
                      <span className="inline-block bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded text-[11px]">
                        {dc.items?.length || 0}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-bold text-slate-900 dark:text-slate-100">
                      ₹ {formatCurrency(dc.total_amount || dc.total_declared_value)}
                    </TableCell>
                    <TableCell className="text-center">
                      {renderStatusBadge(dc.status)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleOpenEdit(dc)}
                                className="h-7 w-7 text-amber-600 hover:text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950/50"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Edit Delivery Challan</TooltipContent>
                          </Tooltip>
                        </TooltipProvider>

                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleDeleteDC(dc.id, dc.dc_number)}
                                className="h-7 w-7 text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Delete</TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* ========================================================================= */}
      {/* MODAL: CREATE / EDIT DELIVERY CHALLAN */}
      {/* ========================================================================= */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto p-0">
          <DialogHeader className="p-5 pb-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 sticky top-0 z-20">
            <div className="flex items-center justify-between">
              <div>
                <DialogTitle className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Truck className="h-5 w-5 text-sky-600" />
                  {editingDC ? `Edit Delivery Note - DC ${editingDC.dc_number}` : "Create Official Delivery Note (DC)"}
                </DialogTitle>
                <p className="text-xs text-slate-500 mt-0.5">
                  VME Precast Standard Delivery Note format with GST, Transport, and Line Item details.
                </p>
              </div>
              <Badge variant="outline" className="text-xs font-mono bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300">
                DC No: {dcNumber || "—"}
              </Badge>
            </div>
          </DialogHeader>

          <div className="p-5 space-y-6">
            {/* 1. Header Grid */}
            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-2">
                <FileText className="h-3.5 w-3.5 text-sky-600" /> 1. Order & Dispatch Header
              </h3>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">DC Number (Auto) *</Label>
                  <Input
                    readOnly
                    value={dcNumber}
                    className="h-8 text-xs font-mono font-bold bg-muted/40 text-foreground cursor-not-allowed border-border/80 select-none"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">DC Date *</Label>
                  <Input
                    type="date"
                    value={dcDate}
                    onChange={(e) => setDcDate(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>

                {/* Work Order Dropdown from Sales Orders */}
                <div className="space-y-1 md:col-span-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Briefcase className="h-3.5 w-3.5 text-sky-600" /> Work Order No (from Sales Orders)
                    </Label>
                    {selectedWorkOrderId && (
                      <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                        <CheckCircle2 className="h-3 w-3" /> Auto-populated
                      </span>
                    )}
                  </div>
                  <Select 
                    value={selectedWorkOrderId} 
                    onValueChange={handleWorkOrderSelect}
                  >
                    <SelectTrigger className="h-8 text-xs bg-white dark:bg-slate-900 border-sky-300 dark:border-sky-700 font-semibold">
                      <SelectValue placeholder="-- Select Work Order from Sales Orders --" />
                    </SelectTrigger>
                    <SelectContent className="max-h-72">
                      <SelectItem value="none" className="text-xs text-slate-500 italic">
                        -- None (Custom / Manual Entry) --
                      </SelectItem>
                      {allSalesOrders.map((so: any) => {
                        const woNo = so.work_order_no || so.wo_number || so.ref_no || "WO";
                        const client = (() => { try { return JSON.parse(so.remarks || "{}")?.client_name_override; } catch { return ""; } })() || so.contractor?.company_name || so.company_name || "Client";
                        return (
                          <SelectItem key={so.id} value={so.id} className="text-xs">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-sky-700 dark:text-sky-400 font-mono">WO #{woNo}</span>
                              <span className="text-slate-400">|</span>
                              <span className="truncate max-w-[220px] text-slate-700 dark:text-slate-200">{client}</span>
                              {so.status && (
                                <Badge variant="outline" className="text-[9px] px-1 py-0 h-4">
                                  {so.status}
                                </Badge>
                              )}
                            </div>
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">Order No Ref</Label>
                  <Input
                    value={orderNo}
                    onChange={(e) => setOrderNo(e.target.value)}
                    placeholder="e.g. 800733"
                    className="h-8 text-xs font-medium font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">Order Date</Label>
                  <Input
                    type="date"
                    value={orderDate}
                    onChange={(e) => setOrderDate(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">E-way Bill No</Label>
                  <Input
                    value={ewayBillNo}
                    onChange={(e) => setEwayBillNo(e.target.value)}
                    placeholder="e.g. 241829104812"
                    className="h-8 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">Transporter Name</Label>
                  <Input
                    value={transporterName}
                    onChange={(e) => setTransporterName(e.target.value)}
                    placeholder="e.g. VME Logistics"
                    className="h-8 text-xs"
                  />
                </div>

                <div className="space-y-1 md:col-span-2">
                  <Label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">Vehicle / Trailer Number *</Label>
                  <Input
                    value={vehicleNumber}
                    onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                    placeholder="e.g. TN13M6273"
                    className="h-8 text-xs font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400"
                  />
                </div>
              </div>
            </div>

            {/* 2. Bill To & Place of Supply */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Bill To */}
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-2">
                    <Building2 className="h-3.5 w-3.5 text-sky-600" /> Bill To
                  </h3>
                  {projects.length > 0 && (
                    <Select value={selectedProjectId} onValueChange={handleProjectSelect}>
                      <SelectTrigger className="w-36 h-7 text-[10px]">
                        <SelectValue placeholder="Autofill Project" />
                      </SelectTrigger>
                      <SelectContent>
                        {projects.map((p: any) => (
                          <SelectItem key={p.id} value={p.id} className="text-xs">
                            {p.project_name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                <div className="space-y-2 text-xs">
                  <div>
                    <Label className="text-[11px] text-slate-500">Company Name *</Label>
                    <Input
                      value={billToName}
                      onChange={(e) => setBillToName(e.target.value)}
                      className="h-8 text-xs font-semibold"
                    />
                  </div>

                  <div>
                    <Label className="text-[11px] text-slate-500">Address *</Label>
                    <Textarea
                      value={billToAddress}
                      onChange={(e) => setBillToAddress(e.target.value)}
                      rows={2}
                      className="text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label className="text-[11px] text-slate-500">Contact Person</Label>
                      <Input
                        value={billToContactPerson}
                        onChange={(e) => setBillToContactPerson(e.target.value)}
                        className="h-7 text-xs"
                      />
                    </div>
                    <div>
                      <Label className="text-[11px] text-slate-500">Contact No</Label>
                      <Input
                        value={billToContactNo}
                        onChange={(e) => setBillToContactNo(e.target.value)}
                        className="h-7 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label className="text-[11px] text-slate-500">GSTIN</Label>
                      <Input
                        value={billToGstin}
                        onChange={(e) => {
                          const val = e.target.value.toUpperCase();
                          setBillToGstin(val);
                          if (val.length >= 12 && !billToPan) setBillToPan(val.substring(2, 12));
                        }}
                        className="h-7 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <Label className="text-[11px] text-slate-500">PAN Number</Label>
                      <Input
                        value={billToPan}
                        onChange={(e) => setBillToPan(e.target.value.toUpperCase())}
                        className="h-7 text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Place of Supply / Work */}
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-2">
                    <MapPin className="h-3.5 w-3.5 text-sky-600" /> Place of Supply / Work
                  </h3>
                  <div className="flex items-center gap-1.5">
                    {availableDeliveryAddresses.length > 1 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setIsAddressPickerOpen(true)}
                        className="h-6 text-[10px] text-sky-700 bg-sky-50 dark:bg-sky-950 dark:text-sky-300 border-sky-300 dark:border-sky-700 hover:bg-sky-100 flex items-center gap-1 font-semibold"
                      >
                        <MapPin className="h-3 w-3 text-sky-600" /> Choose Site Address ({availableDeliveryAddresses.length} available)
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setPlaceOfSupplyName(billToName);
                        setPlaceOfSupplyAddress(billToAddress);
                        setPlaceOfSupplyGstin(billToGstin);
                        setPlaceOfSupplyPan(billToPan);
                      }}
                      className="h-6 text-[10px] text-sky-600 hover:text-sky-700"
                    >
                      Copy Bill To
                    </Button>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div>
                    <Label className="text-[11px] text-slate-500">Site / Work Client Name *</Label>
                    <Input
                      value={placeOfSupplyName}
                      onChange={(e) => setPlaceOfSupplyName(e.target.value)}
                      className="h-8 text-xs font-semibold"
                    />
                  </div>

                  <div>
                    <Label className="text-[11px] text-slate-500">Site Address *</Label>
                    <Textarea
                      value={placeOfSupplyAddress}
                      onChange={(e) => setPlaceOfSupplyAddress(e.target.value)}
                      rows={2}
                      className="text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label className="text-[11px] text-slate-500">Contact Person</Label>
                      <Input
                        value={placeOfSupplyContactPerson}
                        onChange={(e) => setPlaceOfSupplyContactPerson(e.target.value)}
                        className="h-7 text-xs"
                      />
                    </div>
                    <div>
                      <Label className="text-[11px] text-slate-500">Contact No</Label>
                      <Input
                        value={placeOfSupplyContactNo}
                        onChange={(e) => setPlaceOfSupplyContactNo(e.target.value)}
                        className="h-7 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label className="text-[11px] text-slate-500">GSTIN</Label>
                      <Input
                        value={placeOfSupplyGstin}
                        onChange={(e) => {
                          const val = e.target.value.toUpperCase();
                          setPlaceOfSupplyGstin(val);
                          if (val.length >= 12 && !placeOfSupplyPan) setPlaceOfSupplyPan(val.substring(2, 12));
                        }}
                        className="h-7 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <Label className="text-[11px] text-slate-500">PAN Number</Label>
                      <Input
                        value={placeOfSupplyPan}
                        onChange={(e) => setPlaceOfSupplyPan(e.target.value.toUpperCase())}
                        className="h-7 text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 3. Line Items (Dispatched Goods) */}
            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-2">
                    <Layers3 className="h-3.5 w-3.5 text-sky-600" /> 3. Line Items (Dispatched Goods)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Select project to load casted precast inventory and auto-fill customer information.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    onClick={() => {
                      setSelectedCastedElementIds([]);
                      setIsCastedPickerOpen(true);
                    }}
                    disabled={availableElementsForProject.length === 0}
                    className="h-8 bg-sky-600 hover:bg-sky-700 text-white text-xs gap-1.5 font-semibold shadow-xs disabled:opacity-50"
                  >
                    <PackageCheck className="h-3.5 w-3.5" /> Select Casted Products ({availableElementsForProject.length})
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleAddNewBlankItem}
                    className="h-8 text-xs gap-1.5 font-semibold"
                  >
                    <Plus className="h-3.5 w-3.5" /> + Add Blank Item
                  </Button>
                </div>
              </div>

              {/* Project Selection for Line Items */}
              <div className="p-3 bg-sky-50/80 dark:bg-sky-950/40 rounded-lg border border-sky-200 dark:border-sky-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                <div className="flex items-center gap-2.5">
                  <div className="h-8 w-8 rounded bg-sky-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <Building2 className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-sky-950 dark:text-sky-100 flex items-center gap-2">
                      <span>Project:</span>
                      {currentSelectedProject ? (
                        <Badge className="bg-sky-600 text-white text-[11px] px-2 py-0.5 font-semibold">
                          {currentSelectedProject.project_name}
                        </Badge>
                      ) : (
                        <span className="text-slate-500 italic font-normal text-xs">No project selected</span>
                      )}
                    </div>
                    <p className="text-[11px] text-sky-700 dark:text-sky-300">
                      {selectedProjectId 
                        ? `${availableElementsForProject.length} casted product(s) loaded for this project` 
                        : "Select a project to load its casted elements inventory & auto-populate client details"}
                    </p>
                  </div>
                </div>

                <div className="w-full sm:w-80">
                  <Select value={selectedProjectId} onValueChange={handleProjectSelect}>
                    <SelectTrigger className="h-8 text-xs bg-white dark:bg-slate-900 border-sky-300 dark:border-sky-700 font-semibold shadow-xs">
                      <SelectValue placeholder="-- Select Project --" />
                    </SelectTrigger>
                    <SelectContent>
                      {projects.map((p: any) => (
                        <SelectItem key={p.id || p.project_code} value={p.id || p.project_code} className="text-xs">
                          <div className="flex flex-col">
                            <span className="font-semibold">{p.project_name}</span>
                            {p.project_code && <span className="text-[10px] text-slate-400">{p.project_code}</span>}
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Quick Pick Cast Elements Chips or Prompt */}
              {selectedProjectId && availableElementsForProject.length > 0 ? (
                <div className="p-3 bg-sky-50/50 dark:bg-sky-950/30 rounded-lg border border-sky-200 dark:border-sky-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-bold text-sky-900 dark:text-sky-200 flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-sky-600" />
                      Quick Click to Add Casted Products ({currentSelectedProject?.project_name}):
                    </p>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSelectedCastedElementIds([]);
                        setIsCastedPickerOpen(true);
                      }}
                      className="h-5 text-[10px] text-sky-700 dark:text-sky-300 hover:text-sky-800 font-semibold p-0"
                    >
                      Browse All / Multi-Select →
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                    {availableElementsForProject.map((el: any) => (
                      <Button
                        key={el.id}
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleAddElementFromDb(el)}
                        className="h-6 text-[10px] px-2 gap-1.5 bg-white dark:bg-slate-900 hover:bg-sky-100 dark:hover:bg-sky-900/40 hover:border-sky-400 text-slate-800 dark:text-slate-200"
                      >
                        <Plus className="h-2.5 w-2.5 text-sky-600" />
                        <span className="font-semibold">{el.mark}</span>
                        <span className="text-slate-400 font-normal">({el.element_type || el.type || "Precast"})</span>
                        <span className="text-sky-700 dark:text-sky-300 font-mono font-bold">₹{formatCurrency(el.unit_rate || el.rate || 0)}</span>
                      </Button>
                    ))}
                  </div>
                </div>
              ) : !selectedProjectId ? (
                <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-between text-xs text-slate-500">
                  <div className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-slate-400 shrink-0" />
                    <span>Select a project from the dropdown above to load its registered casted products.</span>
                  </div>
                </div>
              ) : null}

              {/* Separate Form Cards / Fields for Each Item */}
              <div className="space-y-3">
                {dcItems.map((it, idx) => (
                  <div 
                    key={it.id} 
                    className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 space-y-3 relative hover:border-sky-300 dark:hover:border-sky-800 transition-colors"
                  >
                    <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                      <div className="flex items-center gap-2">
                        <span className="h-5 w-5 rounded-full bg-sky-100 dark:bg-sky-900/60 text-sky-700 dark:text-sky-300 font-bold text-xs flex items-center justify-center">
                          {idx + 1}
                        </span>
                        <span className="font-bold text-xs text-slate-800 dark:text-slate-200">
                          Item #{idx + 1} Details
                        </span>
                        {currentSelectedProject && (
                          <Badge variant="outline" className="text-[10px] bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300 border-sky-300 gap-1 font-semibold">
                            <Building2 className="h-3 w-3 text-sky-600" /> {currentSelectedProject.project_name}
                          </Badge>
                        )}
                        {it.element_mark && (
                          <Badge variant="outline" className="text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            {it.element_type || "Precast Element"}
                          </Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Line Total</span>
                          <span className="text-xs font-bold text-sky-600 dark:text-sky-400">
                            ₹ {formatCurrency(it.amount)}
                          </span>
                        </div>
                        {dcItems.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleRemoveItem(it.id)}
                            className="h-7 w-7 p-0 text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Quick Select Casted Product Dropdown for this Item */}
                    {availableElementsForProject.length > 0 && (
                      <div className="p-2 bg-white dark:bg-slate-900 rounded border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                          <PackageCheck className="h-3.5 w-3.5 text-sky-600" />
                          Select Casted Product for this Row:
                        </div>
                        <div className="w-full sm:w-80">
                          <Select
                            value={it.element_id || "manual"}
                            onValueChange={(val) => handleSelectElementForItem(it.id, val)}
                          >
                            <SelectTrigger className="h-7 text-xs bg-sky-50/50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-200 font-medium">
                              <SelectValue placeholder="-- Select Casted Product --" />
                            </SelectTrigger>
                            <SelectContent className="max-h-60">
                              <SelectItem value="manual" className="text-xs text-slate-500 italic">
                                -- Custom / Manual Entry --
                              </SelectItem>
                              {availableElementsForProject.map((el: any) => (
                                <SelectItem key={el.id} value={el.id} className="text-xs">
                                  {el.mark} ({el.element_type || el.type || "Precast"}) - ₹{formatCurrency(el.unit_rate || el.rate || 0)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    )}

                    {/* Separate Labeled Input Fields Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
                      {/* Description */}
                      <div className="sm:col-span-6 space-y-1">
                        <Label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                          Description / Item Name *
                        </Label>
                        <Input
                          value={it.description}
                          onChange={(e) => handleUpdateItemField(it.id, "description", e.target.value)}
                          className="h-8 text-xs bg-white dark:bg-slate-900 font-medium"
                        />
                      </div>

                      {/* HSN Code */}
                      <div className="sm:col-span-2 space-y-1">
                        <Label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                          HSN Code
                        </Label>
                        <Input
                          value={it.hsn_code}
                          onChange={(e) => handleUpdateItemField(it.id, "hsn_code", e.target.value)}
                          className="h-8 text-xs font-mono bg-white dark:bg-slate-900"
                        />
                      </div>

                      {/* UOM */}
                      <div className="sm:col-span-2 space-y-1">
                        <Label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                          UOM
                        </Label>
                        <Select 
                          value={it.uom} 
                          onValueChange={(val) => handleUpdateItemField(it.id, "uom", val)}
                        >
                          <SelectTrigger className="h-8 text-xs bg-white dark:bg-slate-900">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {UOM_OPTIONS.map(u => (
                              <SelectItem key={u} value={u} className="text-xs">{u}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      {/* Quantity */}
                      <div className="sm:col-span-1 space-y-1">
                        <Label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                          Qty
                        </Label>
                        <Input
                          type="number"
                          step="0.001"
                          value={it.quantity}
                          onChange={(e) => handleUpdateItemField(it.id, "quantity", e.target.value)}
                          className="h-8 text-xs text-right font-medium bg-white dark:bg-slate-900"
                        />
                      </div>

                      {/* Rate */}
                      <div className="sm:col-span-1 space-y-1">
                        <Label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                          Rate (₹)
                        </Label>
                        <Input
                          type="number"
                          step="0.5"
                          value={it.rate}
                          onChange={(e) => handleUpdateItemField(it.id, "rate", e.target.value)}
                          className="h-8 text-xs text-right font-medium bg-white dark:bg-slate-900"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <Button
                type="button"
                variant="outline"
                onClick={handleAddNewBlankItem}
                className="w-full h-9 border-dashed border-sky-300 dark:border-sky-800 text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 text-xs font-semibold gap-1.5"
              >
                <Plus className="h-3.5 w-3.5" /> + Add Another Item Field
              </Button>

              {/* Totals Breakdown */}
              <div className="flex flex-col sm:flex-row justify-between items-start gap-4 pt-2">
                <div className="space-y-1 text-xs text-slate-600 dark:text-slate-400 max-w-md">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Total in Words:</span>
                  <p className="italic font-medium text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-800/50 p-2 rounded border border-slate-200 dark:border-slate-800">
                    {formCalculations.words}
                  </p>
                </div>

                <div className="w-full sm:w-72 bg-slate-50 dark:bg-slate-800/50 p-3 rounded border border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>Sub Total:</span>
                    <span className="font-medium text-slate-900 dark:text-slate-100">₹ {formatCurrency(formCalculations.subTotal)}</span>
                  </div>
                  {formCalculations.sgstRate > 0 && (
                    <div className="flex justify-between text-slate-600 dark:text-slate-400">
                      <span>SGST 9%:</span>
                      <span className="font-medium text-slate-900 dark:text-slate-100">₹ {formatCurrency(formCalculations.sgstAmount)}</span>
                    </div>
                  )}
                  {formCalculations.cgstRate > 0 && (
                    <div className="flex justify-between text-slate-600 dark:text-slate-400">
                      <span>CGST 9%:</span>
                      <span className="font-medium text-slate-900 dark:text-slate-100">₹ {formatCurrency(formCalculations.cgstAmount)}</span>
                    </div>
                  )}
                  {formCalculations.igstRate > 0 && (
                    <div className="flex justify-between text-slate-600 dark:text-slate-400">
                      <span>IGST 18%:</span>
                      <span className="font-medium text-slate-900 dark:text-slate-100">₹ {formatCurrency(formCalculations.igstAmount)}</span>
                    </div>
                  )}
                  <div className="border-t border-slate-200 dark:border-slate-700 pt-1.5 flex justify-between font-bold text-sm text-slate-900 dark:text-slate-100">
                    <span>Total:</span>
                    <span className="text-sky-600 dark:text-sky-400">₹ {formatCurrency(formCalculations.totalAmount)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 sticky bottom-0 z-20">
            <Button variant="outline" onClick={() => setIsCreateOpen(false)} className="text-xs">
              Cancel
            </Button>
            <Button onClick={handleSaveDC} className="bg-sky-600 hover:bg-sky-700 text-white text-xs gap-1.5">
              <Check className="h-4 w-4" /> {editingDC ? "Update Delivery Note" : "Save & Generate Delivery Note"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL: SELECT CASTED PRODUCTS FROM PROJECT */}
      {/* ========================================================================= */}
      <Dialog open={isCastedPickerOpen} onOpenChange={setIsCastedPickerOpen}>
        <DialogContent className="max-w-4xl max-h-[88vh] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="p-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <DialogTitle className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <PackageCheck className="h-5 w-5 text-sky-600" />
                  Select Casted Products from Project
                </DialogTitle>
                <p className="text-xs text-slate-500 mt-0.5">
                  Choose from casted precast inventory to add directly to this Delivery Challan.
                </p>
              </div>

              {projects.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-500 font-medium">Project:</span>
                  <Select value={selectedProjectId} onValueChange={handleProjectSelect}>
                    <SelectTrigger className="w-56 h-8 text-xs bg-white dark:bg-slate-800 font-semibold">
                      <SelectValue placeholder="Select Project" />
                    </SelectTrigger>
                    <SelectContent>
                      {projects.map((p: any) => (
                        <SelectItem key={p.id || p.project_code} value={p.id || p.project_code} className="text-xs">
                          {p.project_name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          </DialogHeader>

          {/* Filter Bar */}
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
            <div className="sm:col-span-7 relative">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                placeholder="Search by Mark, Type, or Dimensions..."
                value={castedPickerSearch}
                onChange={(e) => setCastedPickerSearch(e.target.value)}
                className="pl-9 h-8 text-xs bg-slate-50 dark:bg-slate-900"
              />
            </div>

            <div className="sm:col-span-5 flex items-center gap-2">
              <Select value={castedPickerCategory} onValueChange={setCastedPickerCategory}>
                <SelectTrigger className="h-8 text-xs bg-slate-50 dark:bg-slate-900">
                  <SelectValue placeholder="All Categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Element Types</SelectItem>
                  <SelectItem value="Drain Base">Drain Base</SelectItem>
                  <SelectItem value="Drain Wall">Drain Wall</SelectItem>
                  <SelectItem value="Drain Cover">Drain Cover</SelectItem>
                  <SelectItem value="Column">Column</SelectItem>
                  <SelectItem value="Beam">Beam</SelectItem>
                  <SelectItem value="Slab">Slab</SelectItem>
                  <SelectItem value="Wall Panel">Wall Panel</SelectItem>
                  <SelectItem value="Box Culvert">Box Culvert</SelectItem>
                  <SelectItem value="Staircase">Staircase</SelectItem>
                </SelectContent>
              </Select>

              {filteredPickerElements.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (selectedCastedElementIds.length === filteredPickerElements.length) {
                      setSelectedCastedElementIds([]);
                    } else {
                      setSelectedCastedElementIds(filteredPickerElements.map((e: any) => e.id));
                    }
                  }}
                  className="h-8 text-xs whitespace-nowrap"
                >
                  {selectedCastedElementIds.length === filteredPickerElements.length ? "Deselect All" : "Select All"}
                </Button>
              )}
            </div>
          </div>

          {/* Table of Available Casted Elements */}
          <div className="flex-1 overflow-y-auto p-4">
            {filteredPickerElements.length === 0 ? (
              <div className="py-12 text-center text-slate-400 space-y-2">
                <Layers3 className="h-8 w-8 mx-auto opacity-40 text-slate-400" />
                <p className="text-xs font-semibold">No casted products matching your criteria</p>
                <p className="text-[11px] text-slate-500">Try adjusting your search or category filter</p>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="text-xs">
                    <TableHead className="w-10 text-center">
                      <Checkbox
                        checked={selectedCastedElementIds.length > 0 && selectedCastedElementIds.length === filteredPickerElements.length}
                        onCheckedChange={(checked) => {
                          if (checked) {
                            setSelectedCastedElementIds(filteredPickerElements.map((e: any) => e.id));
                          } else {
                            setSelectedCastedElementIds([]);
                          }
                        }}
                      />
                    </TableHead>
                    <TableHead>Element Mark / Name</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Dimensions / Specs</TableHead>
                    <TableHead className="text-center">Grade</TableHead>
                    <TableHead className="text-center">Status</TableHead>
                    <TableHead className="text-right">Rate (₹)</TableHead>
                    <TableHead className="text-center w-20">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPickerElements.map((el: any) => {
                    const isSelected = selectedCastedElementIds.includes(el.id);
                    return (
                      <TableRow
                        key={el.id}
                        className={`text-xs hover:bg-sky-50/50 dark:hover:bg-sky-950/30 cursor-pointer ${isSelected ? "bg-sky-50/70 dark:bg-sky-950/40" : ""}`}
                        onClick={() => {
                          setSelectedCastedElementIds(prev => 
                            prev.includes(el.id) ? prev.filter(x => x !== el.id) : [...prev, el.id]
                          );
                        }}
                      >
                        <TableCell className="text-center" onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={(checked) => {
                              setSelectedCastedElementIds(prev => 
                                checked ? [...prev, el.id] : prev.filter(x => x !== el.id)
                              );
                            }}
                          />
                        </TableCell>
                        <TableCell className="font-bold text-slate-900 dark:text-slate-100">
                          {el.mark}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[10px] bg-slate-50 dark:bg-slate-900">
                            {el.element_type || el.type || "Precast"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-slate-600 dark:text-slate-400 font-mono text-[11px]">
                          {el.dimensions || "—"}
                        </TableCell>
                        <TableCell className="text-center font-semibold text-slate-700 dark:text-slate-300">
                          {el.concrete_grade || "M40"}
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-0 text-[10px] font-semibold gap-1">
                            <CheckCircle2 className="h-3 w-3" /> Casted
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right font-mono font-bold text-slate-900 dark:text-slate-100">
                          ₹ {formatCurrency(el.unit_rate || el.rate || 0)}
                        </TableCell>
                        <TableCell className="text-center" onClick={(e) => e.stopPropagation()}>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleAddElementFromDb(el)}
                            className="h-6 text-[10px] px-2 bg-sky-600 hover:bg-sky-700 text-white gap-1"
                          >
                            <Plus className="h-2.5 w-2.5" /> Add
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </div>

          <DialogFooter className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between">
            <div className="text-xs text-slate-600 dark:text-slate-400 font-medium">
              <span className="font-bold text-sky-600 dark:text-sky-400">{selectedCastedElementIds.length}</span> product(s) selected
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsCastedPickerOpen(false)}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleAddSelectedCastedProducts}
                disabled={selectedCastedElementIds.length === 0}
                className="bg-sky-600 hover:bg-sky-700 text-white text-xs gap-1.5 font-semibold"
              >
                <Check className="h-4 w-4" /> Add Selected Products ({selectedCastedElementIds.length})
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL: CHOOSE DELIVERY / SITE ADDRESS FOR MULTI-LOCATION WORK ORDERS */}
      {/* ========================================================================= */}
      <Dialog open={isAddressPickerOpen} onOpenChange={setIsAddressPickerOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="p-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-sky-100 dark:bg-sky-900/50 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
                <MapPin className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  Select Delivery / Site Destination Address
                </DialogTitle>
                <p className="text-xs text-slate-500 mt-0.5">
                  This Work Order / Client has {availableDeliveryAddresses.length} registered site destinations. Choose which delivery address to apply to this Delivery Challan:
                </p>
              </div>
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto p-5 space-y-3">
            {availableDeliveryAddresses.map((opt, idx) => {
              const isSelected = placeOfSupplyAddress.trim() === opt.address.trim();
              return (
                <div
                  key={opt.id || idx}
                  onClick={() => handleApplyDeliveryAddress(opt)}
                  className={`p-4 rounded-xl border-2 transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isSelected 
                      ? "border-sky-600 bg-sky-50/70 dark:bg-sky-950/40 shadow-xs" 
                      : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-300 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  }`}
                >
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-sky-600" />
                        {opt.label || `Delivery Option ${idx + 1}`}
                      </span>
                      {opt.address_type && (
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                          {opt.address_type}
                        </Badge>
                      )}
                      <Badge className="text-[10px] bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border-0">
                        {opt.source}
                      </Badge>
                      {isSelected && (
                        <Badge className="bg-emerald-600 text-white text-[10px] font-semibold flex items-center gap-0.5">
                          <Check className="h-3 w-3" /> Current Selection
                        </Badge>
                      )}
                    </div>

                    <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                      {opt.address}
                    </p>

                    {(opt.contact_person || opt.contact_no || opt.gstin) && (
                      <div className="flex items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400 pt-1 flex-wrap">
                        {opt.contact_person && (
                          <span>Contact: <strong className="text-slate-700 dark:text-slate-200">{opt.contact_person}</strong></span>
                        )}
                        {opt.contact_no && (
                          <span>Phone: <strong className="text-slate-700 dark:text-slate-200">{opt.contact_no}</strong></span>
                        )}
                        {opt.gstin && (
                          <span>GSTIN: <strong className="font-mono text-slate-700 dark:text-slate-200">{opt.gstin}</strong></span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="shrink-0 flex items-center">
                    <Button
                      type="button"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleApplyDeliveryAddress(opt);
                      }}
                      className={`h-8 text-xs font-semibold gap-1.5 ${
                        isSelected 
                          ? "bg-sky-600 hover:bg-sky-700 text-white" 
                          : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-sky-600 hover:text-white"
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" /> {isSelected ? "Selected" : "Use This Address"}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          <DialogFooter className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between">
            <p className="text-xs text-slate-500">
              You can also customize or edit the destination address manually in the Place of Supply fields.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsAddressPickerOpen(false)}
              className="text-xs"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL: VIEW / PRINT DELIVERY NOTE (EXACT DC 809 LAYOUT & STYLES) */}
      {/* ========================================================================= */}
      <Dialog open={!!viewingDC} onOpenChange={(open) => !open && setViewingDC(null)}>
        <DialogContent className="max-w-5xl max-h-[96vh] overflow-y-auto p-0 bg-slate-100 dark:bg-slate-950">
          <DialogHeader className="p-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 z-20 print:hidden flex flex-row items-center justify-between">
            <div>
              <DialogTitle className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Printer className="h-4 w-4 text-sky-600" />
                Delivery Note - DC {viewingDC?.dc_number}
              </DialogTitle>
              <p className="text-xs text-slate-500">Official VME Precast print layout matching standard DC 809.</p>
            </div>

            <div className="flex items-center gap-2">
              <Button
                size="sm"
                onClick={() => window.print()}
                className="bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold gap-1.5"
              >
                <Printer className="h-3.5 w-3.5" /> Print Delivery Note
              </Button>
            </div>
          </DialogHeader>

          {/* EXACT DC 809 PRINT CONTAINER */}
          {viewingDC && (
            <div className="p-4 md:p-8 flex justify-center">
              <div 
                id="printable-delivery-note"
                className="bg-white text-black font-sans w-full max-w-[840px] p-6 shadow-md border border-slate-300 print:border-0 print:shadow-none print:p-0 print:m-0 text-[11px] leading-tight select-text"
                style={{ fontFamily: "Arial, Helvetica, sans-serif" }}
              >
                {/* 1. Header with Logo, Supplier, and Dispatch From */}
                <div className="flex items-start justify-between pb-3">
                  {/* Left: VME Logo */}
                  <div className="w-1/4">
                    <img 
                      src="/vme-logo.png" 
                      alt="VME Precast" 
                      className="h-16 w-auto object-contain"
                    />
                  </div>

                  {/* Middle: Supplier */}
                  <div className="w-[38%] text-[11px] space-y-0.5">
                    <p className="font-semibold text-slate-700">Supplier</p>
                    <p className="font-bold text-black">{VME_COMPANY_DETAILS.supplier.name}</p>
                    <p>{VME_COMPANY_DETAILS.supplier.line1}</p>
                    <p>{VME_COMPANY_DETAILS.supplier.line2}</p>
                    <p>{VME_COMPANY_DETAILS.supplier.line3}</p>
                    <p className="font-semibold mt-1">{VME_COMPANY_DETAILS.supplier.gstin}</p>
                  </div>

                  {/* Right: Dispatch From */}
                  <div className="w-[37%] text-[11px] space-y-0.5">
                    <p className="font-semibold text-slate-700">Dispatch From</p>
                    <p className="font-bold text-black">{VME_COMPANY_DETAILS.dispatchFrom.name}</p>
                    <p>{VME_COMPANY_DETAILS.dispatchFrom.line1}</p>
                    <p>{VME_COMPANY_DETAILS.dispatchFrom.line2}</p>
                    <p>{VME_COMPANY_DETAILS.dispatchFrom.line3}</p>
                    <p className="font-semibold mt-1">{VME_COMPANY_DETAILS.dispatchFrom.gstin}</p>
                  </div>
                </div>

                {/* 2. DELIVERY NOTE Header Title */}
                <div className="border border-black text-center font-bold text-[14px] py-1 uppercase tracking-wider bg-white">
                  DELIVERY NOTE
                </div>

                {/* 3. Order & Transport Header Grid (3 rows) */}
                <table className="w-full border-collapse border-l border-r border-b border-black text-[11px]">
                  <tbody>
                    {/* Row 1 */}
                    <tr className="border-b border-black">
                      <td className="border-r border-black p-1.5 font-bold w-[12%]">Order No</td>
                      <td className="border-r border-black p-1.5 w-[38%] font-medium">{viewingDC.order_no || "—"}</td>
                      <td className="border-r border-black p-1.5 font-bold w-[12%]">Order Date</td>
                      <td className="border-r border-black p-1.5 w-[18%]">{formatDateDMY(viewingDC.order_date || viewingDC.dc_date)}</td>
                      <td className="border-r border-black p-1.5 font-bold w-[10%]">DC Date</td>
                      <td className="p-1.5 w-[10%] font-medium">{formatDateDMY(viewingDC.dc_date)}</td>
                    </tr>
                    {/* Row 2 */}
                    <tr className="border-b border-black">
                      <td className="border-r border-black p-1.5 font-bold">E-way Bill No</td>
                      <td className="border-r border-black p-1.5 font-mono">{viewingDC.eway_bill_no || "—"}</td>
                      <td className="border-r border-black p-1.5 font-bold">DC No</td>
                      <td className="border-r border-black p-1.5 font-bold text-black">{viewingDC.dc_number}</td>
                      <td className="p-1.5 font-bold" colSpan={2}></td>
                    </tr>
                    {/* Row 3 */}
                    <tr>
                      <td className="border-r border-black p-1.5 font-bold">Transporter</td>
                      <td className="border-r border-black p-1.5 font-medium">{viewingDC.transporter_name || "—"}</td>
                      <td className="border-r border-black p-1.5 font-bold">Vehicle No</td>
                      <td className="border-r border-black p-1.5 font-bold">{viewingDC.vehicle_number}</td>
                      <td className="p-1.5 font-bold" colSpan={2}></td>
                    </tr>
                  </tbody>
                </table>

                {/* 4. Bill To vs Place of Supply/Work (Side by Side) */}
                <table className="w-full border-collapse border-l border-r border-b border-black text-[11px]">
                  <thead>
                    <tr className="border-b border-black text-center font-bold">
                      <th className="border-r border-black p-1 w-1/2">Bill To</th>
                      <th className="p-1 w-1/2">Place of Supply/Work</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="align-top">
                      {/* Left: Bill To */}
                      <td className="border-r border-black p-2 space-y-1">
                        <p className="font-bold">{viewingDC.bill_to_name}</p>
                        <p className="whitespace-pre-line text-slate-800">{viewingDC.bill_to_address}</p>
                        <div className="pt-2 space-y-0.5">
                          <p><span className="text-slate-600">Contact Person</span> : {viewingDC.bill_to_contact_person || ""}</p>
                          <p><span className="text-slate-600">Contact No</span> : {viewingDC.bill_to_contact_no || ""}</p>
                          <p><span className="text-slate-600">Email ID</span> : {viewingDC.bill_to_email || ""}</p>
                          <p><span className="font-bold">GSTIN</span> : <span className="font-bold font-mono">{viewingDC.bill_to_gstin || ""}</span></p>
                          <p><span className="font-bold">Pan Number</span> : <span className="font-bold font-mono">{viewingDC.bill_to_pan || (viewingDC.bill_to_gstin ? viewingDC.bill_to_gstin.substring(2, 12) : "")}</span></p>
                        </div>
                      </td>

                      {/* Right: Place of Supply / Work */}
                      <td className="p-2 space-y-1">
                        <p className="font-bold">{viewingDC.place_of_supply_name}</p>
                        <p className="whitespace-pre-line text-slate-800">{viewingDC.place_of_supply_address}</p>
                        <div className="pt-2 space-y-0.5">
                          <p><span className="text-slate-600">Contact Person</span> : {viewingDC.place_of_supply_contact_person || ""}</p>
                          <p><span className="text-slate-600">Contact No</span> : {viewingDC.place_of_supply_contact_no || ""}</p>
                          <p><span className="text-slate-600">Email ID</span> : {viewingDC.place_of_supply_email || ""}</p>
                          <p><span className="font-bold">GSTIN</span> : <span className="font-bold font-mono">{viewingDC.place_of_supply_gstin || viewingDC.bill_to_gstin || ""}</span></p>
                          <p><span className="font-bold">Pan Number</span> : <span className="font-bold font-mono">{viewingDC.place_of_supply_pan || (viewingDC.place_of_supply_gstin ? viewingDC.place_of_supply_gstin.substring(2, 12) : viewingDC.bill_to_pan || "")}</span></p>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* 5. Line Items Table (Exact Cyan / Blue Header #b8daff) */}
                <table className="w-full border-collapse border-l border-r border-b border-black text-[11px]">
                  <thead>
                    <tr className="bg-[#b8daff] text-black font-bold border-b border-black">
                      <th className="border-r border-black p-1.5 text-center w-[6%]">SNo</th>
                      <th className="border-r border-black p-1.5 text-center w-[44%]">Description</th>
                      <th className="border-r border-black p-1.5 text-center w-[12%]">HSN Code</th>
                      <th className="border-r border-black p-1.5 text-center w-[8%]">UOM</th>
                      <th className="border-r border-black p-1.5 text-center w-[8%]">Qty</th>
                      <th className="border-r border-black p-1.5 text-center w-[11%]">Rate</th>
                      <th className="p-1.5 text-center w-[11%]">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(viewingDC.items || []).map((it, idx) => (
                      <tr key={it.id || idx} className="border-b border-black">
                        <td className="border-r border-black p-1.5 text-center">{idx + 1}</td>
                        <td className="border-r border-black p-1.5 font-medium">{it.description}</td>
                        <td className="border-r border-black p-1.5 text-center font-mono">{it.hsn_code || "68109100"}</td>
                        <td className="border-r border-black p-1.5 text-center">{it.uom || "m"}</td>
                        <td className="border-r border-black p-1.5 text-right font-medium">{Number(it.quantity)}</td>
                        <td className="border-r border-black p-1.5 text-right">{formatCurrency(it.rate || it.unit_rate)}</td>
                        <td className="p-1.5 text-right font-medium">{formatCurrency(it.amount || it.total_value)}</td>
                      </tr>
                    ))}

                    {/* Sub Total */}
                    <tr className="border-b border-black">
                      <td colSpan={5} className="border-r border-black p-1.5"></td>
                      <td className="border-r border-black p-1.5 text-right font-bold">Sub Total</td>
                      <td className="p-1.5 text-right font-bold">{formatCurrency(viewingDC.sub_total || viewingDC.total_declared_value)}</td>
                    </tr>

                    {/* SGST 9% */}
                    <tr className="border-b border-black">
                      <td colSpan={5} className="border-r border-black p-1.5"></td>
                      <td className="border-r border-black p-1.5 text-right font-bold">SGST 9%</td>
                      <td className="p-1.5 text-right font-bold">{formatCurrency(viewingDC.sgst_amount || 0)}</td>
                    </tr>

                    {/* CGST 9% */}
                    <tr className="border-b border-black">
                      <td colSpan={5} className="border-r border-black p-1.5"></td>
                      <td className="border-r border-black p-1.5 text-right font-bold">CGST 9%</td>
                      <td className="p-1.5 text-right font-bold">{formatCurrency(viewingDC.cgst_amount || 0)}</td>
                    </tr>

                    {/* IGST 0% */}
                    <tr className="border-b border-black">
                      <td colSpan={5} className="border-r border-black p-1.5"></td>
                      <td className="border-r border-black p-1.5 text-right font-bold">IGST 0%</td>
                      <td className="p-1.5 text-right font-bold">{formatCurrency(viewingDC.igst_amount || 0)}</td>
                    </tr>

                    {/* Total (₹) */}
                    <tr className="border-b border-black font-bold">
                      <td colSpan={5} className="border-r border-black p-1.5"></td>
                      <td className="border-r border-black p-1.5 text-right font-bold">Total</td>
                      <td className="p-1.5 text-right font-bold text-black">
                        ₹ {formatCurrency(viewingDC.total_amount || viewingDC.total_declared_value)}
                      </td>
                    </tr>

                    {/* Total (in words) */}
                    <tr>
                      <td className="border-r border-black p-1.5 font-bold text-center" style={{ width: "15%" }}>
                        Total (in words)
                      </td>
                      <td colSpan={6} className="p-1.5 font-bold">
                        {viewingDC.total_amount_in_words || numberToWordsIndian(viewingDC.total_amount || viewingDC.total_declared_value || 0)}
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* 6. Acknowledgement & Signature Grid */}
                <div className="mt-8 border border-black grid grid-cols-12 text-[11px]">
                  {/* Left: Acknowledgement & Receiver */}
                  <div className="col-span-8 border-r border-black flex flex-col justify-between p-2 min-h-[110px]">
                    <p className="font-bold text-[11px]">
                      Acknowledgement : We have received all the goods mentioned in the Delivery Note.
                    </p>

                    <div className="grid grid-cols-2 border-t border-black -mx-2 -mb-2 text-center text-[10px] font-bold">
                      <div className="border-r border-black p-2">
                        Received Date/Time
                      </div>
                      <div className="p-2">
                        Receiver Signature
                      </div>
                    </div>
                  </div>

                  {/* Right: For VME Precast Products */}
                  <div className="col-span-4 flex flex-col justify-between p-2 text-center min-h-[110px]">
                    <p className="font-bold text-[11px]">
                      For VME Precast Products
                    </p>

                    <div className="pt-10 font-bold text-[11px]">
                      Authorized Signatory
                    </div>
                  </div>
                </div>

                {/* 7. Footer Page & Print Date */}
                <div className="flex justify-between items-center text-[10px] text-slate-800 pt-2">
                  <div>Page : 1 / 1</div>
                  <div>Printed on: {formatPrintTimestamp()}</div>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
