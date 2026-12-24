import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useEffect, useMemo, Fragment } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { exportRowsToExcel } from "@/lib/excel";
import { toast } from "sonner";
import { 
  Plus, Trash2, Pencil, FileSpreadsheet, Printer, 
  HardHat, ClipboardList, Settings, Landmark, 
  Activity, ArrowRightLeft, Landmark as CashIcon,
  ShieldCheck, AlertTriangle, Shield, TrendingUp, DollarSign
} from "lucide-react";
import { 
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, 
  Legend, ResponsiveContainer, BarChart, Bar, Cell, PieChart, Pie 
} from "recharts";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/commercial/labour-rate")({
  head: () => ({ meta: [{ title: "Labour Rate & Site Daily Reports · Precast ERP" }] }),
  component: LabourRateSiteReportsPage,
});

// TYPES
interface Site {
  id: string;
  name: string;
  location: string;
  status: "Active" | "Completed" | "Suspended";
}

interface LabourLog {
  id: string;
  site_id: string;
  date: string;
  contractor_or_supplier: string;
  worker_name: string;
  designation: string;
  category: string;
  start_time: string;
  close_time: string;
  unit: "Hrs" | "Days";
  qty: number;
  rate: number;
  amount: number;
}

interface MachineryLog {
  id: string;
  site_id: string;
  date: string;
  machinery_supplier: string;
  machinery_type: string;
  unit: string;
  start_time: string;
  close_time: string;
  qty: number;
  rate_per_unit: number;
  amount: number;
}

interface PurchaseEntry {
  id: string;
  site_id: string;
  date: string;
  supplier: string;
  item: string;
  unit: string;
  qty: number;
  rate: number;
  amount: number;
  payment_type: "Cash" | "Credit";
  amount_paid: number;
  balance_to_pay: number;
  dc_details: string;
  remarks: string;
}

interface CashBookEntry {
  id: string;
  site_id: string;
  date: string;
  supplier_or_subcontractor: string;
  accounting_head: string;
  amount_dt: number; // Debit (Outflow/Payment)
  amount_cr: number; // Credit (Inflow/Received)
  voucher_no: string;
  remarks: string;
}

interface DailyReport {
  id: string;
  site_id: string;
  date: string;
  elements_erected: number;
}

// INITIAL MOCK DATA
const INITIAL_SITES: Site[] = [
  { id: "S-1", name: "Apollo Hostel Site", location: "Chittoor", status: "Active" },
  { id: "S-2", name: "Chittoor Bypass Flyover", location: "Chittoor", status: "Active" },
  { id: "S-3", name: "Chennai Factory Extension", location: "Chennai", status: "Completed" },
  { id: "S-4", name: "Nellore Metro Depot", location: "Nellore", status: "Suspended" },
];

const INITIAL_LABOUR_CATEGORIES = ["Erection", "Barbending", "Shuttering", "Concrete Casting", "Welding", "Rigging", "Helper", "Supervision"];
const INITIAL_ACCOUNTING_HEADS = ["Material Purchase", "Contractor Payment", "Fuel Expenses", "Site Advance", "Office Expense", "Machinery Rental", "Client Inflow"];

// Generating 7 days of rich mockup engineering data
const generateMockData = () => {
  const labourLogs: LabourLog[] = [];
  const machineryLogs: MachineryLog[] = [];
  const purchaseEntries: PurchaseEntry[] = [];
  const cashBookEntries: CashBookEntry[] = [];
  const dailyReports: DailyReport[] = [];

  const today = new Date();
  const contractors = ["Ravi Kumar Erection", "das & co", "VME Contractors", "Apex Barbenders"];
  const suppliers = ["Ultratech Cement", "Vizag Steel", "Sai Ram Fuels", "Local Hardware Co"];
  const designations = ["Fitter", "Helper", "Welder", "Rigger", "Supervisor", "Mason"];

  for (let i = 6; i >= 0; i--) {
    const date = new Date(today);
    date.setDate(today.getDate() - i);
    const dateStr = date.toISOString().split("T")[0];

    // Prepopulate for Apollo Site (S-1) & Chittoor Site (S-2)
    ["S-1", "S-2"].forEach((siteId) => {
      // 1. Labour logs (2-4 entries per site per date)
      const labCount = siteId === "S-1" ? 3 : 2;
      for (let j = 0; j < labCount; j++) {
        const qty = 8 + j * 2;
        const rate = siteId === "S-1" ? 180 : 150;
        labourLogs.push({
          id: `L-${siteId}-${dateStr}-${j}`,
          site_id: siteId,
          date: dateStr,
          contractor_or_supplier: contractors[j % contractors.length],
          worker_name: `Worker ${j + 1} (${siteId === "S-1" ? "Apollo" : "Chittoor"})`,
          designation: designations[j % designations.length],
          category: INITIAL_LABOUR_CATEGORIES[j % INITIAL_LABOUR_CATEGORIES.length],
          start_time: "08:00",
          close_time: "18:00",
          unit: "Hrs",
          qty,
          rate,
          amount: qty * rate,
        });
      }

      // 2. Machinery logs (1-2 entries per site per date)
      machineryLogs.push({
        id: `M-${siteId}-${dateStr}-1`,
        site_id: siteId,
        date: dateStr,
        machinery_supplier: "Crane Rentals Ltd",
        machinery_type: jCBLoaderType(siteId),
        unit: "Hrs",
        start_time: "09:00",
        close_time: "17:00",
        qty: 8,
        rate_per_unit: siteId === "S-1" ? 1200 : 1000,
        amount: 8 * (siteId === "S-1" ? 1200 : 1000),
      });

      // 3. Purchases (1 entry per site per date)
      const pQty = siteId === "S-1" ? 10 + i * 2 : 5 + i * 3;
      const pRate = siteId === "S-1" ? 450 : 380;
      const isCredit = i % 2 === 0;
      const pAmount = pQty * pRate;
      const pPaid = isCredit ? pAmount / 2 : pAmount;
      purchaseEntries.push({
        id: `P-${siteId}-${dateStr}-1`,
        site_id: siteId,
        date: dateStr,
        supplier: suppliers[i % suppliers.length],
        item: i % 2 === 0 ? "Consumable Cement Bags" : "High Strength Steel Bolts",
        unit: "Bags",
        qty: pQty,
        rate: pRate,
        amount: pAmount,
        payment_type: isCredit ? "Credit" : "Cash",
        amount_paid: pPaid,
        balance_to_pay: pAmount - pPaid,
        dc_details: `DC-40192-${i}`,
        remarks: "Urgent site delivery",
      });

      // 4. Cash Book Entries (1 payment and 1 occasional receipt)
      cashBookEntries.push({
        id: `CB-${siteId}-${dateStr}-1`,
        site_id: siteId,
        date: dateStr,
        supplier_or_subcontractor: contractors[i % contractors.length],
        accounting_head: "Contractor Payment",
        amount_dt: siteId === "S-1" ? 3000 + i * 200 : 2500 + i * 150,
        amount_cr: 0,
        voucher_no: `V-${siteId}-${100 + i}`,
        remarks: "Daily labour advance payment",
      });

      if (i === 6) {
        // Initial capital receipt
        cashBookEntries.unshift({
          id: `CB-${siteId}-${dateStr}-0`,
          site_id: siteId,
          date: dateStr,
          supplier_or_subcontractor: "Main HQ Accounts",
          accounting_head: "Client Inflow",
          amount_dt: 0,
          amount_cr: siteId === "S-1" ? 85000 : 60000,
          voucher_no: `HQ-REC-${siteId}`,
          remarks: "Project mobilization fund",
        });
      }

      // 5. Daily report elements count
      dailyReports.push({
        id: `DR-${siteId}-${dateStr}`,
        site_id: siteId,
        date: dateStr,
        elements_erected: siteId === "S-1" ? 4 + (i % 3) : 2 + (i % 2),
      });
    });
  }

  return { labourLogs, machineryLogs, purchaseEntries, cashBookEntries, dailyReports };
};

function jCBLoaderType(siteId: string) {
  return siteId === "S-1" ? "100 Tonne Crawler Crane" : "Hydraulic Jack Loader";
}

interface StatCardProps {
  label: string;
  value: React.ReactNode;
  hint: string;
  accent?: "primary" | "accent" | "green" | "destructive";
}

function StatCard({ label, value, hint, accent = "primary" }: StatCardProps) {
  const accentClasses = {
    primary: "border-l-4 border-l-primary",
    accent: "border-l-4 border-l-cyan-500",
    green: "border-l-4 border-l-green-500",
    destructive: "border-l-4 border-l-red-500",
  };

  return (
    <div className={cn("p-4 rounded border border-border bg-card shadow-xs", accentClasses[accent])}>
      <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">{label}</span>
      <div className="text-xl font-bold mt-1 text-foreground">{value}</div>
      <span className="text-[10px] text-muted-foreground mt-0.5 block">{hint}</span>
    </div>
  );
}

function LabourRateSiteReportsPage() {
  const todayStr = new Date().toISOString().split("T")[0];

  // STATE MANAGEMENT
  const [sites, setSites] = useState<Site[]>(INITIAL_SITES);

  const [labourCategories, setLabourCategories] = useState<string[]>(INITIAL_LABOUR_CATEGORIES);

  const [roleMode, setRoleMode] = useState<"Admin/Accounts" | "Site Engineer">("Admin/Accounts");
  const [selectedSiteId, setSelectedSiteId] = useState<string>("S-1");
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);

  const [activeTab, setActiveTab] = useState<string>("dashboard");

  // Filter States
  const [filterStartDate, setFilterStartDate] = useState<string>("");
  const [filterEndDate, setFilterEndDate] = useState<string>("");
  const [filterSupplier, setFilterSupplier] = useState<string>("All");

  // Dynamic Data Lists
  const [labourLogs, setLabourLogs] = useState<LabourLog[]>([]);
  const [machineryLogs, setMachineryLogs] = useState<MachineryLog[]>([]);
  const [purchaseEntries, setPurchaseEntries] = useState<PurchaseEntry[]>([]);
  const [cashBookEntries, setCashBookEntries] = useState<CashBookEntry[]>([]);
  const [dailyReports, setDailyReports] = useState<DailyReport[]>([]);

  // Initialize in-memory data
  useEffect(() => {
    const mock = generateMockData();
    setLabourLogs(mock.labourLogs);
    setMachineryLogs(mock.machineryLogs);
    setPurchaseEntries(mock.purchaseEntries);
    setCashBookEntries(mock.cashBookEntries);
    setDailyReports(mock.dailyReports);
  }, []);

  // In-memory state only (no localStorage pollution)
  const saveToStorage = (_key: string, _data: any) => {};

  // Restrict Site Selection if "Site Engineer" is toggled
  useEffect(() => {
    if (roleMode === "Site Engineer") {
      setSelectedSiteId("S-1"); // Restrict to Apollo Site (Default site)
      if (activeTab === "cashbook") {
        setActiveTab("dashboard");
      }
    }
  }, [roleMode, activeTab]);

  // Configurations Modal / Dialog state
  const [isSiteDialogOpen, setIsSiteDialogOpen] = useState(false);
  const [editingSiteId, setEditingSiteId] = useState<string | null>(null);
  const [siteName, setSiteName] = useState("");
  const [siteLocation, setSiteLocation] = useState("");
  const [siteStatus, setSiteStatus] = useState<"Active" | "Completed" | "Suspended">("Active");

  // Logging Dialogs
  const [isLabourDialogOpen, setIsLabourDialogOpen] = useState(false);
  const [isMachineryDialogOpen, setIsMachineryDialogOpen] = useState(false);
  const [isPurchaseDialogOpen, setIsPurchaseDialogOpen] = useState(false);
  const [isCashDialogOpen, setIsCashDialogOpen] = useState(false);

  // Form State: Labour
  const [labContractor, setLabContractor] = useState("");
  const [labWorker, setLabWorker] = useState("");
  const [labDesignation, setLabDesignation] = useState("");
  const [labCategory, setLabCategory] = useState("");
  const [labStart, setLabStart] = useState("08:00");
  const [labClose, setLabClose] = useState("18:00");
  const [labUnit, setLabUnit] = useState<"Hrs" | "Days">("Hrs");
  const [labQty, setLabQty] = useState<number | "">("");
  const [labRate, setLabRate] = useState<number | "">("");

  // Form State: Machinery
  const [macSupplier, setMacSupplier] = useState("");
  const [macType, setMacType] = useState("");
  const [macUnit, setMacUnit] = useState("Hrs");
  const [macStart, setMacStart] = useState("08:00");
  const [macClose, setMacClose] = useState("17:00");
  const [macQty, setMacQty] = useState<number | "">("");
  const [macRate, setMacRate] = useState<number | "">("");

  // Form State: Purchase
  const [purSupplier, setPurSupplier] = useState("");
  const [purItem, setPurItem] = useState("");
  const [purUnit, setPurUnit] = useState("Nos");
  const [purQty, setPurQty] = useState<number | "">("");
  const [purRate, setPurRate] = useState<number | "">("");
  const [purPayment, setPurPayment] = useState<"Cash" | "Credit">("Cash");
  const [purPaid, setPurPaid] = useState<number | "">("");
  const [purDc, setPurDc] = useState("");
  const [purRemarks, setPurRemarks] = useState("");

  // Form State: CashBook
  const [cashSubcon, setCashSubcon] = useState("");
  const [cashHead, setCashHead] = useState("");
  const [cashType, setCashType] = useState<"DT" | "CR">("DT");
  const [cashAmount, setCashAmount] = useState<number | "">("");
  const [cashVoucher, setCashVoucher] = useState("");
  const [cashRemarks, setCashRemarks] = useState("");

  // Daily Site Report input
  const [elementsErectedInput, setElementsErectedInput] = useState<number | "">("");

  // Filter calculations: Selected Site & Selected Date
  const currentDailyLabourLogs = useMemo(() => {
    return labourLogs.filter(l => l.site_id === selectedSiteId && l.date === selectedDate);
  }, [labourLogs, selectedSiteId, selectedDate]);

  const currentDailyMachineryLogs = useMemo(() => {
    return machineryLogs.filter(m => m.site_id === selectedSiteId && m.date === selectedDate);
  }, [machineryLogs, selectedSiteId, selectedDate]);

  const currentDailyPurchases = useMemo(() => {
    return purchaseEntries.filter(p => p.site_id === selectedSiteId && p.date === selectedDate);
  }, [purchaseEntries, selectedSiteId, selectedDate]);

  // Aggregate daily totals
  const dailyLabourCost = useMemo(() => {
    return currentDailyLabourLogs.reduce((sum, l) => sum + l.amount, 0);
  }, [currentDailyLabourLogs]);

  const dailyMachineryCost = useMemo(() => {
    return currentDailyMachineryLogs.reduce((sum, m) => sum + m.amount, 0);
  }, [currentDailyMachineryLogs]);

  const dailyConsumableCost = useMemo(() => {
    return currentDailyPurchases.reduce((sum, p) => sum + p.amount, 0);
  }, [currentDailyPurchases]);

  const dailyTotalCost = dailyLabourCost + dailyMachineryCost + dailyConsumableCost;

  // Active element count for current report
  const currentElementsErected = useMemo(() => {
    const report = dailyReports.find(r => r.site_id === selectedSiteId && r.date === selectedDate);
    return report ? report.elements_erected : 0;
  }, [dailyReports, selectedSiteId, selectedDate]);

  useEffect(() => {
    setElementsErectedInput(currentElementsErected || "");
  }, [currentElementsErected]);

  const costPerElement = useMemo(() => {
    const count = Number(elementsErectedInput);
    if (!count || isNaN(count) || count <= 0) return 0;
    return dailyTotalCost / count;
  }, [dailyTotalCost, elementsErectedInput]);

  // Outstanding Balances calculations
  const outstandingPurchaseBalance = useMemo(() => {
    return purchaseEntries
      .filter(p => p.site_id === selectedSiteId)
      .reduce((sum, p) => sum + p.balance_to_pay, 0);
  }, [purchaseEntries, selectedSiteId]);

  // Cash Book running calculations
  const siteCashBookEntries = useMemo(() => {
    const list = cashBookEntries.filter(c => c.site_id === selectedSiteId);
    // Sort chronologically to maintain a running balance
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

    let balance = 0;
    return sorted.map(entry => {
      // Debit reduces running balance (expenditure), Credit increases running balance (cash in)
      balance = balance + (entry.amount_cr || 0) - (entry.amount_dt || 0);
      return {
        ...entry,
        closing_balance: balance
      };
    });
  }, [cashBookEntries, selectedSiteId]);

  // Cash Book Filters apply
  const filteredCashBook = useMemo(() => {
    let result = [...siteCashBookEntries];

    if (filterStartDate) {
      result = result.filter(c => c.date >= filterStartDate);
    }
    if (filterEndDate) {
      result = result.filter(c => c.date <= filterEndDate);
    }
    if (filterSupplier !== "All") {
      result = result.filter(c => c.accounting_head === filterSupplier);
    }

    return result;
  }, [siteCashBookEntries, filterStartDate, filterEndDate, filterSupplier]);

  const siteClosingBalance = useMemo(() => {
    if (siteCashBookEntries.length === 0) return 0;
    return siteCashBookEntries[siteCashBookEntries.length - 1].closing_balance;
  }, [siteCashBookEntries]);

  // Dashboard trend chart calculation (cost-per-element over last 7 days)
  const dashboardTrendData = useMemo(() => {
    const dataPoints: { date: string; costPerElement: number; totalCost: number; elements: number }[] = [];
    const today = new Date();
    
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const dStr = d.toISOString().split("T")[0];

      // Sum values for S-1/S-2 depending on selection
      const lSum = labourLogs.filter(l => l.site_id === selectedSiteId && l.date === dStr).reduce((sum, l) => sum + l.amount, 0);
      const mSum = machineryLogs.filter(m => m.site_id === selectedSiteId && m.date === dStr).reduce((sum, m) => sum + m.amount, 0);
      const pSum = purchaseEntries.filter(p => p.site_id === selectedSiteId && p.date === dStr).reduce((sum, p) => sum + p.amount, 0);
      const total = lSum + mSum + pSum;

      const report = dailyReports.find(r => r.site_id === selectedSiteId && r.date === dStr);
      const count = report ? report.elements_erected : 0;
      const cpe = count > 0 ? total / count : 0;

      dataPoints.push({
        date: d.toLocaleDateString("en-IN", { month: "short", day: "numeric" }),
        costPerElement: Math.round(cpe),
        totalCost: total,
        elements: count
      });
    }
    return dataPoints;
  }, [labourLogs, machineryLogs, purchaseEntries, dailyReports, selectedSiteId]);

  // Dashboard cost breakdown values
  const dashboardCostBreakdown = useMemo(() => {
    // Breakdown for selected site across all 7 days
    const lTotal = labourLogs.filter(l => l.site_id === selectedSiteId).reduce((sum, l) => sum + l.amount, 0);
    const mTotal = machineryLogs.filter(m => m.site_id === selectedSiteId).reduce((sum, m) => sum + m.amount, 0);
    const pTotal = purchaseEntries.filter(p => p.site_id === selectedSiteId).reduce((sum, p) => sum + p.amount, 0);

    return [
      { name: "Labour Cost", value: lTotal, color: "#4f46e5" },
      { name: "Machinery Rent", value: mTotal, color: "#06b6d4" },
      { name: "Material Purchases", value: pTotal, color: "#10b981" }
    ];
  }, [labourLogs, machineryLogs, purchaseEntries, selectedSiteId]);

  // Dynamic category configuration addition
  const [newCategoryName, setNewCategoryName] = useState("");
  const handleAddCategory = () => {
    if (!newCategoryName.trim()) return;
    if (labourCategories.includes(newCategoryName.trim())) {
      toast.error("Category already exists");
      return;
    }
    const updated = [...labourCategories, newCategoryName.trim()];
    setLabourCategories(updated);
    saveToStorage("site_reports_categories", updated);
    setNewCategoryName("");
    toast.success("Designation Category added");
  };

  // CRUD SITES
  const handleSaveSite = () => {
    if (!siteName.trim() || !siteLocation.trim()) {
      toast.error("Site name and location are required");
      return;
    }

    if (editingSiteId) {
      const updated = sites.map(s => s.id === editingSiteId ? { ...s, name: siteName, location: siteLocation, status: siteStatus } : s);
      setSites(updated);
      saveToStorage("site_reports_sites", updated);
      toast.success("Site updated successfully");
    } else {
      const newSite: Site = {
        id: `S-${Date.now()}`,
        name: siteName,
        location: siteLocation,
        status: siteStatus
      };
      const updated = [...sites, newSite];
      setSites(updated);
      saveToStorage("site_reports_sites", updated);
      toast.success("New site registered successfully");
    }

    setIsSiteDialogOpen(false);
    setEditingSiteId(null);
    setSiteName("");
    setSiteLocation("");
  };

  const handleEditSiteClick = (site: Site) => {
    setEditingSiteId(site.id);
    setSiteName(site.name);
    setSiteLocation(site.location);
    setSiteStatus(site.status);
    setIsSiteDialogOpen(true);
  };

  // CRUD LABOUR LOG
  const handleSaveLabour = () => {
    if (!labContractor.trim() || !labWorker.trim() || !labDesignation.trim() || !labCategory || !labQty || !labRate) {
      toast.error("Please fill all required worker fields");
      return;
    }

    const newLog: LabourLog = {
      id: `L-${Date.now()}`,
      site_id: selectedSiteId,
      date: selectedDate,
      contractor_or_supplier: labContractor,
      worker_name: labWorker,
      designation: labDesignation,
      category: labCategory,
      start_time: labStart,
      close_time: labClose,
      unit: labUnit,
      qty: Number(labQty),
      rate: Number(labRate),
      amount: Number(labQty) * Number(labRate)
    };

    const updated = [newLog, ...labourLogs];
    setLabourLogs(updated);
    saveToStorage("site_reports_labour", updated);
    toast.success("Labour log entry saved");

    // Reset Form
    setLabWorker("");
    setLabQty("");
    setIsLabourDialogOpen(false);
  };

  const handleDeleteLabour = (id: string) => {
    const updated = labourLogs.filter(l => l.id !== id);
    setLabourLogs(updated);
    saveToStorage("site_reports_labour", updated);
    toast.info("Labour log entry removed");
  };

  // CRUD MACHINERY LOG
  const handleSaveMachinery = () => {
    if (!macSupplier.trim() || !macType.trim() || !macQty || !macRate) {
      toast.error("Please fill all machinery log fields");
      return;
    }

    const newLog: MachineryLog = {
      id: `M-${Date.now()}`,
      site_id: selectedSiteId,
      date: selectedDate,
      machinery_supplier: macSupplier,
      machinery_type: macType,
      unit: macUnit,
      start_time: macStart,
      close_time: macClose,
      qty: Number(macQty),
      rate_per_unit: Number(macRate),
      amount: Number(macQty) * Number(macRate)
    };

    const updated = [newLog, ...machineryLogs];
    setMachineryLogs(updated);
    saveToStorage("site_reports_machinery", updated);
    toast.success("Machinery log entry saved");

    // Reset Form
    setMacQty("");
    setIsMachineryDialogOpen(false);
  };

  const handleDeleteMachinery = (id: string) => {
    const updated = machineryLogs.filter(m => m.id !== id);
    setMachineryLogs(updated);
    saveToStorage("site_reports_machinery", updated);
    toast.info("Machinery log entry removed");
  };

  // CRUD PURCHASE REGISTER
  const handleSavePurchase = () => {
    if (!purSupplier.trim() || !purItem.trim() || !purQty || !purRate) {
      toast.error("Please fill all purchase details fields");
      return;
    }

    const amount = Number(purQty) * Number(purRate);
    const paid = purPayment === "Cash" ? amount : Number(purPaid || 0);

    const newLog: PurchaseEntry = {
      id: `P-${Date.now()}`,
      site_id: selectedSiteId,
      date: selectedDate,
      supplier: purSupplier,
      item: purItem,
      unit: purUnit,
      qty: Number(purQty),
      rate: Number(purRate),
      amount,
      payment_type: purPayment,
      amount_paid: paid,
      balance_to_pay: amount - paid,
      dc_details: purDc,
      remarks: purRemarks
    };

    const updated = [newLog, ...purchaseEntries];
    setPurchaseEntries(updated);
    saveToStorage("site_reports_purchases", updated);
    toast.success("Purchase entry registered");

    // Reset Form
    setPurItem("");
    setPurQty("");
    setPurRate("");
    setPurPaid("");
    setPurDc("");
    setPurRemarks("");
    setIsPurchaseDialogOpen(false);
  };

  const handleDeletePurchase = (id: string) => {
    const updated = purchaseEntries.filter(p => p.id !== id);
    setPurchaseEntries(updated);
    saveToStorage("site_reports_purchases", updated);
    toast.info("Purchase entry removed");
  };

  // CRUD CASH BOOK
  const handleSaveCash = () => {
    if (!cashHead || !cashAmount) {
      toast.error("Please fill cash transaction head and amount");
      return;
    }

    const isDt = cashType === "DT";
    const debit = isDt ? Number(cashAmount) : 0;
    const credit = !isDt ? Number(cashAmount) : 0;

    const newLog: CashBookEntry = {
      id: `CB-${Date.now()}`,
      site_id: selectedSiteId,
      date: selectedDate,
      supplier_or_subcontractor: cashSubcon,
      accounting_head: cashHead,
      amount_dt: debit,
      amount_cr: credit,
      voucher_no: cashVoucher,
      remarks: cashRemarks
    };

    const updated = [newLog, ...cashBookEntries];
    setCashBookEntries(updated);
    saveToStorage("site_reports_cashbook", updated);
    toast.success("Cash book voucher transaction logged");

    // Reset Form
    setCashSubcon("");
    setCashAmount("");
    setCashVoucher("");
    setCashRemarks("");
    setIsCashDialogOpen(false);
  };

  const handleDeleteCash = (id: string) => {
    const updated = cashBookEntries.filter(c => c.id !== id);
    setCashBookEntries(updated);
    saveToStorage("site_reports_cashbook", updated);
    toast.info("Cash book transaction deleted");
  };

  // SAVE DAILY REPORT
  const handleSaveDailyReport = () => {
    const count = Number(elementsErectedInput);
    if (isNaN(count) || count < 0) {
      toast.error("Invalid elements count");
      return;
    }

    const existingIndex = dailyReports.findIndex(r => r.site_id === selectedSiteId && r.date === selectedDate);
    let updated = [...dailyReports];
    if (existingIndex >= 0) {
      updated[existingIndex].elements_erected = count;
    } else {
      updated.push({
        id: `DR-${Date.now()}`,
        site_id: selectedSiteId,
        date: selectedDate,
        elements_erected: count
      });
    }

    setDailyReports(updated);
    saveToStorage("site_reports_daily", updated);
    toast.success("Daily site erection count updated successfully");
  };

  // EXPORTS EXCEL DATA
  const exportLabourToExcel = () => {
    const columns = [
      { header: "Worker Name", key: "worker_name" },
      { header: "Contractor/Supplier", key: "contractor_or_supplier" },
      { header: "Designation", key: "designation" },
      { header: "Category", key: "category" },
      { header: "Start Time", key: "start_time" },
      { header: "Close Time", key: "close_time" },
      { header: "Unit", key: "unit" },
      { header: "Qty", key: "qty" },
      { header: "Rate (₹)", key: "rate" },
      { header: "Amount (₹)", key: "amount" },
    ];
    exportRowsToExcel(currentDailyLabourLogs as any[], columns as any[], `LabourLog_${selectedSiteId}_${selectedDate}.xlsx`);
    toast.success("Labour log exported to Excel");
  };

  const exportMachineryToExcel = () => {
    const columns = [
      { header: "Machinery Supplier", key: "machinery_supplier" },
      { header: "Machinery Type", key: "machinery_type" },
      { header: "Start Time", key: "start_time" },
      { header: "Close Time", key: "close_time" },
      { header: "Unit", key: "unit" },
      { header: "Qty", key: "qty" },
      { header: "Rate Per Unit (₹)", key: "rate_per_unit" },
      { header: "Amount (₹)", key: "amount" },
    ];
    exportRowsToExcel(currentDailyMachineryLogs as any[], columns as any[], `MachineryLog_${selectedSiteId}_${selectedDate}.xlsx`);
    toast.success("Machinery log exported to Excel");
  };

  const exportPurchasesToExcel = () => {
    const columns = [
      { header: "Supplier", key: "supplier" },
      { header: "Item Description", key: "item" },
      { header: "Unit", key: "unit" },
      { header: "Qty", key: "qty" },
      { header: "Rate (₹)", key: "rate" },
      { header: "Amount (₹)", key: "amount" },
      { header: "Payment Type", key: "payment_type" },
      { header: "Amount Paid (₹)", key: "amount_paid" },
      { header: "Balance to Pay (₹)", key: "balance_to_pay" },
      { header: "DC Details", key: "dc_details" },
      { header: "Remarks", key: "remarks" },
    ];
    exportRowsToExcel(currentDailyPurchases as any[], columns as any[], `PurchaseRegister_${selectedSiteId}_${selectedDate}.xlsx`);
    toast.success("Purchase register exported to Excel");
  };

  const exportCashBookToExcel = () => {
    const columns = [
      { header: "Date", key: "date" },
      { header: "Payee/Payer", key: "supplier_or_subcontractor" },
      { header: "Accounting Head", key: "accounting_head" },
      { header: "Debit Amount (₹)", key: "amount_dt" },
      { header: "Credit Amount (₹)", key: "amount_cr" },
      { header: "Closing Balance (₹)", key: "closing_balance" },
      { header: "Voucher No", key: "voucher_no" },
      { header: "Remarks", key: "remarks" },
    ];
    exportRowsToExcel(filteredCashBook as any[], columns as any[], `CashBook_${selectedSiteId}.xlsx`);
    toast.success("Cash Book register exported to Excel");
  };

  return (
    <div className="min-h-screen pb-12">
      <PageHeader 
        title="Labour Rate & Site Daily Reports"
        actions={
          <div className="flex items-center gap-3">
            {/* Simulated Access Role mode selection */}
            <div className="flex items-center gap-1.5 bg-muted p-1 rounded-sm border border-border mr-2">
              <Button 
                variant={roleMode === "Admin/Accounts" ? "secondary" : "ghost"}
                size="sm"
                onClick={() => setRoleMode("Admin/Accounts")}
                className="h-7 text-xs px-2.5 font-medium rounded-xs"
              >
                <Shield className="w-3.5 h-3.5 mr-1" />
                Admin
              </Button>
              <Button 
                variant={roleMode === "Site Engineer" ? "secondary" : "ghost"}
                size="sm"
                onClick={() => setRoleMode("Site Engineer")}
                className="h-7 text-xs px-2.5 font-medium rounded-xs"
              >
                <HardHat className="w-3.5 h-3.5 mr-1" />
                Site Eng
              </Button>
            </div>

            <Button 
              size="sm" 
              onClick={() => window.print()} 
              className="bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border border-border hover:bg-slate-50 dark:bg-card dark:text-foreground dark:hover:bg-muted/30"
            >
              <Printer className="w-4 h-4 mr-2" />
              Print
            </Button>
          </div>
        }
      />

      <div className="p-6 space-y-6">
        {/* TOP SCOPING FILTERS */}
        <div className="bg-card border border-border p-4 rounded-sm shadow-xs flex flex-wrap items-end gap-6">
          <div className="flex-1 min-w-[220px]">
            <label className="text-xs text-muted-foreground mb-2 block font-medium uppercase tracking-wider">Target Site</label>
            <Select 
              value={selectedSiteId} 
              onValueChange={setSelectedSiteId}
              disabled={roleMode === "Site Engineer"}
            >
              <SelectTrigger className="h-9">
                <SelectValue placeholder="Select site location" />
              </SelectTrigger>
              <SelectContent>
                {sites.map(s => (
                  <SelectItem key={s.id} value={s.id}>{s.name} ({s.location})</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {roleMode === "Site Engineer" && (
              <span className="text-[10px] text-amber-500 font-medium block mt-1">Site Locked under Site Engineer Role</span>
            )}
          </div>

          <div className="min-w-[180px]">
            <label className="text-xs text-muted-foreground mb-2 block font-medium uppercase tracking-wider">Working Date</label>
            <Input 
              type="date" 
              value={selectedDate} 
              onChange={e => setSelectedDate(e.target.value)} 
              className="h-9" 
            />
          </div>

          <div className="flex items-center gap-2 bg-slate-50 dark:bg-muted/10 px-4 py-2 rounded-sm border border-border h-9 text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">
              {sites.find(s => s.id === selectedSiteId)?.status || "Active"}
            </span>
            <span>·</span>
            <span>Location: {sites.find(s => s.id === selectedSiteId)?.location}</span>
          </div>
        </div>

        {/* TABS CONTAINER */}
        <div className="border border-border rounded-sm bg-card overflow-hidden">
          {/* TAB HEADERS */}
          <div className="flex border-b border-border bg-slate-50 dark:bg-slate-900/50 dark:bg-muted/20 overflow-x-auto">
            {[
              { id: "dashboard", label: "Dashboard", icon: Activity },
              { id: "labour", label: "Labour Log", icon: HardHat },
              { id: "machinery", label: "Machinery Log", icon: ClipboardList },
              { id: "purchase", label: "Purchase Register", icon: Landmark },
              { id: "cashbook", label: "Cash Book", icon: CashIcon, adminOnly: true },
              { id: "report", label: "Daily Site Report", icon: ShieldCheck },
              { id: "settings", label: "Settings", icon: Settings },
            ].map(tab => {
              if (tab.adminOnly && roleMode === "Site Engineer") return null;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "px-5 py-3 text-xs font-semibold uppercase tracking-wider border-r border-border flex items-center gap-2 transition-colors select-none",
                    activeTab === tab.id 
                      ? "bg-background border-b-2 border-b-primary text-primary" 
                      : "text-muted-foreground hover:bg-muted/10"
                  )}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* TAB CONTENTS */}
          <div className="p-6">
            
            {/* 1. DASHBOARD VIEW */}
            {activeTab === "dashboard" && (
              <div className="space-y-6">
                {/* Analytics summary row */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <StatCard 
                    label="Closing Cash Balance" 
                    value={
                      <span className={cn("font-bold", siteClosingBalance >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400")}>
                        ₹{siteClosingBalance.toLocaleString("en-IN")}
                      </span>
                    }
                    hint="Running Cash balance"
                    accent={siteClosingBalance >= 0 ? "green" : "destructive"}
                  />
                  <StatCard 
                    label="Consumables Outlay" 
                    value={`₹${dailyConsumableCost.toLocaleString("en-IN")}`}
                    hint="Consumables bought today"
                    accent="primary"
                  />
                  <StatCard 
                    label="Labour Outflow" 
                    value={`₹${dailyLabourCost.toLocaleString("en-IN")}`}
                    hint="Labour logged today"
                    accent="accent"
                  />
                  <StatCard 
                    label="Oustanding Supplier Balances" 
                    value={`₹${outstandingPurchaseBalance.toLocaleString("en-IN")}`}
                    hint="Credit payments pending"
                    accent="destructive"
                  />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {/* Cost-per-element trend */}
                  <div className="lg:col-span-2 border border-border rounded p-4 space-y-4 bg-muted/5">
                    <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider flex items-center gap-1.5">
                      <TrendingUp className="w-4 h-4 text-primary" />
                      Cost Per Element Erected (7-Day Trend)
                    </h3>
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={dashboardTrendData}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(226, 232, 240, 0.2)" />
                          <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} tickLine={false} />
                          <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} />
                          <RechartsTooltip formatter={(value) => [`₹${value}`, 'Cost per Element']} contentStyle={{ fontSize: '11px' }} />
                          <Line type="monotone" dataKey="costPerElement" stroke="#4f46e5" strokeWidth={3} activeDot={{ r: 6 }} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Outlay Breakdown pie */}
                  <div className="border border-border rounded p-4 space-y-4 bg-muted/5">
                    <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider flex items-center gap-1.5">
                      <DollarSign className="w-4 h-4 text-primary" />
                      Accumulated Cost Breakdown
                    </h3>
                    <div className="h-52 w-full flex items-center justify-center">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={dashboardCostBreakdown}
                            cx="50%"
                            cy="50%"
                            innerRadius={50}
                            outerRadius={80}
                            paddingAngle={2}
                            dataKey="value"
                          >
                            {dashboardCostBreakdown.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.color} />
                            ))}
                          </Pie>
                          <RechartsTooltip formatter={(value) => [`₹${value.toLocaleString('en-IN')}`, 'Cost']} contentStyle={{ fontSize: '11px' }} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="flex flex-col gap-1.5 text-xs">
                      {dashboardCostBreakdown.map((entry, index) => (
                        <div key={index} className="flex items-center justify-between text-muted-foreground">
                          <div className="flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: entry.color }} />
                            <span>{entry.name}</span>
                          </div>
                          <span className="font-semibold text-foreground">₹{entry.value.toLocaleString('en-IN')}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 2. LABOUR LOG VIEW */}
            {activeTab === "labour" && (
              <div className="space-y-6">
                <div className="flex justify-between items-center flex-wrap gap-4">
                  <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider">
                    Labour Entries logged on {selectedDate}
                  </h3>
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => {
                      setLabWorker("");
                      setLabQty("");
                      setLabRate("");
                      setIsLabourDialogOpen(true);
                    }} className="gap-1.5 h-8">
                      <Plus className="w-4 h-4" />
                      Add Worker Log
                    </Button>
                    <Button size="sm" onClick={exportLabourToExcel} variant="outline" className="gap-1.5 h-8">
                      <FileSpreadsheet className="w-4 h-4" />
                      Excel
                    </Button>
                  </div>
                </div>

                <div className="border border-border rounded overflow-hidden">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-muted/30 border-b border-border">
                      <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                        <th className="px-4 py-2.5">Worker Name</th>
                        <th className="px-4 py-2.5">Contractor / Supplier</th>
                        <th className="px-4 py-2.5">Designation</th>
                        <th className="px-4 py-2.5">Category</th>
                        <th className="px-4 py-2.5">Start</th>
                        <th className="px-4 py-2.5">Close</th>
                        <th className="px-4 py-2.5 text-right">Qty</th>
                        <th className="px-4 py-2.5 text-right">Rate</th>
                        <th className="px-4 py-2.5 text-right">Amount (₹)</th>
                        <th className="px-4 py-2.5 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {currentDailyLabourLogs.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="px-4 py-12 text-center text-muted-foreground italic">
                            No labour entries recorded for this site and date.
                          </td>
                        </tr>
                      ) : (
                        currentDailyLabourLogs.map((l) => (
                          <tr key={l.id} className="hover:bg-muted/10">
                            <td className="px-4 py-2.5 font-medium text-foreground">{l.worker_name}</td>
                            <td className="px-4 py-2.5 text-muted-foreground">{l.contractor_or_supplier}</td>
                            <td className="px-4 py-2.5 text-muted-foreground">{l.designation}</td>
                            <td className="px-4 py-2.5 text-muted-foreground">{l.category}</td>
                            <td className="px-4 py-2.5 text-muted-foreground mono text-xs">{l.start_time}</td>
                            <td className="px-4 py-2.5 text-muted-foreground mono text-xs">{l.close_time}</td>
                            <td className="px-4 py-2.5 text-right tabular text-muted-foreground">{l.qty} {l.unit}</td>
                            <td className="px-4 py-2.5 text-right tabular text-muted-foreground">₹{l.rate}</td>
                            <td className="px-4 py-2.5 text-right tabular font-semibold text-foreground">₹{l.amount.toLocaleString("en-IN")}</td>
                            <td className="px-4 py-2.5 text-center">
                              <button onClick={() => handleDeleteLabour(l.id)} className="text-red-500 dark:text-red-400 hover:text-red-700 dark:text-red-400" title="Delete Log">
                                <Trash2 className="w-4 h-4 text-red-600 dark:text-red-400" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 3. MACHINERY LOG VIEW */}
            {activeTab === "machinery" && (
              <div className="space-y-6">
                <div className="flex justify-between items-center flex-wrap gap-4">
                  <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider">
                    Machinery Rent Entries logged on {selectedDate}
                  </h3>
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => {
                      setMacSupplier("");
                      setMacType("");
                      setMacQty("");
                      setMacRate("");
                      setIsMachineryDialogOpen(true);
                    }} className="gap-1.5 h-8">
                      <Plus className="w-4 h-4" />
                      Add Machinery Log
                    </Button>
                    <Button size="sm" onClick={exportMachineryToExcel} variant="outline" className="gap-1.5 h-8">
                      <FileSpreadsheet className="w-4 h-4" />
                      Excel
                    </Button>
                  </div>
                </div>

                <div className="border border-border rounded overflow-hidden">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-muted/30 border-b border-border">
                      <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                        <th className="px-4 py-2.5">Supplier</th>
                        <th className="px-4 py-2.5">Machinery Model/Type</th>
                        <th className="px-4 py-2.5">Start</th>
                        <th className="px-4 py-2.5">Close</th>
                        <th className="px-4 py-2.5 text-right">Qty</th>
                        <th className="px-4 py-2.5 text-right">Rate/Unit</th>
                        <th className="px-4 py-2.5 text-right">Amount (₹)</th>
                        <th className="px-4 py-2.5 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {currentDailyMachineryLogs.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-4 py-12 text-center text-muted-foreground italic">
                            No machinery entries recorded for this site and date.
                          </td>
                        </tr>
                      ) : (
                        currentDailyMachineryLogs.map((m) => (
                          <tr key={m.id} className="hover:bg-muted/10">
                            <td className="px-4 py-2.5 font-medium text-foreground">{m.machinery_supplier}</td>
                            <td className="px-4 py-2.5 text-muted-foreground">{m.machinery_type}</td>
                            <td className="px-4 py-2.5 text-muted-foreground mono text-xs">{m.start_time}</td>
                            <td className="px-4 py-2.5 text-muted-foreground mono text-xs">{m.close_time}</td>
                            <td className="px-4 py-2.5 text-right tabular text-muted-foreground">{m.qty} {m.unit}</td>
                            <td className="px-4 py-2.5 text-right tabular text-muted-foreground">₹{m.rate_per_unit}</td>
                            <td className="px-4 py-2.5 text-right tabular font-semibold text-foreground">₹{m.amount.toLocaleString("en-IN")}</td>
                            <td className="px-4 py-2.5 text-center">
                              <button onClick={() => handleDeleteMachinery(m.id)} className="text-red-500 dark:text-red-400 hover:text-red-700 dark:text-red-400" title="Delete Log">
                                <Trash2 className="w-4 h-4 text-red-600 dark:text-red-400" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 4. PURCHASE REGISTER VIEW */}
            {activeTab === "purchase" && (
              <div className="space-y-6">
                <div className="flex justify-between items-center flex-wrap gap-4">
                  <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider">
                    Purchase & Consumable Invoices on {selectedDate}
                  </h3>
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => {
                      setPurSupplier("");
                      setPurItem("");
                      setPurQty("");
                      setPurRate("");
                      setPurPaid("");
                      setPurDc("");
                      setPurRemarks("");
                      setIsPurchaseDialogOpen(true);
                    }} className="gap-1.5 h-8">
                      <Plus className="w-4 h-4" />
                      Add Purchase Invoice
                    </Button>
                    <Button size="sm" onClick={exportPurchasesToExcel} variant="outline" className="gap-1.5 h-8">
                      <FileSpreadsheet className="w-4 h-4" />
                      Excel
                    </Button>
                  </div>
                </div>

                <div className="border border-border rounded overflow-hidden">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-muted/30 border-b border-border">
                      <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                        <th className="px-4 py-2.5">Supplier</th>
                        <th className="px-4 py-2.5">Item Description</th>
                        <th className="px-4 py-2.5 text-right">Qty</th>
                        <th className="px-4 py-2.5 text-right">Rate</th>
                        <th className="px-4 py-2.5 text-right">Amount (₹)</th>
                        <th className="px-4 py-2.5 text-center">Type</th>
                        <th className="px-4 py-2.5 text-right">Paid (₹)</th>
                        <th className="px-4 py-2.5 text-right">Balance (₹)</th>
                        <th className="px-4 py-2.5">DC Details</th>
                        <th className="px-4 py-2.5 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {currentDailyPurchases.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="px-4 py-12 text-center text-muted-foreground italic">
                            No materials purchased for this site and date.
                          </td>
                        </tr>
                      ) : (
                        currentDailyPurchases.map((p) => (
                          <tr key={p.id} className="hover:bg-muted/10">
                            <td className="px-4 py-2.5 font-medium text-foreground">{p.supplier}</td>
                            <td className="px-4 py-2.5 text-muted-foreground">{p.item}</td>
                            <td className="px-4 py-2.5 text-right tabular text-muted-foreground">{p.qty} {p.unit}</td>
                            <td className="px-4 py-2.5 text-right tabular text-muted-foreground">₹{p.rate}</td>
                            <td className="px-4 py-2.5 text-right tabular font-semibold text-foreground">₹{p.amount.toLocaleString("en-IN")}</td>
                            <td className="px-4 py-2.5 text-center">
                              <span className={cn(
                                "px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase",
                                p.payment_type === "Cash" ? "bg-green-100 text-green-800 dark:bg-green-950/20 dark:text-green-400" : "bg-blue-100 text-blue-800 dark:bg-blue-950/20 dark:text-blue-400"
                              )}>
                                {p.payment_type}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right tabular text-muted-foreground">₹{p.amount_paid.toLocaleString("en-IN")}</td>
                            <td className={cn(
                              "px-4 py-2.5 text-right tabular font-medium",
                              p.balance_to_pay > 0 ? "text-red-500 dark:text-red-400" : "text-green-600 dark:text-green-400"
                            )}>
                              ₹{p.balance_to_pay.toLocaleString("en-IN")}
                            </td>
                            <td className="px-4 py-2.5 text-xs text-muted-foreground mono">{p.dc_details || "—"}</td>
                            <td className="px-4 py-2.5 text-center">
                              <button onClick={() => handleDeletePurchase(p.id)} className="text-red-500 dark:text-red-400 hover:text-red-700 dark:text-red-400" title="Delete Log">
                                <Trash2 className="w-4 h-4 text-red-600 dark:text-red-400" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 5. CASH BOOK VIEW (ADMIN / ACCOUNTS ROLE ONLY) */}
            {activeTab === "cashbook" && roleMode === "Admin/Accounts" && (
              <div className="space-y-6">
                <div className="flex justify-between items-center flex-wrap gap-4">
                  <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider">
                    Site Cash Transactions
                  </h3>
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => {
                      setCashSubcon("");
                      setCashAmount("");
                      setCashVoucher("");
                      setCashRemarks("");
                      setIsCashDialogOpen(true);
                    }} className="gap-1.5 h-8">
                      <Plus className="w-4 h-4" />
                      Add Voucher Entry
                    </Button>
                    <Button size="sm" onClick={exportCashBookToExcel} variant="outline" className="gap-1.5 h-8">
                      <FileSpreadsheet className="w-4 h-4" />
                      Excel
                    </Button>
                  </div>
                </div>

                {/* Filters row for cash book */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-muted/10 p-4 border border-border rounded-sm">
                  <div>
                    <label className="text-xs text-muted-foreground mb-1.5 block font-medium">Start Date</label>
                    <Input type="date" value={filterStartDate} onChange={e => setFilterStartDate(e.target.value)} className="h-8 text-xs" />
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground mb-1.5 block font-medium">End Date</label>
                    <Input type="date" value={filterEndDate} onChange={e => setFilterEndDate(e.target.value)} className="h-8 text-xs" />
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground mb-1.5 block font-medium">Accounting Head</label>
                    <Select value={filterSupplier} onValueChange={setFilterSupplier}>
                      <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="All heads" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="All">All Heads</SelectItem>
                        {INITIAL_ACCOUNTING_HEADS.map(h => (
                          <SelectItem key={h} value={h}>{h}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="border border-border rounded overflow-hidden">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-muted/30 border-b border-border">
                      <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                        <th className="px-4 py-2.5">Date</th>
                        <th className="px-4 py-2.5">Payer / Payee</th>
                        <th className="px-4 py-2.5">Accounting Head</th>
                        <th className="px-4 py-2.5 text-right">Debit (Payment Out)</th>
                        <th className="px-4 py-2.5 text-right">Credit (Cash Inflow)</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Closing Balance</th>
                        <th className="px-4 py-2.5">Voucher No</th>
                        <th className="px-4 py-2.5 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filteredCashBook.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-4 py-12 text-center text-muted-foreground italic">
                            No cash transactions match the filter parameters.
                          </td>
                        </tr>
                      ) : (
                        filteredCashBook.map((c) => (
                          <tr key={c.id} className="hover:bg-muted/10">
                            <td className="px-4 py-2.5 mono text-xs text-muted-foreground">{c.date}</td>
                            <td className="px-4 py-2.5 font-medium text-foreground">{c.supplier_or_subcontractor || "HQ Core accounts"}</td>
                            <td className="px-4 py-2.5 text-muted-foreground">{c.accounting_head}</td>
                            <td className="px-4 py-2.5 text-right tabular text-red-500 dark:text-red-400">
                              {c.amount_dt > 0 ? `₹${c.amount_dt.toLocaleString("en-IN")}` : "—"}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular text-green-600 dark:text-green-400">
                              {c.amount_cr > 0 ? `₹${c.amount_cr.toLocaleString("en-IN")}` : "—"}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular font-semibold text-foreground">
                              ₹{c.closing_balance.toLocaleString("en-IN")}
                            </td>
                            <td className="px-4 py-2.5 text-xs text-muted-foreground mono">{c.voucher_no || "—"}</td>
                            <td className="px-4 py-2.5 text-center">
                              <button onClick={() => handleDeleteCash(c.id)} className="text-red-500 dark:text-red-400 hover:text-red-700 dark:text-red-400" title="Delete Voucher">
                                <Trash2 className="w-4 h-4 text-red-600 dark:text-red-400" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 6. DAILY SITE REPORT VIEW */}
            {activeTab === "report" && (
              <div className="space-y-6 max-w-4xl mx-auto">
                <div className="border border-border rounded-sm bg-muted/5 overflow-hidden">
                  <div className="px-4 py-3 bg-muted/40 border-b border-border">
                    <h3 className="font-semibold text-sm text-foreground uppercase tracking-wider">
                      Daily Cost Synthesis Report - {selectedDate}
                    </h3>
                  </div>
                  <div className="p-6 space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      <div className="space-y-1">
                        <span className="text-xs text-muted-foreground uppercase tracking-wider block font-medium">Labour Expense (Today)</span>
                        <div className="text-xl font-bold text-foreground">₹{dailyLabourCost.toLocaleString("en-IN")}</div>
                      </div>
                      <div className="space-y-1">
                        <span className="text-xs text-muted-foreground uppercase tracking-wider block font-medium">Machinery Expense (Today)</span>
                        <div className="text-xl font-bold text-foreground">₹{dailyMachineryCost.toLocaleString("en-IN")}</div>
                      </div>
                      <div className="space-y-1">
                        <span className="text-xs text-muted-foreground uppercase tracking-wider block font-medium">Material/Consumables Outlay</span>
                        <div className="text-xl font-bold text-foreground">₹{dailyConsumableCost.toLocaleString("en-IN")}</div>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-dashed border-border flex justify-between items-center">
                      <span className="text-sm font-semibold text-foreground uppercase tracking-wider">Total Consolidated Daily Costs:</span>
                      <span className="text-2xl font-black text-foreground">₹{dailyTotalCost.toLocaleString("en-IN")}</span>
                    </div>

                    {/* Manual elements count entry */}
                    <div className="bg-card border border-border p-4 rounded-sm grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                      <div className="space-y-2">
                        <label className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Number of Elements Erected (Today)</label>
                        <Input 
                          type="number" 
                          placeholder="e.g. 5" 
                          value={elementsErectedInput} 
                          onChange={e => setElementsErectedInput(e.target.value === "" ? "" : Number(e.target.value))} 
                          className="h-9" 
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs text-muted-foreground font-medium uppercase tracking-wider block">Average cost per element</label>
                        <div className="h-9 flex items-center font-bold text-lg text-primary tabular">
                          {costPerElement > 0 ? `₹${Math.round(costPerElement).toLocaleString("en-IN")} / element` : "—"}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="px-4 py-3 bg-muted/30 border-t border-border flex justify-end">
                    <Button size="sm" onClick={handleSaveDailyReport} className="min-w-[120px]">
                      Save Report
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* 7. SETTINGS / CONFIG VIEW */}
            {activeTab === "settings" && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* Sites Configuration */}
                <div className="border border-border rounded p-4 space-y-4">
                  <div className="flex justify-between items-center border-b border-border pb-2">
                    <h3 className="font-semibold text-sm text-foreground uppercase tracking-wider">Registered Sites</h3>
                    <Button size="sm" onClick={() => { setEditingSiteId(null); setSiteName(""); setSiteLocation(""); setIsSiteDialogOpen(true); }} className="h-7 text-xs">
                      <Plus className="w-3.5 h-3.5 mr-1" /> Add Site
                    </Button>
                  </div>
                  <div className="divide-y divide-border">
                    {sites.map(s => (
                      <div key={s.id} className="py-2.5 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-bold text-foreground">{s.name}</div>
                          <div className="text-muted-foreground mt-0.5">Location: {s.location} · Status: <span className={cn(
                            "font-semibold",
                            s.status === "Active" ? "text-green-600 dark:text-green-400" : s.status === "Completed" ? "text-blue-500 dark:text-blue-400" : "text-red-500 dark:text-red-400"
                          )}>{s.status}</span></div>
                        </div>
                        <button onClick={() => handleEditSiteClick(s)} className="text-primary hover:text-primary-foreground p-1" title="Edit Site Details">
                          <Pencil className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Categories Configuration */}
                <div className="border border-border rounded p-4 space-y-4">
                  <h3 className="font-semibold text-sm text-foreground uppercase tracking-wider border-b border-border pb-2">Worker categories</h3>
                  <div className="flex gap-2">
                    <Input 
                      placeholder="e.g. Barbending" 
                      value={newCategoryName} 
                      onChange={e => setNewCategoryName(e.target.value)} 
                      className="h-8 text-xs" 
                    />
                    <Button size="sm" onClick={handleAddCategory} className="h-8 text-xs">
                      Add
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-2">
                    {labourCategories.map(cat => (
                      <span key={cat} className="bg-muted text-muted-foreground px-2.5 py-1 rounded text-xs font-medium">
                        {cat}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}

          </div>
        </div>
      </div>

      {/* 1. ADD LABOUR LOG DIALOG */}
      <Dialog open={isLabourDialogOpen} onOpenChange={setIsLabourDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add Daily Labour Entry</DialogTitle>
            <DialogDescription>Record working hours/days for subcontractors or site workers.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Contractor</label>
                <Input placeholder="e.g. Ravi Kumar" value={labContractor} onChange={e => setLabContractor(e.target.value)} className="h-9" />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Worker Name</label>
                <Input placeholder="e.g. Anand" value={labWorker} onChange={e => setLabWorker(e.target.value)} className="h-9" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Designation</label>
                <Input placeholder="e.g. Fitter" value={labDesignation} onChange={e => setLabDesignation(e.target.value)} className="h-9" />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Category Head</label>
                <Select value={labCategory} onValueChange={setLabCategory}>
                  <SelectTrigger className="h-9"><SelectValue placeholder="Category" /></SelectTrigger>
                  <SelectContent>
                    {labourCategories.map(c => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Start Time</label>
                <Input type="time" value={labStart} onChange={e => setLabStart(e.target.value)} className="h-9" />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Close Time</label>
                <Input type="time" value={labClose} onChange={e => setLabClose(e.target.value)} className="h-9" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Unit</label>
                <Select value={labUnit} onValueChange={(val: any) => setLabUnit(val)}>
                  <SelectTrigger className="h-9"><SelectValue placeholder="Unit" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Hrs">Hrs</SelectItem>
                    <SelectItem value="Days">Days</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Qty</label>
                <Input type="number" value={labQty} onChange={e => setLabQty(e.target.value === "" ? "" : Number(e.target.value))} className="h-9" />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Rate (₹)</label>
                <Input type="number" value={labRate} onChange={e => setLabRate(e.target.value === "" ? "" : Number(e.target.value))} className="h-9" />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Auto amount (₹)</label>
              <Input value={Number(labQty || 0) * Number(labRate || 0)} readOnly className="h-9 bg-muted/30 font-semibold" />
            </div>
          </div>
          <DialogFooter>
            <Button size="sm" onClick={handleSaveLabour} className="w-full">Save Entry</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 2. ADD MACHINERY LOG DIALOG */}
      <Dialog open={isMachineryDialogOpen} onOpenChange={setIsMachineryDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add Daily Machinery Log</DialogTitle>
            <DialogDescription>Record rental hours and rate calculations for machinery equipment.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Supplier</label>
                <Input placeholder="e.g. Crane Rental" value={macSupplier} onChange={e => setMacSupplier(e.target.value)} className="h-9" />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Machinery Model/Type</label>
                <Input placeholder="e.g. JCB Loader" value={macType} onChange={e => setMacType(e.target.value)} className="h-9" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Start Time</label>
                <Input type="time" value={macStart} onChange={e => setMacStart(e.target.value)} className="h-9" />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Close Time</label>
                <Input type="time" value={macClose} onChange={e => setMacClose(e.target.value)} className="h-9" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Unit</label>
                <Input placeholder="e.g. Hrs" value={macUnit} onChange={e => setMacUnit(e.target.value)} className="h-9" />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Qty</label>
                <Input type="number" value={macQty} onChange={e => setMacQty(e.target.value === "" ? "" : Number(e.target.value))} className="h-9" />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Rate / Unit (₹)</label>
                <Input type="number" value={macRate} onChange={e => setMacRate(e.target.value === "" ? "" : Number(e.target.value))} className="h-9" />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Auto amount (₹)</label>
              <Input value={Number(macQty || 0) * Number(macRate || 0)} readOnly className="h-9 bg-muted/30 font-semibold" />
            </div>
          </div>
          <DialogFooter>
            <Button size="sm" onClick={handleSaveMachinery} className="w-full">Save Entry</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 3. ADD PURCHASE REGISTER DIALOG */}
      <Dialog open={isPurchaseDialogOpen} onOpenChange={setIsPurchaseDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Register Daily Purchase</DialogTitle>
            <DialogDescription>Record cement bags, consumables or site material purchases.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Supplier</label>
                <Input placeholder="e.g. Ultratech" value={purSupplier} onChange={e => setPurSupplier(e.target.value)} className="h-9" />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Item description</label>
                <Input placeholder="e.g. Cement bags" value={purItem} onChange={e => setPurItem(e.target.value)} className="h-9" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Unit</label>
                <Input placeholder="e.g. Bags" value={purUnit} onChange={e => setPurUnit(e.target.value)} className="h-9" />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Qty</label>
                <Input type="number" value={purQty} onChange={e => setPurQty(e.target.value === "" ? "" : Number(e.target.value))} className="h-9" />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Rate (₹)</label>
                <Input type="number" value={purRate} onChange={e => setPurRate(e.target.value === "" ? "" : Number(e.target.value))} className="h-9" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3 items-end">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Payment Type</label>
                <Select value={purPayment} onValueChange={(val: any) => setPurPayment(val)}>
                  <SelectTrigger className="h-9"><SelectValue placeholder="Payment" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Cash">Cash</SelectItem>
                    <SelectItem value="Credit">Credit</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="col-span-2">
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Amount Paid (₹)</label>
                <Input 
                  type="number" 
                  value={purPayment === "Cash" ? Number(purQty || 0) * Number(purRate || 0) : purPaid} 
                  onChange={e => setPurPaid(e.target.value === "" ? "" : Number(e.target.value))} 
                  disabled={purPayment === "Cash"} 
                  className="h-9" 
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Balance to Pay (₹)</label>
                <Input 
                  value={
                    purPayment === "Cash" 
                      ? 0 
                      : (Number(purQty || 0) * Number(purRate || 0)) - Number(purPaid || 0)
                  } 
                  readOnly 
                  className="h-9 bg-muted/30 font-semibold text-red-500 dark:text-red-400" 
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Challan / DC Details</label>
                <Input placeholder="e.g. DC-10293" value={purDc} onChange={e => setPurDc(e.target.value)} className="h-9" />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Remarks</label>
              <Input placeholder="Site usage" value={purRemarks} onChange={e => setPurRemarks(e.target.value)} className="h-9" />
            </div>
          </div>
          <DialogFooter>
            <Button size="sm" onClick={handleSavePurchase} className="w-full">Register Purchase</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 4. ADD CASH BOOK ENTRY DIALOG */}
      <Dialog open={isCashDialogOpen} onOpenChange={setIsCashDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add Cash Book Voucher Transaction</DialogTitle>
            <DialogDescription>Debit or credit cash allocations and record voucher payments.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Payer / Payee</label>
                <Input placeholder="Subcontractor or supplier" value={cashSubcon} onChange={e => setCashSubcon(e.target.value)} className="h-9" />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Accounting Head</label>
                <Select value={cashHead} onValueChange={setCashHead}>
                  <SelectTrigger className="h-9"><SelectValue placeholder="Select Account Head" /></SelectTrigger>
                  <SelectContent>
                    {INITIAL_ACCOUNTING_HEADS.map(h => (
                      <SelectItem key={h} value={h}>{h}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3 items-end">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Transaction type</label>
                <Select value={cashType} onValueChange={(val: any) => setCashType(val)}>
                  <SelectTrigger className="h-9"><SelectValue placeholder="Select Type" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DT">Debit (Payment Out)</SelectItem>
                    <SelectItem value="CR">Credit (Cash Inflow)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="col-span-2">
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Amount (₹)</label>
                <Input type="number" value={cashAmount} onChange={e => setCashAmount(e.target.value === "" ? "" : Number(e.target.value))} className="h-9" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Voucher No</label>
                <Input placeholder="e.g. V-102" value={cashVoucher} onChange={e => setCashVoucher(e.target.value)} className="h-9" />
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground uppercase block mb-1">Remarks</label>
                <Input placeholder="Fuel bills etc." value={cashRemarks} onChange={e => setCashRemarks(e.target.value)} className="h-9" />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button size="sm" onClick={handleSaveCash} className="w-full">Log Transaction</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 5. ADD / EDIT SITE DIALOG */}
      <Dialog open={isSiteDialogOpen} onOpenChange={setIsSiteDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editingSiteId ? "Edit Site Location" : "Register New Site"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 py-3">
            <div className="space-y-2">
              <label className="text-xs text-muted-foreground">Site Name</label>
              <Input value={siteName} onChange={e => setSiteName(e.target.value)} className="h-9" />
            </div>
            <div className="space-y-2">
              <label className="text-xs text-muted-foreground">Location</label>
              <Input value={siteLocation} onChange={e => setSiteLocation(e.target.value)} className="h-9" />
            </div>
            <div className="space-y-2">
              <label className="text-xs text-muted-foreground">Status</label>
              <Select value={siteStatus} onValueChange={(val: any) => setSiteStatus(val)}>
                <SelectTrigger className="h-9"><SelectValue placeholder="Status" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Active">Active</SelectItem>
                  <SelectItem value="Completed">Completed</SelectItem>
                  <SelectItem value="Suspended">Suspended</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button size="sm" onClick={handleSaveSite} className="w-full">Save Site Details</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
