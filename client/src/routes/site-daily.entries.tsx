import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState, useEffect, useMemo } from "react";
import { Pencil, Trash2, Plus, AlertCircle, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useRole } from "@/lib/roles";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/site-daily/entries")({
  head: () => ({ meta: [{ title: "Daily Entry Registers · Precast ERP" }] }),
  component: DailyEntriesPage,
});

// Time helper to calculate difference in hours
function calculateHours(start: string, close: string): number {
  if (!start || !close) return 0;
  const [sH, sM] = start.split(":").map(Number);
  const [cH, cM] = close.split(":").map(Number);
  let diffMins = (cH * 60 + cM) - (sH * 60 + sM);
  if (diffMins < 0) diffMins += 24 * 60; // overnight
  return Number((diffMins / 60).toFixed(2));
}

function formatAccountsDate(dStr: string): string {
  if (!dStr) return "-";
  const dObj = new Date(dStr);
  if (isNaN(dObj.getTime())) return dStr;
  const day = String(dObj.getDate()).padStart(2, "0");
  const month = dObj.toLocaleString("en-GB", { month: "short" });
  const year = dObj.getFullYear();
  return `${day} ${month} ${year}`;
}

function DailyEntriesPage() {
  const qc = useQueryClient();
  const currentRole = useRole();
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);

  // Filter params
  const [selectedSiteId, setSelectedSiteId] = useState("");
  const [selectedDate, setSelectedDate] = useState("");

  // Tab State
  const [activeTab, setActiveTab] = useState("nmr");

  // Project + Work Order State
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [nmrWoId, setNmrWoId] = useState("");
  const [nmrWoLineId, setNmrWoLineId] = useState("");
  const [nmrWoRemaining, setNmrWoRemaining] = useState<number | null>(null);
  const [nmrWoUom, setNmrWoUom] = useState(""); // UOM from selected WO line
  
  const [rateWorkerId, setRateWorkerId] = useState("");
  const [rateWoId, setRateWoId] = useState("");
  const [rateWoLineId, setRateWoLineId] = useState("");
  const [rateWoRemaining, setRateWoRemaining] = useState<number | null>(null);
  const [rateWoUom, setRateWoUom] = useState(""); // UOM from selected WO line - drives hours vs qty

  const [machWoId, setMachWoId] = useState("");
  const [machWoLineId, setMachWoLineId] = useState("");
  const [machWoRemaining, setMachWoRemaining] = useState<number | null>(null);

  // Dialog Entry Date (defaults to today)
  const [entryDate, setEntryDate] = useState(new Date().toISOString().split("T")[0]);

  // Inline Quick Add Modals
  const [quickAddType, setQuickAddType] = useState<string | null>(null);
  const [quickAddName, setQuickAddName] = useState("");
  // Additional fields for quick add
  const [quickAddParentId, setQuickAddParentId] = useState(""); // contractor for workers, unit for items
  const [quickAddCategory, setQuickAddCategory] = useState("Consumable");
  const [quickAddRate, setQuickAddRate] = useState<number | "">("");

  // Transaction Edit/Add Modals
  const [isOpen, setIsOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form State variables
  // NMR Log
  const [nmrWorkerId, setNmrWorkerId] = useState("");
  const [nmrConId, setNmrConId] = useState("");
  const [nmrWork, setNmrWork] = useState("");
  const [nmrStart, setNmrStart] = useState("08:00");
  const [nmrClose, setNmrClose] = useState("17:00");
  const [nmrQty, setNmrQty] = useState<number>(8); // hours worked
  const [nmrRate, setNmrRate] = useState<number | "">("");
  const [nmrDesLabel, setNmrDesLabel] = useState(""); // auto-fill read-only label

  // Rate Log
  const [rateConId, setRateConId] = useState("");
  const [rateId, setRateId] = useState("");
  const [rateQty, setRateQty] = useState<number | "">("");
  const [rateVal, setRateVal] = useState<number | "">("");
  const [rateUnitLabel, setRateUnitLabel] = useState("");

  // Machinery Log
  const [machSupId, setMachSupId] = useState("");
  const [machId, setMachId] = useState("");
  const [machStart, setMachStart] = useState("08:00");
  const [machClose, setMachClose] = useState("17:00");
  const [machQty, setMachQty] = useState<number | "">("");
  const [machRate, setMachRate] = useState<number | "">("");
  const [machUnitLabel, setMachUnitLabel] = useState("");
  const [machBillingType, setMachBillingType] = useState("");

  // Purchase Register
  const [purSupId, setPurSupId] = useState("");
  const [purItemId, setPurItemId] = useState("");
  const [purWoId, setPurWoId] = useState("");
  const [purWoLineId, setPurWoLineId] = useState("");
  const [purWoRemaining, setPurWoRemaining] = useState<number | null>(null);
  const [purWoUom, setPurWoUom] = useState("");
  const [purQty, setPurQty] = useState<number | "">("");
  const [purRate, setPurRate] = useState<number | "">("");
  const [purPayType, setPurPayType] = useState("Credit");
  const [purPaid, setPurPaid] = useState<number | "">("");
  const [purDc, setPurDc] = useState("");
  const [purRemarks, setPurRemarks] = useState("");
  const [purUnitLabel, setPurUnitLabel] = useState("");

  // Store Issue Register
  const [issueItemId, setIssueItemId] = useState("");
  const [issueToType, setIssueToType] = useState("worker");
  const [issueToId, setIssueToId] = useState("");
  const [issueQty, setIssueQty] = useState<number | "">("");
  const [issueRate, setIssueRate] = useState<number | "">("");
  const [issueUnitLabel, setIssueUnitLabel] = useState("");
  // Stock Balance live states
  const [stockBalance, setStockBalance] = useState<number | null>(null);
  const [stockLoading, setStockLoading] = useState(false);

  // Cash Book
  const [cashPartyType, setCashPartyType] = useState("contractor");
  const [cashPartyId, setCashPartyId] = useState("");
  const [cashHeadId, setCashHeadId] = useState("");
  const [cashDt, setCashDt] = useState<number | "">("");
  const [cashCr, setCashCr] = useState<number | "">("");
  const [cashVoucher, setCashVoucher] = useState("");
  const [cashRemarks, setCashRemarks] = useState("");

    // Cost Centre State
    const [costCentreId, setCostCentreId] = useState("");

  // Inward Log
  const [inwardFromSiteId, setInwardFromSiteId] = useState("");
  const [inwardItemId, setInwardItemId] = useState("");
  const [inwardQty, setInwardQty] = useState<number | "">("");
  const [inwardRate, setInwardRate] = useState<number | "">("");
  const [inwardUnitLabel, setInwardUnitLabel] = useState("");
  const [inwardReceivedBy, setInwardReceivedBy] = useState("");
  const [inwardVehicleNo, setInwardVehicleNo] = useState("");
  const [inwardDriverName, setInwardDriverName] = useState("");
  const [inwardDcNo, setInwardDcNo] = useState("");
  const [inwardRemarks, setInwardRemarks] = useState("");

  // Get current user id
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data?.user) setCurrentUserId(data.user.id);
    });
  }, []);

  // MASTER DATA QUERIES
  const { data: allSites = [] } = useQuery({
    queryKey: ["all_active_sites"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("site_master").select("*").eq("active", true).order("name");
      return data || [];
    }
  });

  const { data: userAssignments = [] } = useQuery({
    queryKey: ["user_assignments", currentUserId],
    enabled: !!currentUserId,
    queryFn: async () => {
      const { data } = await supabase.from("site_daily_site_engineers").select("site_id").eq("user_id", currentUserId!);
      return data || [];
    }
  });

  // Filter sites that user has access to
  const allowedSites = allSites.filter((site: any) => {
    if (!currentRole) return false;
    if (currentRole === "Admin" || currentRole === "Management" || currentRole === "Accounts") {
      return true;
    }
    // Site Engineer must be assigned
    return userAssignments.some((a: any) => a.site_id === site.id);
  });


  // Master dropdown data queries
  const { data: dbContractors = [] } = useQuery({ queryKey: ["active_contractors"], queryFn: async () => { const { data } = await (supabase as any).from("subcontractor_master").select("*").eq("status", "Active").order("company_name"); return data || []; } });
  const { data: dbWorkers = [] } = useQuery({ queryKey: ["active_workers"], queryFn: async () => { const { data } = await supabase.from("site_daily_nmr_labour").select("*, designation:site_daily_designations(name)").eq("active", true).order("worker_name"); return data || []; } });
  const { data: dbRates = [] } = useQuery({ queryKey: ["active_rates"], queryFn: async () => { const { data } = await supabase.from("site_daily_rates").select("*, unit:site_daily_units(name)").eq("active", true).order("type_of_work"); return data || []; } });
  const { data: dbMachinery = [] } = useQuery({ queryKey: ["active_machinery"], queryFn: async () => { const { data } = await supabase.from("site_daily_machinery").select("*").eq("active", true).order("machinery_type"); return data || []; } });
  const { data: dbSuppliers = [] } = useQuery({
    queryKey: ["active_suppliers_and_vendors"],
    queryFn: async () => {
      const { data: siteSuppliers } = await supabase.from("site_daily_suppliers").select("*").eq("active", true).order("name");
      return (siteSuppliers || []).map((s: any) => ({
        ...s,
        name: s.company_name || s.name || s.vendor_name || "Supplier",
        contact_person: s.vendor_name || s.contact_person || ""
      }));
    }
  });
  const { data: dbItems = [] } = useQuery({ queryKey: ["active_items"], queryFn: async () => { const { data } = await supabase.from("site_daily_items").select("*, unit:site_daily_units(name)").eq("active", true).order("item_name"); return data || []; } });
  const { data: dbHeads = [] } = useQuery({ queryKey: ["active_heads"], queryFn: async () => { const { data } = await supabase.from("site_daily_accounting_heads").select("*").eq("active", true).order("name"); return data || []; } });
  const { data: dbDesignations = [] } = useQuery({ queryKey: ["active_designations"], queryFn: async () => { const { data } = await supabase.from("site_daily_designations").select("*").eq("active", true).order("name"); return data || []; } });
  const { data: dbUnits = [] } = useQuery({ queryKey: ["active_units"], queryFn: async () => { const { data } = await supabase.from("site_daily_units").select("*").eq("active", true).order("name"); return data || []; } });

  const { data: dbProjects = [] } = useQuery({ queryKey: ["active_projects"], queryFn: async () => { const { data } = await (supabase as any).from("project_master").select("*").order("project_name"); return data || []; } });

  const { data: dbCostCentres = [] } = useQuery({
    queryKey: ["active_cost_centres"],
    queryFn: async () => {
      const { data, error } = await supabase.from("cost_centre_master").select("*, project:project_master(project_name)").eq("status", "Active");
      if (error) throw error;
      return data || [];
    }
  });

  // Auto-resolve Cost Centre corresponding to the selected project
  const currentProjectCostCentre = useMemo(() => {
    if (!selectedProjectId || dbCostCentres.length === 0) return null;
    const proj = dbProjects.find((p: any) => p.id === selectedProjectId);
    if (!proj) return null;

    // 1. Direct project_id foreign key match in cost_centre_master
    const byProjectId = dbCostCentres.find((cc: any) => cc.project_id === selectedProjectId);
    if (byProjectId) return byProjectId;

    // 2. Project's site_costcentre string match
    if (proj.site_costcentre) {
      const target = proj.site_costcentre.toLowerCase().trim();
      const bySiteCc = dbCostCentres.find((cc: any) => (cc.cost_centre || "").toLowerCase().trim() === target);
      if (bySiteCc) return bySiteCc;
    }

    // 3. Project code or project name inclusion match
    const byCodeOrName = dbCostCentres.find((cc: any) => {
      const name = (cc.cost_centre || "").toLowerCase();
      return (
        (proj.project_code && name.includes(proj.project_code.toLowerCase())) ||
        (proj.project_name && name.includes(proj.project_name.toLowerCase()))
      );
    });
    if (byCodeOrName) return byCodeOrName;

    // 4. Joined project name match
    const byJoined = dbCostCentres.find((cc: any) => cc.project?.project_name === proj.project_name);
    if (byJoined) return byJoined;

    return null;
  }, [selectedProjectId, dbProjects, dbCostCentres]);

  // Keep costCentreId automatically in sync with the selected project
  useEffect(() => {
    if (currentProjectCostCentre?.id) {
      setCostCentreId(currentProjectCostCentre.id);
    }
  }, [currentProjectCostCentre]);

  // Auto-select project and set selectedSiteId dynamically
  useEffect(() => {
    if (dbProjects.length > 0 && !selectedProjectId) {
      setSelectedProjectId(dbProjects[0].id);
    }
  }, [dbProjects, selectedProjectId]);

  // Auto-resolve site from the project's site_costcentre field (generic name match — no hardcoding)
  useEffect(() => {
    if (!selectedProjectId || dbProjects.length === 0 || allSites.length === 0) return;
    const proj = dbProjects.find((p: any) => p.id === selectedProjectId);
    if (!proj) return;

    if (proj.site_costcentre) {
      const cc = proj.site_costcentre.toLowerCase().replace(/[-\s]+/g, " ").trim();
      const matched = allSites.find((s: any) => {
        const sn = s.name.toLowerCase().replace(/[-\s]+/g, " ").trim();
        return sn === cc || sn.includes(cc) || cc.includes(sn);
      });
      if (matched) { setSelectedSiteId(matched.id); return; }
    }

    // fallback: first allowed site
    if (allowedSites.length > 0) setSelectedSiteId(allowedSites[0].id);
  }, [selectedProjectId, dbProjects, allSites, allowedSites]);

  const { data: dbWorkOrders = [] } = useQuery({
    queryKey: ["active_work_orders_all"],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("work_orders")
        .select("*, lines:work_order_lines(*)")
        .eq("status", "Active");
      return data || [];
    }
  });

  // TRANSACTIONS DATA QUERY
  const { data: rawRegisters = [], isLoading: registersLoading, isError: registersError, error: registersErrorObj } = useQuery({
    queryKey: ["site_daily_registers", selectedSiteId, selectedDate, activeTab, allSites.length, selectedProjectId],
    enabled: !!selectedSiteId,
    queryFn: async () => {
      let query: any;
      if (activeTab === "nmr") {
        query = supabase.from("site_daily_nmr_reports")
          .select("*, contractor:subcontractor_master(company_name), worker:site_daily_nmr_labour(worker_name, designation:site_daily_designations(name)), cost_centre:cost_centre_master(id, cost_centre, project_id)")
          .eq("site_id", selectedSiteId);
        if (selectedDate) {
          query = query.eq("date", selectedDate);
        }
        query = query.order("created_at");
      } else if (activeTab === "rate") {
        query = supabase.from("site_daily_rate_reports")
          .select("*, contractor:subcontractor_master(company_name), work:site_daily_rates(type_of_work, unit:site_daily_units(name)), worker:site_daily_nmr_labour(worker_name), cost_centre:cost_centre_master(id, cost_centre, project_id)")
          .eq("site_id", selectedSiteId);
        if (selectedDate) {
          query = query.eq("date", selectedDate);
        }
        query = query.order("created_at");
      } else if (activeTab === "machinery") {
        query = supabase.from("site_daily_machinery_logs")
          .select("*, supplier:subcontractor_master(company_name), machine:site_daily_machinery(machinery_type), cost_centre:cost_centre_master(id, cost_centre, project_id)")
          .eq("site_id", selectedSiteId);
        if (selectedDate) {
          query = query.eq("date", selectedDate);
        }
        query = query.order("created_at");
      } else if (activeTab === "purchase") {
        query = supabase.from("site_daily_purchases")
          .select("*, supplier:site_daily_suppliers(name), item:site_daily_items(item_name, unit:site_daily_units(name)), cost_centre:cost_centre_master(id, cost_centre, project_id)")
          .eq("site_id", selectedSiteId);
        if (selectedDate) {
          query = query.eq("date", selectedDate);
        }
        query = query.order("created_at");
      } else if (activeTab === "store") {
        query = supabase.from("site_daily_store_issues")
          .select("*, item:site_daily_items(item_name, unit:site_daily_units(name)), worker:site_daily_nmr_labour!issued_to_worker_id(worker_name), contractor:subcontractor_master!issued_to_contractor_id(company_name), issue_site:site_master!issued_to_site_id(name)")
          .eq("site_id", selectedSiteId);
        if (selectedDate) {
          query = query.eq("date", selectedDate);
        }
        query = query.order("created_at");
      } else if (activeTab === "inward") {
        query = (supabase as any).from("site_daily_inward_log")
          .select("*, from_site:site_master!from_site_id(name), item:site_daily_items(item_name, unit:site_daily_units(name)), cost_centre:cost_centre_master(id, cost_centre, project_id)")
          .eq("site_id", selectedSiteId);
        if (selectedDate) {
          query = query.eq("date", selectedDate);
        }
        query = query.order("created_at");
      } else if (activeTab === "stockledger") {
        // Stock Ledger is computed from separate query, not via this branch
        return [];
      } else if (activeTab === "cash") {
        // Fetch Purchases and Cash Book only
        try {
          let purQuery = supabase.from("site_daily_purchases")
            .select("id, date, created_at, amount, amount_paid, payment_type, dc_details, remarks, supplier:site_daily_suppliers(name), item:site_daily_items(item_name), cost_centre:cost_centre_master(id, cost_centre, project_id)")
            .eq("site_id", selectedSiteId);
          let cashQuery = supabase.from("site_daily_cash_book")
            .select("*, contractor:subcontractor_master(company_name), supplier:site_daily_suppliers(name), head:site_daily_accounting_heads(name), cost_centre:cost_centre_master(id, cost_centre, project_id)")
            .eq("site_id", selectedSiteId);

          if (selectedDate) {
            purQuery = purQuery.eq("date", selectedDate);
            cashQuery = cashQuery.eq("date", selectedDate);
          }

          const [purRes, cashRes] = await Promise.all([
            purQuery,
            cashQuery
          ]);

          // Check for errors in the queries
          [purRes, cashRes].forEach(r => { if (r.error) throw r.error; });

          // Safe number helper: avoids NaN
          const safeNum = (v: any) => { const n = Number(v); return isNaN(n) ? 0 : n; };
          const safeName = (v: any) => (v && typeof v === "string" && v.trim()) ? v.trim() : "-";

          const purRows = (purRes.data || []).map((r: any) => {
            const fullAmt = safeNum(r.amount) || safeNum(r.amount_paid); // qty*rate stored as amount, fallback to amount_paid
            const isCash = r.payment_type === "Cash";
            return {
              _source: isCash ? "Purchase (Cash)" : "Purchase (Credit)",
              id: r.id,
              date: r.date,
              created_at: r.created_at,
              vendor: safeName(r.supplier?.name),
              head: r.item?.item_name || "Purchase",
              amount_dt: safeNum(r.amount_paid), // always show the actual paid amount in Cash Log
              amount_cr: 0,
              voucher_no: r.dc_details || null,
              remarks: r.remarks || (isCash ? null : `Credit Purchase (₹${fullAmt.toLocaleString("en-IN", { minimumFractionDigits: 2 })})`),
              cost_centre: r.cost_centre,
              _sourceRow: r,
            };
          });

          const cashRows = (cashRes.data || []).map((r: any) => {
            let vendor = r.contractor?.company_name || r.supplier?.name || null;
            if (!vendor && r.internal_party_ref) {
              vendor = r.internal_party_ref === "__head_office__" ? "Head Office" : (allSites.find((s: any) => s.id === r.internal_party_ref)?.name || r.internal_party_ref);
            }
            return { 
              _source: "Cash", 
              id: r.id, 
              date: r.date, 
              created_at: r.created_at, 
              vendor: safeName(vendor), 
              head: r.head?.name || "-", 
              amount_dt: safeNum(r.amount_dt), 
              amount_cr: safeNum(r.amount_cr), 
              voucher_no: r.voucher_no || null, 
              remarks: r.remarks || null, 
              cost_centre: r.cost_centre, 
              _sourceRow: r 
            };
          });

          // Filter to only include cash spends (amount_dt > 0)
          const combined = [...purRows, ...cashRows]
            .filter(r => r.amount_dt > 0)
            .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
          return combined.map(row => ({ ...row, closing_balance: 0 }));
        } catch (err: any) {
          console.error("Cash book fetch error:", err);
          throw err;
        }
      }
      
      if (activeTab !== "cash") {
        const { data, error } = await query!;
        if (error) {
          throw error;
        }
        return data || [];
      }
      return [];
    }
  });

  const registers = rawRegisters.filter((row: any) => {
    if (!selectedProjectId) return true;
    if (currentProjectCostCentre && row.cost_centre_id === currentProjectCostCentre.id) {
      return true;
    }
    if (row.cost_centre) {
      if (row.cost_centre.project_id === selectedProjectId) return true;
      const proj = dbProjects.find((p: any) => p.id === selectedProjectId);
      if (proj?.site_costcentre && row.cost_centre.cost_centre?.toLowerCase().trim() === proj.site_costcentre.toLowerCase().trim()) return true;
      return false;
    }
    return true;
  });

  // STOCK LEDGER — aggregated per-item view for the Store tab
  const { data: stockLedger = [], isLoading: stockLedgerLoading } = useQuery({
    queryKey: ["site_stock_ledger", selectedSiteId, selectedProjectId],
    enabled: !!selectedSiteId && activeTab === "stockledger",
    queryFn: async () => {
      // Fetch all three sources
      const [purRes, inwardRes, issRes] = await Promise.all([
        supabase.from("site_daily_purchases").select("item_id, qty, rate, cost_centre:cost_centre_master(id, cost_centre, project_id), item:site_daily_items(item_name, unit:site_daily_units(name))").eq("site_id", selectedSiteId),
        (supabase as any).from("site_daily_inward_log").select("item_id, qty, rate, cost_centre:cost_centre_master(id, cost_centre, project_id), item:site_daily_items(item_name, unit:site_daily_units(name))").eq("site_id", selectedSiteId),
        supabase.from("site_daily_store_issues").select("item_id, qty, item:site_daily_items(item_name, unit:site_daily_units(name))").eq("site_id", selectedSiteId),
      ]);

      // Build per-item aggregations
      const itemMap: Record<string, { item_id: string; item_name: string; unit: string; purchased: number; inward: number; issued: number; last_rate: number }> = {};

      const ensureItem = (itemId: string, item: any) => {
        if (!itemMap[itemId]) {
          itemMap[itemId] = { item_id: itemId, item_name: item?.item_name || "Unknown", unit: item?.unit?.name || "", purchased: 0, inward: 0, issued: 0, last_rate: 0 };
        }
      };

      (purRes.data || []).forEach((r: any) => {
        if (!r.item_id) return;
        ensureItem(r.item_id, r.item);
        itemMap[r.item_id].purchased += Number(r.qty);
        itemMap[r.item_id].last_rate = Number(r.rate) || itemMap[r.item_id].last_rate;
      });
      (inwardRes.data || []).forEach((r: any) => {
        if (!r.item_id) return;
        if (selectedProjectId && r.cost_centre?.project_id !== selectedProjectId) return;
        ensureItem(r.item_id, r.item);
        itemMap[r.item_id].inward += Number(r.qty);
        if (!itemMap[r.item_id].last_rate) itemMap[r.item_id].last_rate = Number(r.rate) || 0;
      });
      (issRes.data || []).forEach((r: any) => {
        if (!r.item_id) return;
        if (selectedProjectId && r.cost_centre?.project_id !== selectedProjectId) return;
        ensureItem(r.item_id, r.item);
        itemMap[r.item_id].issued += Number(r.qty);
      });

      return Object.values(itemMap).sort((a, b) => a.item_name.localeCompare(b.item_name));
    }
  });

  const { data: itemStocks = {} } = useQuery({
    queryKey: ["site_item_stocks", selectedSiteId, selectedProjectId],
    enabled: !!selectedSiteId && (activeTab === "purchase" || activeTab === "store" || activeTab === "inward"),
    queryFn: async () => {
      // Fetch all purchases, inward receipts, and issues for the site to calculate real-time stock balance
      const [purRes, inwardRes, issRes] = await Promise.all([
        supabase.from("site_daily_purchases").select("item_id, qty, cost_centre:cost_centre_master(id, cost_centre, project_id)").eq("site_id", selectedSiteId),
        (supabase as any).from("site_daily_inward_log").select("item_id, qty, cost_centre:cost_centre_master(id, cost_centre, project_id)").eq("site_id", selectedSiteId),
        supabase.from("site_daily_store_issues").select("item_id, qty").eq("site_id", selectedSiteId),
      ]);
      
      const stockMap: Record<string, number> = {};
      // Stock IN: purchases at this site
      (purRes.data || []).forEach((p: any) => {
         if (selectedProjectId && p.cost_centre?.project_id !== selectedProjectId) return;
         if (p.item_id) stockMap[p.item_id] = (stockMap[p.item_id] || 0) + Number(p.qty);
      });
      // Stock IN: inward from other sites/factory
      (inwardRes.data || []).forEach((i: any) => {
         if (selectedProjectId && i.cost_centre?.project_id !== selectedProjectId) return;
         if (i.item_id) stockMap[i.item_id] = (stockMap[i.item_id] || 0) + Number(i.qty);
      });
      // Stock OUT: issued from this site (to workers, contractors, or other sites)
      (issRes.data || []).forEach((i: any) => {
         if (i.item_id) stockMap[i.item_id] = (stockMap[i.item_id] || 0) - Number(i.qty);
      });
      return stockMap;
    }
  });

  // AUTO CALCULATION EFFECTS
  // NMR calculations
  useEffect(() => {
    if (activeTab === "nmr") {
      const calculatedQty = calculateHours(nmrStart, nmrClose);
      setNmrQty(calculatedQty);
    }
  }, [nmrStart, nmrClose, activeTab]);

  // Rate calculations for hours-based WO line
  useEffect(() => {
    if (activeTab === "rate" && rateWoUom && (rateWoUom.toLowerCase() === "hours" || rateWoUom.toLowerCase() === "hrs")) {
      const calculatedQty = calculateHours(nmrStart, nmrClose);
      setRateQty(calculatedQty);
    }
  }, [nmrStart, nmrClose, activeTab, rateWoUom]);

  const handleNmrWorkerChange = (workerId: string) => {
    setNmrWorkerId(workerId);
    const worker = dbWorkers.find((w: any) => w.id === workerId);
    if (worker) {
      setNmrConId(worker.contractor_id || "");
      setNmrRate(worker.rate_hr ?? "");
      setNmrDesLabel(worker.designation?.name || "No designation");
    }
  };

  const handleRateWorkerChange = (workerId: string) => {
    setRateWorkerId(workerId);
    setRateWoId("");
    setRateWoLineId("");
    setRateWoRemaining(null);
    setRateWoUom("");
    const worker = dbWorkers.find((w: any) => w.id === workerId);
    if (worker) {
      setRateConId(worker.contractor_id || "");
      const contractor = dbContractors.find((c: any) => c.id === worker.contractor_id);
      if (contractor && contractor.default_labour_rate) {
        setRateVal(contractor.default_labour_rate);
      }
    }
  };

  // Rate calculations
  const handleRateTypeChange = (rateId: string) => {
    setRateId(rateId);
    const r = dbRates.find((rt: any) => rt.id === rateId);
    if (r) {
      setRateVal(r.rate_unit);
      setRateUnitLabel(r.unit?.name || "");
    }
  };

  // Machinery calculations
  useEffect(() => {
    if (activeTab === "machinery" && machBillingType === "hours") {
      const hours = calculateHours(machStart, machClose);
      setMachQty(hours);
    }
  }, [machStart, machClose, machBillingType, activeTab]);

  const handleMachTypeChange = (mId: string) => {
    setMachId(mId);
    const m = dbMachinery.find((mac: any) => mac.id === mId);
    if (m) {
      setMachSupId(m.supplier_id || "");
      setMachRate(m.rate_per_billing_unit ?? "");
      setMachBillingType(m.billing_type);
      setMachUnitLabel(m.billing_type === "hours" ? "Hrs" : "Days");
      if (m.billing_type === "days") {
        setMachQty(1.0); // Default to 1 day
      }
    }
  };

  // Purchase auto-fills
  const handlePurchaseItemChange = (itemId: string) => {
    setPurItemId(itemId);
    const it = dbItems.find((i: any) => i.id === itemId);
    if (it) {
      setPurRate(it.default_rate_unit);
      setPurUnitLabel(it.unit?.name || "");
    }
  };

  // Store Issue auto-fills + Stock validation + latest purchase rate
  const handleStoreItemChange = async (itemId: string) => {
    setIssueItemId(itemId);
    const it = dbItems.find((i: any) => i.id === itemId);
    if (it) {
      setIssueUnitLabel(it.unit?.name || "");
    }

    if (!selectedSiteId || !itemId) return;

    // Fetch Stock Balance live
    setStockLoading(true);
    try {
      // 1. Fetch purchases sum at this site
      const { data: purData } = await supabase.from("site_daily_purchases").select("qty").eq("site_id", selectedSiteId).eq("item_id", itemId);
      const totalPurchased = (purData || []).reduce((sum, p) => sum + Number(p.qty), 0);

      // 2. Fetch inward (received from other sites/factory)
      const { data: inwardData } = await (supabase as any).from("site_daily_inward_log").select("qty").eq("site_id", selectedSiteId).eq("item_id", itemId);
      const totalInward = (inwardData || []).reduce((sum: number, i: any) => sum + Number(i.qty), 0);

      // 3. Fetch issues sum (issued to workers, contractors, or other sites)
      const { data: issData } = await supabase.from("site_daily_store_issues").select("qty").eq("site_id", selectedSiteId).eq("item_id", itemId);
      const totalIssued = (issData || []).reduce((sum, i) => sum + Number(i.qty), 0);
      
      const remainingStock = totalPurchased + totalInward - totalIssued;
      setStockBalance(remainingStock);

      // 4. Fetch latest purchase rate, fallback to item master default rate
      const { data: latestPurch } = await supabase
        .from("site_daily_purchases")
        .select("rate")
        .eq("site_id", selectedSiteId)
        .eq("item_id", itemId)
        .order("date", { ascending: false })
        .limit(1);

      const rateToUse = latestPurch?.[0]?.rate ?? (it?.default_rate_unit || 0);
      setIssueRate(rateToUse);
    } catch (e) {
      console.error("Error calculating stock: ", e);
    } finally {
      setStockLoading(false);
    }
  };

  // MUTATION FOR SAVING REGISTER ENTRY (CREATE & UPDATE)
  const getRegTableName = (tab: string) => {
    switch (tab) {
      case "nmr": return "site_daily_nmr_reports";
      case "rate": return "site_daily_rate_reports";
      case "machinery": return "site_daily_machinery_logs";
      case "purchase": return "site_daily_purchases";
      case "store": return "site_daily_store_issues";
      case "cash": return "site_daily_cash_book";
      case "inward": return "site_daily_inward_log";
      default: return "";
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setCostCentreId(currentProjectCostCentre?.id || "");
    setNmrWorkerId(""); setNmrConId(""); setNmrWork(""); setNmrStart("08:00"); setNmrClose("17:00"); setNmrQty(8); setNmrRate(""); setNmrDesLabel("");
    setRateWorkerId(""); setRateConId(""); setRateId(""); setRateQty(""); setRateVal(""); setRateUnitLabel("");
    setMachSupId(""); setMachId(""); setMachStart("08:00"); setMachClose("17:00"); setMachQty(""); setMachRate(""); setMachUnitLabel(""); setMachBillingType("");
    setPurSupId(""); setPurItemId(""); setPurQty(""); setPurRate(""); setPurPayType("Credit"); setPurPaid(""); setPurDc(""); setPurRemarks(""); setPurUnitLabel("");
    setIssueItemId(""); setIssueToType("worker"); setIssueToId(""); setIssueQty(""); setIssueRate(""); setIssueUnitLabel(""); setStockBalance(null);
    setCashPartyType("contractor"); setCashPartyId(""); setCashHeadId(""); setCashDt(""); setCashCr(""); setCashVoucher(""); setCashRemarks("");
    setInwardFromSiteId(""); setInwardItemId(""); setInwardQty(""); setInwardRate(""); setInwardUnitLabel(""); setInwardReceivedBy(""); setInwardVehicleNo(""); setInwardDriverName(""); setInwardDcNo(""); setInwardRemarks("");
    setNmrWoId(""); setNmrWoLineId(""); setNmrWoRemaining(null); setNmrWoUom("");
    setRateWoId(""); setRateWoLineId(""); setRateWoRemaining(null); setRateWoUom("");
    setMachWoId(""); setMachWoLineId(""); setMachWoRemaining(null);
    setPurWoId(""); setPurWoLineId(""); setPurWoRemaining(null); setPurWoUom("");
    setEntryDate(new Date().toISOString().split("T")[0]);
  };

  const saveRegMutation = useMutation({
    mutationFn: async (payload: any) => {
      const table = getRegTableName(activeTab);
      if (editingId) {
        const { error } = await supabase.from(table as any).update(payload).eq("id", editingId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from(table as any).insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["site_daily_registers", selectedSiteId] });
      qc.invalidateQueries({ queryKey: ["site_item_stocks", selectedSiteId] });
      qc.invalidateQueries({ queryKey: ["active_work_orders_all"] });
      toast.success(editingId ? "Log entry updated" : "Log entry added successfully");
      setIsOpen(false);
      resetForm();
    },
    onError: (e: any) => {
      toast.error("Error saving: " + e.message);
    }
  });

  const deleteRegMutation = useMutation({
    mutationFn: async (id: string) => {
      const table = getRegTableName(activeTab);
      const { error } = await supabase.from(table as any).delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["site_daily_registers", selectedSiteId] });
      qc.invalidateQueries({ queryKey: ["site_item_stocks", selectedSiteId] });
      qc.invalidateQueries({ queryKey: ["active_work_orders_all"] });
      toast.success("Log entry deleted");
    },
    onError: (e: any) => {
      toast.error(e.message);
    }
  });

  const handleSaveTransaction = async () => {
    if (!selectedSiteId) { toast.error("Please select a Site first"); return; }
    if (!selectedProjectId) { toast.error("Please select a Project first"); return; }
    
    let effectiveCostCentreId = costCentreId || currentProjectCostCentre?.id;
    if (!effectiveCostCentreId && selectedProjectId) {
      const proj = dbProjects.find((p: any) => p.id === selectedProjectId);
      if (proj) {
        const ccName = proj.site_costcentre || `${proj.project_code ? proj.project_code + " - " : ""}${proj.project_name}`;
        try {
          const { data: createdCC } = await (supabase as any).from("cost_centre_master").insert({
            cost_centre: ccName,
            cost_centre_id: proj.project_code || "CC-" + Date.now().toString().slice(-4),
            project_id: proj.id,
            type: "Site",
            status: "Active"
          }).select("id").maybeSingle();
          if (createdCC?.id) {
            effectiveCostCentreId = createdCC.id;
            setCostCentreId(createdCC.id);
            qc.invalidateQueries({ queryKey: ["active_cost_centres"] });
          }
        } catch (err) {
          console.warn("Could not auto-create cost centre:", err);
        }
      }
    }

    let payload: any = { site_id: selectedSiteId, date: entryDate };
    if (activeTab !== "stockledger" && activeTab !== "store" && activeTab !== "inward") {
      if (effectiveCostCentreId) {
        payload.cost_centre_id = effectiveCostCentreId;
      }
    }

    if (activeTab === "nmr") {
      if (!nmrWorkerId || !nmrConId || nmrQty <= 0 || nmrRate === "") { toast.error("NMR fields must be valid"); return; }
      if (!nmrWoId || !nmrWoLineId) { toast.error("A Work Order and line item is required before adding an NMR entry"); return; }
      if (nmrWoRemaining !== null && nmrQty > nmrWoRemaining) {
        toast.error(`Cannot exceed Work Order remaining balance (${nmrWoRemaining} ${nmrWoUom || "Hrs"})`); return;
      }
      payload = { ...payload, worker_id: nmrWorkerId, contractor_id: nmrConId, type_of_work: nmrWork, start_time: nmrStart, close_time: nmrClose, qty: nmrQty, rate: Number(nmrRate), wo_id: nmrWoId || null, wo_line_id: nmrWoLineId || null };
    } else if (activeTab === "rate") {
      if (!rateConId || !rateQty || rateVal === "") { toast.error("Rate fields must be valid"); return; }
      if (!rateWoId || !rateWoLineId) { toast.error("A Work Order and line item is required before adding a Rate entry"); return; }
      if (rateWoRemaining !== null && Number(rateQty) > rateWoRemaining) {
        toast.error(`Cannot exceed Work Order remaining balance (${rateWoRemaining} ${rateWoUom})`); return;
      }
      payload = { ...payload, rate_id: rateId || null, contractor_id: rateConId, qty: Number(rateQty), rate: Number(rateVal), wo_id: rateWoId || null, wo_line_id: rateWoLineId || null, worker_id: rateWorkerId || null };
    } else if (activeTab === "machinery") {
      if (!machId || !machSupId || !machQty || machRate === "") { toast.error("Machinery fields must be valid"); return; }
      if (!machWoId || !machWoLineId) { toast.error("A Service Order and line item is required before adding a Machinery entry"); return; }
      if (machWoRemaining !== null && Number(machQty) > machWoRemaining) {
        toast.error(`Cannot exceed Work Order remaining balance (${machWoRemaining})`); return;
      }
      payload = { ...payload, machinery_id: machId, machinery_supplier_id: machSupId, start_time: machStart, close_time: machClose, qty: Number(machQty), rate: Number(machRate), wo_id: machWoId || null, wo_line_id: machWoLineId || null };
    } else if (activeTab === "purchase") {
      if (!purItemId || !purSupId || !purQty || purRate === "" || purPaid === "") { toast.error("Purchase fields must be valid"); return; }
      const totalAmount = Number(purQty) * Number(purRate);
      if (totalAmount >= 10000) {
        if (!purWoId || !purWoLineId) {
          toast.error("Purchase Order and line item are required for purchases of ₹10,000 or more");
          return;
        }
      }
      payload = { ...payload, item_id: purItemId, supplier_id: purSupId, qty: Number(purQty), rate: Number(purRate), payment_type: purPayType, amount_paid: Number(purPaid), dc_details: purDc, remarks: purRemarks, wo_id: purWoId || null, wo_line_id: purWoLineId || null };
    } else if (activeTab === "store") {
      if (!issueItemId || !issueQty || issueRate === "" || !issueToId) { toast.error("Issue fields must be valid"); return; }
      // Validate stock
      if (stockBalance !== null && Number(issueQty) > stockBalance) {
        if (!confirm(`Warning: Issued quantity (${issueQty}) exceeds available stock (${stockBalance} units). Do you still want to proceed?`)) {
          return;
        }
      }
      payload = { ...payload, item_id: issueItemId, qty: Number(issueQty), rate: Number(issueRate) };
      if (issueToType === "worker") payload.issued_to_worker_id = issueToId;
      else if (issueToType === "contractor") payload.issued_to_contractor_id = issueToId;
      else if (issueToType === "site") payload.issued_to_site_id = issueToId;
    } else if (activeTab === "cash") {
      if (!cashHeadId || (cashDt === "" && cashCr === "")) { toast.error("Please enter a valid accounting head and debit/credit amount"); return; }
      payload = { ...payload, accounting_head_id: cashHeadId, amount_dt: Number(cashDt || 0), amount_cr: Number(cashCr || 0), voucher_no: cashVoucher, remarks: cashRemarks };
      if (cashPartyType === "contractor" && cashPartyId) payload.contractor_id = cashPartyId;
      if (cashPartyType === "supplier" && cashPartyId) payload.supplier_id = cashPartyId;
      if (cashPartyType === "internal" && cashPartyId) payload.internal_party_ref = cashPartyId;
    } else if (activeTab === "inward") {
      if (!inwardFromSiteId || !inwardItemId || inwardQty === "" || Number(inwardQty) <= 0) { toast.error("Please fill Source Site, Item, and Quantity"); return; }
      payload = {
        ...payload,
        from_site_id: inwardFromSiteId,
        item_id: inwardItemId,
        qty: Number(inwardQty),
        rate: Number(inwardRate || 0),
        received_by: inwardReceivedBy || null,
        vehicle_no: inwardVehicleNo || null,
        driver_name: inwardDriverName || null,
        dc_no: inwardDcNo || null,
        remarks: inwardRemarks || null,
      };
    }

    saveRegMutation.mutate(payload);
  };

  const handleEditTransaction = (row: any) => {
    setEditingId(row.id);
    setCostCentreId(row.cost_centre_id || currentProjectCostCentre?.id || "");
    if (row.date) {
      setEntryDate(row.date);
    }
    if (activeTab === "nmr") {
      setNmrWorkerId(row.worker_id || ""); setNmrConId(row.contractor_id || ""); setNmrWork(row.type_of_work || "");
      setNmrStart(row.start_time.slice(0, 5)); setNmrClose(row.close_time.slice(0, 5)); setNmrQty(row.qty); setNmrRate(row.rate);
      setNmrDesLabel(row.worker?.designation?.name || "");
      setNmrWoId(row.wo_id || "");
      setNmrWoLineId(row.wo_line_id || "");
      if (row.wo_line_id && dbWorkOrders.length > 0) {
        const wo = dbWorkOrders.find((w: any) => w.id === row.wo_id);
        const line = wo?.lines?.find((l: any) => l.id === row.wo_line_id);
        if (line) {
          setNmrWoRemaining(line.remaining_qty);
          setNmrWoUom(line.uom || "Hrs");
        }
      }
    } else if (activeTab === "rate") {
      setRateWorkerId(row.worker_id || "");
      setRateConId(row.contractor_id || ""); setRateId(row.rate_id || ""); setRateQty(row.qty); setRateVal(row.rate);
      setRateUnitLabel(row.work?.unit?.name || "");
      setRateWoId(row.wo_id || "");
      setRateWoLineId(row.wo_line_id || "");
      if (row.wo_line_id && dbWorkOrders.length > 0) {
        const wo = dbWorkOrders.find((w: any) => w.id === row.wo_id);
        const line = wo?.lines?.find((l: any) => l.id === row.wo_line_id);
        if (line) {
          setRateWoRemaining(line.remaining_qty);
          setRateWoUom(line.uom || "");
        }
      }
    } else if (activeTab === "machinery") {
      setMachSupId(row.machinery_supplier_id || ""); setMachId(row.machinery_id || "");
      setMachStart(row.start_time.slice(0, 5)); setMachClose(row.close_time.slice(0, 5)); setMachQty(row.qty); setMachRate(row.rate);
      setMachBillingType(row.machine?.billing_type || "hours");
      setMachUnitLabel(row.machine?.billing_type === "hours" ? "Hrs" : "Days");
      setMachWoId(row.wo_id || "");
      setMachWoLineId(row.wo_line_id || "");
      if (row.wo_line_id && dbWorkOrders.length > 0) {
        const wo = dbWorkOrders.find((w: any) => w.id === row.wo_id);
        const line = wo?.lines?.find((l: any) => l.id === row.wo_line_id);
        if (line) {
          setMachWoRemaining(line.remaining_qty);
        }
      }
    } else if (activeTab === "purchase") {
      setPurSupId(row.supplier_id || ""); setPurItemId(row.item_id || ""); setPurQty(row.qty); setPurRate(row.rate);
      setPurPayType(row.payment_type); setPurPaid(row.amount_paid); setPurDc(row.dc_details || ""); setPurRemarks(row.remarks || "");
      setPurUnitLabel(row.item?.unit?.name || "");
      setPurWoId(row.wo_id || "");
      setPurWoLineId(row.wo_line_id || "");
      if (row.wo_line_id && dbWorkOrders.length > 0) {
        const wo = dbWorkOrders.find((w: any) => w.id === row.wo_id);
        const line = wo?.lines?.find((l: any) => l.id === row.wo_line_id);
        if (line) {
          setPurWoRemaining(line.remaining_qty);
          setPurWoUom(line.uom || "");
        }
      }
    } else if (activeTab === "store") {
      setIssueItemId(row.item_id || ""); setIssueQty(row.qty); setIssueRate(row.rate);
      setIssueUnitLabel(row.item?.unit?.name || "");
      if (row.issued_to_worker_id) { setIssueToType("worker"); setIssueToId(row.issued_to_worker_id); }
      else if (row.issued_to_contractor_id) { setIssueToType("contractor"); setIssueToId(row.issued_to_contractor_id); }
      else if (row.issued_to_site_id) { setIssueToType("site"); setIssueToId(row.issued_to_site_id); }
    } else if (activeTab === "cash") {
      setCashHeadId(row.accounting_head_id || ""); setCashDt(row.amount_dt); setCashCr(row.amount_cr);
      setCashVoucher(row.voucher_no || ""); setCashRemarks(row.remarks || "");
      if (row.contractor_id) { setCashPartyType("contractor"); setCashPartyId(row.contractor_id); }
      else if (row.supplier_id) { setCashPartyType("supplier"); setCashPartyId(row.supplier_id); }
      else if (row.internal_party_ref) { setCashPartyType("internal"); setCashPartyId(row.internal_party_ref); }
    } else if (activeTab === "inward") {
      setInwardFromSiteId(row.from_site_id || "");
      setInwardItemId(row.item_id || "");
      setInwardQty(row.qty);
      setInwardRate(row.rate);
      setInwardUnitLabel(row.item?.unit?.name || "");
      setInwardReceivedBy(row.received_by || "");
      setInwardVehicleNo(row.vehicle_no || "");
      setInwardDriverName(row.driver_name || "");
      setInwardDcNo(row.dc_no || "");
      setInwardRemarks(row.remarks || "");
    }
    setIsOpen(true);
  };

  // INLINE QUICK ADD MUTATION
  const saveQuickAdd = useMutation({
    mutationFn: async () => {
      let query: any;
      let payload: any = { name: quickAddName };
      if (quickAddType === "contractor") {
        const payloadContractor = {
          code: `CON-${Date.now().toString().slice(-6)}`,
          company_name: quickAddName,
          contractor_name: quickAddName,
          status: "Active"
        };
        query = (supabase as any).from("subcontractor_master").insert(payloadContractor);
      } else if (quickAddType === "designation") {
        query = supabase.from("site_daily_designations").insert(payload);
      } else if (quickAddType === "worker") {
        payload = { worker_name: quickAddName, contractor_id: quickAddParentId, designation_id: quickAddCategory, rate_8hrs: Number(quickAddRate || 0) };
        query = supabase.from("site_daily_nmr_labour").insert(payload);
      } else if (quickAddType === "unit") {
        query = supabase.from("site_daily_units").insert(payload);
      } else if (quickAddType === "supplier") {
        query = supabase.from("site_daily_suppliers").insert(payload);
      } else if (quickAddType === "item") {
        payload = { item_name: quickAddName, unit_id: quickAddParentId, category: quickAddCategory, default_rate_unit: Number(quickAddRate || 0) };
        query = supabase.from("site_daily_items").insert(payload);
      } else if (quickAddType === "head") {
        query = supabase.from("site_daily_accounting_heads").insert(payload);
      }

      const { error } = await query;
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Master added successfully");
      // Invalidate queries to reload dropdown options
      qc.invalidateQueries({ queryKey: ["active_contractors"] });
      qc.invalidateQueries({ queryKey: ["active_workers"] });
      qc.invalidateQueries({ queryKey: ["active_rates"] });
      qc.invalidateQueries({ queryKey: ["active_machinery"] });
      qc.invalidateQueries({ queryKey: ["active_suppliers"] });
      qc.invalidateQueries({ queryKey: ["active_items"] });
      qc.invalidateQueries({ queryKey: ["active_heads"] });
      qc.invalidateQueries({ queryKey: ["active_designations"] });
      qc.invalidateQueries({ queryKey: ["active_units"] });
      
      setQuickAddType(null);
      setQuickAddName(""); setQuickAddParentId(""); setQuickAddCategory("Consumable"); setQuickAddRate("");
    },
    onError: (e: any) => {
      toast.error(e.message);
    }
  });

  const clearDailyEntries = async () => {
    if (!confirm("Are you sure you want to delete ALL daily costing entries? This cannot be undone.")) return;
    try {
      const results = await Promise.all([
        supabase.from("site_daily_nmr_reports").delete().neq("id", "00000000-0000-0000-0000-000000000000"),
        supabase.from("site_daily_rate_reports").delete().neq("id", "00000000-0000-0000-0000-000000000000"),
        supabase.from("site_daily_machinery_logs").delete().neq("id", "00000000-0000-0000-0000-000000000000"),
        supabase.from("site_daily_purchases").delete().neq("id", "00000000-0000-0000-0000-000000000000"),
        supabase.from("site_daily_store_issues").delete().neq("id", "00000000-0000-0000-0000-000000000000"),
        supabase.from("site_daily_cash_book").delete().neq("id", "00000000-0000-0000-0000-000000000000"),
        (supabase as any).from("site_daily_inward_log").delete().neq("id", "00000000-0000-0000-0000-000000000000"),
      ]);
      const hasError = results.some(r => r.error);
      if (hasError) {
        const firstErr = results.find(r => r.error)?.error;
        toast.error("Failed to clear some tables: " + firstErr?.message);
      } else {
        toast.success("All daily costing entries cleared successfully!");
        qc.invalidateQueries({ queryKey: ["site_daily_registers"] });
        qc.invalidateQueries({ queryKey: ["site_stock_ledger"] });
        qc.invalidateQueries({ queryKey: ["site_item_stocks"] });
      }
    } catch (e: any) {
      toast.error("Failed to clear entries: " + e.message);
    }
  };

  return (
    <div className="flex flex-col min-h-screen">
      <PageHeader title="Daily Entry Registers" actions={<></>} />
      {/* Parameters Top Selection Bar */}
      <div className="p-6 pb-2">
        <div className="bg-card border border-border p-4 rounded-sm flex flex-col sm:flex-row gap-4 items-center justify-between shadow-sm">
          <div className="flex flex-wrap gap-4 items-center w-full sm:w-auto">
             <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Select Project</label>
              <Select value={selectedProjectId} onValueChange={setSelectedProjectId}>
                <SelectTrigger className="w-56 h-9 font-medium text-[13px]">
                  <SelectValue placeholder="Select Project" />
                </SelectTrigger>
                <SelectContent>
                  {dbProjects.map((p: any) => (
                    <SelectItem key={p.id} value={p.id}>{p.project_code} - {p.project_name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono block">Select Date</label>
              <div className="flex gap-2 items-center">
                <Input
                  type="date"
                  className="h-9 w-40 font-medium text-[13px]"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                />
                {selectedDate && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-9 text-xs font-semibold uppercase tracking-wider text-muted-foreground px-2 hover:bg-muted"
                    onClick={() => setSelectedDate("")}
                  >
                    Clear
                  </Button>
                )}
              </div>
            </div>
          </div>
          <div className="w-full sm:w-auto text-right">
            <div className="flex gap-2 justify-end">
              <Button
                variant="destructive"
                className="h-9 gap-1.5 font-medium text-xs uppercase tracking-wider px-4"
                onClick={clearDailyEntries}
              >
                Clear All Data
              </Button>
              {activeTab !== "cash" && activeTab !== "stockledger" && (
                <Button
                  className="h-9 gap-1.5 bg-primary text-primary-foreground font-medium text-xs uppercase tracking-wider px-4"
                  disabled={!selectedSiteId}
                  onClick={() => { resetForm(); setIsOpen(true); }}
                >
                  <Plus className="h-4 w-4" /> {activeTab === "inward" ? "Add Inward Entry" : "Add Register Log"}
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Registers Panel */}
      <div className="p-6 pt-2">
        {allowedSites.length === 0 ? (
          <div className="bg-yellow-50 dark:bg-yellow-950/300/10 border border-yellow-500/20 rounded-md p-8 text-center text-yellow-600 dark:text-yellow-500 max-w-lg mx-auto mt-8">
            <AlertCircle className="h-8 w-8 mx-auto mb-3" />
            <h3 className="font-bold text-base mb-1">No Sites Assigned</h3>
            <p className="text-sm">You are logged in with the Site Engineer role, but do not have any sites assigned yet. Please contact an Admin to assign sites to your user account.</p>
          </div>
        ) : (
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-4">
            <TabsList className="bg-muted/60 p-1 border border-border/80 rounded-md grid grid-cols-8 text-center max-w-6xl">
              <TabsTrigger className="text-xs md:text-sm h-8" value="nmr">NMR Shift Log</TabsTrigger>
              <TabsTrigger className="text-xs md:text-sm h-8" value="rate">Rate Shift Log</TabsTrigger>
              <TabsTrigger className="text-xs md:text-sm h-8" value="machinery">Machinery Log</TabsTrigger>
              <TabsTrigger className="text-xs md:text-sm h-8" value="purchase">Purchase Register</TabsTrigger>
              <TabsTrigger className="text-xs md:text-sm h-8" value="store">Issue Register</TabsTrigger>
              <TabsTrigger className="text-xs md:text-sm h-8" value="cash">Cash Log</TabsTrigger>
              <TabsTrigger className="text-xs md:text-sm h-8" value="inward">Inward Register</TabsTrigger>
              <TabsTrigger className="text-xs md:text-sm h-8" value="stockledger">Store</TabsTrigger>
            </TabsList>

            <TabsContent value={activeTab} className="mt-2">
              <div className="bg-card border border-border rounded-sm overflow-hidden shadow-sm">
                <div className="p-4 border-b border-border bg-muted/10 flex justify-between items-center">
                  <div className="text-[13px] font-semibold text-muted-foreground capitalize flex items-center gap-2">
                    <span className="text-primary font-bold">
                      {dbProjects.find((p: any) => p.id === selectedProjectId)?.project_name || allSites.find((s: any)=>s.id===selectedSiteId)?.name}
                    </span>
                    <span>·</span>
                    <span>{selectedDate ? new Date(selectedDate).toLocaleDateString("en-IN", { dateStyle: "medium" }) : "All Dates"}</span>
                    <span>·</span>
                    <span className="text-xs bg-muted border border-border px-2 py-0.5 rounded text-foreground">{activeTab} Log</span>
                  </div>
                </div>

                <div className="overflow-x-auto min-h-[300px]">
                  {activeTab !== "stockledger" && (
                    registersLoading ? (
                      <div className="flex flex-col items-center justify-center py-20 text-muted-foreground text-sm">
                        <RefreshCw className="h-6 w-6 animate-spin mb-2" />
                        Loading logs…
                      </div>
                    ) : registers.length === 0 ? (
                      <div className="text-center py-20 text-muted-foreground text-sm italic">
                        No logs entered for this day. Click "Add Register Log" to record site costs.
                      </div>
                    ) : (
                      <table className="w-full text-[13px] text-left border border-zinc-200">
                        {/* NMR HEAD */}
                        {activeTab === "nmr" && (
                          <>
                            <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-700 font-bold uppercase tracking-wider text-[9px]">
                              <tr>
                                <th className="px-4 py-3 border-r border-zinc-200 w-36">Date</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Worker</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Contractor</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Designation</th>
                                <th className="px-4 py-3 border-r border-zinc-200 text-right">Hours</th>
                                <th className="px-4 py-3 border-r border-zinc-200 text-right">Rate / Hr</th>
                                <th className="px-4 py-3 border-r border-zinc-200 text-right text-zinc-950 font-extrabold bg-zinc-50/40">Total Amount</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Work Type</th>
                                <th className="px-4 py-3 w-[100px] text-center">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-200 font-mono text-[12px] text-zinc-800">
                              {registers.map((row: any) => (
                                <tr key={row.id} className="hover:bg-zinc-50 transition-colors">
                                  <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900 border-r border-zinc-200">{formatAccountsDate(row.date)}</td>
                                  <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900 border-r border-zinc-200">{row.worker?.worker_name}</td>
                                  <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-600">{row.contractor?.company_name || row.contractor?.contractor_name || "-"}</td>
                                  <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-600">{row.worker?.designation?.name || "-"}</td>
                                  <td className="px-4 py-2.5 text-right border-r border-zinc-200">{row.qty} hrs</td>
                                  <td className="px-4 py-2.5 text-right border-r border-zinc-200">₹ {Number(row.rate || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                                  <td className="px-4 py-2.5 text-right border-r border-zinc-200 font-bold text-zinc-900 bg-zinc-50/40">₹ {Number(row.amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                                  <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-600">{row.type_of_work || "-"}</td>
                                  <td className="px-4 py-1.5 flex gap-1 justify-center">
                                    <Button size="icon" variant="ghost" className="h-7 w-7 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40" onClick={() => handleEditTransaction(row)}><Pencil className="h-3.5 w-3.5" /></Button>
                                    <Button size="icon" variant="ghost" className="h-7 w-7 text-red-600 dark:text-red-400 hover:bg-red-50 dark:bg-red-950/30" onClick={() => { if(confirm("Delete this log?")) deleteRegMutation.mutate(row.id); }}><Trash2 className="h-3.5 w-3.5" /></Button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                            {registers.length > 0 && (
                              <tfoot className="bg-zinc-50/50 border-t border-zinc-200 text-xs font-bold text-zinc-900 font-sans">
                                <tr>
                                  <td colSpan={6} className="px-4 py-2.5 text-right border-r border-zinc-200">Daily Total</td>
                                  <td className="px-4 py-2.5 text-right font-mono border-r border-zinc-200 bg-zinc-50 font-bold">
                                    ₹ {registers.reduce((s: number, r: any) => s + (Number(r.amount) || 0), 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </td>
                                  <td colSpan={2} />
                                </tr>
                              </tfoot>
                            )}
                          </>
                        )}

                        {/* RATE HEAD */}
                        {activeTab === "rate" && (
                          <>
                            <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-700 font-bold uppercase tracking-wider text-[9px]">
                              <tr>
                                <th className="px-4 py-3 border-r border-zinc-200 w-36">Date</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Worker</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Work Type</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Contractor</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Unit</th>
                                <th className="px-4 py-3 border-r border-zinc-200 text-right">Qty</th>
                                <th className="px-4 py-3 border-r border-zinc-200 text-right">Rate / Unit</th>
                                <th className="px-4 py-3 border-r border-zinc-200 text-right text-zinc-950 font-extrabold bg-zinc-50/40">Amount</th>
                                <th className="px-4 py-3 w-[100px] text-center">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-200 font-mono text-[12px] text-zinc-800">
                              {registers.map((row: any) => (
                                <tr key={row.id} className="hover:bg-zinc-50 transition-colors">
                                  <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900 border-r border-zinc-200">{formatAccountsDate(row.date)}</td>
                                  <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900 border-r border-zinc-200">{row.worker?.worker_name || "-"}</td>
                                  <td className="px-4 py-2.5 font-sans font-semibold border-r border-zinc-200 text-zinc-900">{row.work?.type_of_work || row.wo_line?.work_type_name || "-"}</td>
                                  <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-600">{row.contractor?.company_name || row.contractor?.contractor_name || "-"}</td>
                                  <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-600">{row.work?.unit?.name || row.wo_line?.uom || "-"}</td>
                                  <td className="px-4 py-2.5 text-right border-r border-zinc-200">{row.qty}</td>
                                  <td className="px-4 py-2.5 text-right border-r border-zinc-200">₹ {Number(row.rate || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                                  <td className="px-4 py-2.5 text-right border-r border-zinc-200 font-bold text-zinc-900 bg-zinc-50/40">₹ {Number(row.amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                                  <td className="px-4 py-1.5 flex gap-1 justify-center">
                                    <Button size="icon" variant="ghost" className="h-7 w-7 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40" onClick={() => handleEditTransaction(row)}><Pencil className="h-3.5 w-3.5" /></Button>
                                    <Button size="icon" variant="ghost" className="h-7 w-7 text-red-600 dark:text-red-400 hover:bg-red-50 dark:bg-red-950/30" onClick={() => { if(confirm("Delete this log?")) deleteRegMutation.mutate(row.id); }}><Trash2 className="h-3.5 w-3.5" /></Button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                            {registers.length > 0 && (
                              <tfoot className="bg-zinc-50/50 border-t border-zinc-200 text-xs font-bold text-zinc-900 font-sans">
                                <tr>
                                  <td colSpan={7} className="px-4 py-2.5 text-right border-r border-zinc-200">Daily Total</td>
                                  <td className="px-4 py-2.5 text-right font-mono border-r border-zinc-200 bg-zinc-50 font-bold">
                                    ₹ {registers.reduce((s: number, r: any) => s + (Number(r.amount) || 0), 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </td>
                                  <td colSpan={1} />
                                </tr>
                              </tfoot>
                            )}
                          </>
                        )}

                        {/* MACHINERY HEAD */}
                        {activeTab === "machinery" && (
                          <>
                            <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-700 font-bold uppercase tracking-wider text-[9px]">
                              <tr>
                                <th className="px-4 py-3 border-r border-zinc-200 w-36">Date</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Machinery Type</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Supplier</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Timings</th>
                                <th className="px-4 py-3 border-r border-zinc-200 text-right">Billable Qty</th>
                                <th className="px-4 py-3 border-r border-zinc-200 text-right">Rate / Unit</th>
                                <th className="px-4 py-3 border-r border-zinc-200 text-right text-zinc-950 font-extrabold bg-zinc-50/40">Amount</th>
                                <th className="px-4 py-3 w-[100px] text-center">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-200 font-mono text-[12px] text-zinc-800">
                              {registers.map((row: any) => (
                                <tr key={row.id} className="hover:bg-zinc-50 transition-colors">
                                  <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900 border-r border-zinc-200">{formatAccountsDate(row.date)}</td>
                                  <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900 border-r border-zinc-200">{row.machine?.machinery_type}</td>
                                  <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-600">{row.supplier?.company_name || row.supplier?.contractor_name || "-"}</td>
                                  <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-600">{row.start_time.slice(0, 5)} - {row.close_time.slice(0, 5)}</td>
                                  <td className="px-4 py-2.5 text-right border-r border-zinc-200">{row.qty} units</td>
                                  <td className="px-4 py-2.5 text-right border-r border-zinc-200">₹ {Number(row.rate || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                                  <td className="px-4 py-2.5 text-right border-r border-zinc-200 font-bold text-zinc-900 bg-zinc-50/40">₹ {Number(row.amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                                  <td className="px-4 py-1.5 flex gap-1 justify-center">
                                    <Button size="icon" variant="ghost" className="h-7 w-7 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40" onClick={() => handleEditTransaction(row)}><Pencil className="h-3.5 w-3.5" /></Button>
                                    <Button size="icon" variant="ghost" className="h-7 w-7 text-red-600 dark:text-red-400 hover:bg-red-50 dark:bg-red-950/30" onClick={() => { if(confirm("Delete this log?")) deleteRegMutation.mutate(row.id); }}><Trash2 className="h-3.5 w-3.5" /></Button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                            {registers.length > 0 && (
                              <tfoot className="bg-zinc-50/50 border-t border-zinc-200 text-xs font-bold text-zinc-900 font-sans">
                                <tr>
                                  <td colSpan={6} className="px-4 py-2.5 text-right border-r border-zinc-200">Daily Total</td>
                                  <td className="px-4 py-2.5 text-right font-mono border-r border-zinc-200 bg-zinc-50 font-bold">
                                    ₹ {registers.reduce((s: number, r: any) => s + (Number(r.amount) || 0), 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </td>
                                  <td colSpan={1} />
                                </tr>
                              </tfoot>
                            )}
                          </>
                        )}

                        {/* PURCHASE HEAD */}
                        {activeTab === "purchase" && (
                          <>
                            <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-700 font-bold uppercase tracking-wider text-[9px]">
                              <tr>
                                <th className="px-4 py-3 border-r border-zinc-200 w-36">Date</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Item</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Supplier</th>
                                <th className="px-4 py-3 border-r border-zinc-200 text-right">Qty / UOM</th>
                                <th className="px-4 py-3 border-r border-zinc-200 text-right">Rate</th>
                                <th className="px-4 py-3 border-r border-zinc-200 text-right text-zinc-950 font-extrabold bg-zinc-50/40">Total Amount</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Type</th>
                                <th className="px-4 py-3 border-r border-zinc-200 text-right text-green-700 dark:text-green-400">Paid</th>
                                <th className="px-4 py-3 border-r border-zinc-200 text-right text-red-700 dark:text-red-400 font-bold">Balance</th>
                                <th className="px-4 py-3 border-r border-zinc-200">DC / Details</th>
                                <th className="px-4 py-3 w-[100px] text-center">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-200 font-mono text-[12px] text-zinc-800">
                              {registers.map((row: any) => (
                                <tr key={row.id} className="hover:bg-zinc-50 transition-colors">
                                  <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900 border-r border-zinc-200">{formatAccountsDate(row.date)}</td>
                                  <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900 border-r border-zinc-200">{row.item?.item_name}</td>
                                  <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-600">{row.supplier?.name || "-"}</td>
                                  <td className="px-4 py-2.5 text-right border-r border-zinc-200 font-mono">{row.qty} {row.item?.unit?.name}</td>
                                  <td className="px-4 py-2.5 text-right border-r border-zinc-200">₹ {Number(row.rate || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                                  <td className="px-4 py-2.5 text-right border-r border-zinc-200 font-bold text-zinc-900 bg-zinc-50/40">₹ {Number(row.amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                                  <td className="px-4 py-2.5 font-sans border-r border-zinc-200">
                                    <Badge variant={row.payment_type === "Cash" ? "default" : "secondary"}>{row.payment_type}</Badge>
                                  </td>
                                  <td className="px-4 py-2.5 text-right border-r border-zinc-200 text-green-700 dark:text-green-400 font-semibold">₹ {Number(row.amount_paid || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                                  <td className="px-4 py-2.5 text-right border-r border-zinc-200 text-red-700 dark:text-red-400 font-bold">₹ {Number(row.balance_to_pay || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                                  <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-600">{row.dc_details || "-"}</td>
                                  <td className="px-4 py-1.5 flex gap-1 justify-center">
                                    <Button size="icon" variant="ghost" className="h-7 w-7 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40" onClick={() => handleEditTransaction(row)}><Pencil className="h-3.5 w-3.5" /></Button>
                                    <Button size="icon" variant="ghost" className="h-7 w-7 text-red-600 dark:text-red-400 hover:bg-red-50 dark:bg-red-950/30" onClick={() => { if(confirm("Delete this log?")) deleteRegMutation.mutate(row.id); }}><Trash2 className="h-3.5 w-3.5" /></Button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                            {registers.length > 0 && (
                              <tfoot className="bg-zinc-50/50 border-t border-zinc-200 text-xs font-bold text-zinc-900 font-sans">
                                <tr>
                                  <td colSpan={5} className="px-4 py-2.5 text-right border-r border-zinc-200">Daily Total</td>
                                  <td className="px-4 py-2.5 text-right font-mono border-r border-zinc-200 bg-zinc-50 font-bold text-primary">
                                    ₹ {registers.reduce((s: number, r: any) => s + (Number(r.amount) || 0), 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </td>
                                  <td colSpan={1} className="border-r border-zinc-200" />
                                  <td className="px-4 py-2.5 text-right font-mono border-r border-zinc-200 bg-zinc-50 font-bold text-green-700 dark:text-green-400">
                                    ₹ {registers.reduce((s: number, r: any) => s + (Number(r.amount_paid) || 0), 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </td>
                                  <td className="px-4 py-2.5 text-right font-mono border-r border-zinc-200 bg-zinc-50 font-bold text-red-700 dark:text-red-400">
                                    ₹ {registers.reduce((s: number, r: any) => s + (Number(r.balance_to_pay) || 0), 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </td>
                                  <td colSpan={2} />
                                </tr>
                              </tfoot>
                            )}
                          </>
                        )}

                        {/* STORE ISSUE HEAD */}
                        {activeTab === "store" && (
                          <>
                            <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-700 font-bold uppercase tracking-wider text-[9px]">
                              <tr>
                                <th className="px-4 py-3 border-r border-zinc-200 w-36">Date</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Item</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Issued To</th>
                                <th className="px-4 py-3 border-r border-zinc-200 text-right">Qty</th>
                                <th className="px-4 py-3 border-r border-zinc-200 text-right">Rate</th>
                                <th className="px-4 py-3 border-r border-zinc-200 text-right text-zinc-950 font-extrabold bg-zinc-50/40">Amount</th>
                                <th className="px-4 py-3 w-[100px] text-center">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-200 font-mono text-[12px] text-zinc-800">
                              {registers.map((row: any) => {
                                let issueToLabel = "Unknown";
                                if (row.issued_to_worker_id) issueToLabel = `Worker: ${row.worker?.worker_name}`;
                                else if (row.issued_to_contractor_id) issueToLabel = `Contractor: ${row.contractor?.company_name || row.contractor?.contractor_name}`;
                                else if (row.issued_to_site_id) issueToLabel = `Site: ${row.issue_site?.name}`;
                                return (
                                  <tr key={row.id} className="hover:bg-zinc-50 transition-colors">
                                    <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900 border-r border-zinc-200">{formatAccountsDate(row.date)}</td>
                                    <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900 border-r border-zinc-200">{row.item?.item_name}</td>
                                    <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-600">{issueToLabel}</td>
                                    <td className="px-4 py-2.5 text-right border-r border-zinc-200">{row.qty} {row.item?.unit?.name}</td>
                                    <td className="px-4 py-2.5 text-right border-r border-zinc-200">₹ {Number(row.rate || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                                    <td className="px-4 py-2.5 text-right border-r border-zinc-200 font-bold text-zinc-900 bg-zinc-50/40">₹ {Number(row.amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                                    <td className="px-4 py-1.5 flex gap-1 justify-center">
                                      <Button size="icon" variant="ghost" className="h-7 w-7 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40" onClick={() => handleEditTransaction(row)}><Pencil className="h-3.5 w-3.5" /></Button>
                                      <Button size="icon" variant="ghost" className="h-7 w-7 text-red-600 dark:text-red-400 hover:bg-red-50 dark:bg-red-950/30" onClick={() => { if(confirm("Delete this log?")) deleteRegMutation.mutate(row.id); }}><Trash2 className="h-3.5 w-3.5" /></Button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                            {registers.length > 0 && (
                              <tfoot className="bg-zinc-50/50 border-t border-zinc-200 text-xs font-bold text-zinc-900 font-sans">
                                <tr>
                                  <td colSpan={5} className="px-4 py-2.5 text-right border-r border-zinc-200">Daily Total</td>
                                  <td className="px-4 py-2.5 text-right font-mono border-r border-zinc-200 bg-zinc-50 font-bold">
                                    ₹ {registers.reduce((s: number, r: any) => s + (Number(r.amount) || 0), 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </td>
                                  <td colSpan={1} />
                                </tr>
                              </tfoot>
                            )}
                          </>
                        )}

                        {/* CASH LOG — SPENDS ONLY VIEW */}
                        {activeTab === "cash" && (
                          <>
                            <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-700 font-bold uppercase tracking-wider text-[9px]">
                              <tr>
                                <th className="px-4 py-3 border-r border-zinc-200 w-36">Date</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Source</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Vendor / Recipient</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Accounting Head</th>
                                <th className="px-4 py-3 border-r border-zinc-200 text-right">Spend Amount</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Voucher Details</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Remarks</th>
                                <th className="px-4 py-3 w-[100px] text-center">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-200 font-mono text-[12px] text-zinc-800">
                              {registersError && activeTab === "cash" && (
                                <tr><td colSpan={8} className="px-4 py-8 text-center text-red-500 dark:text-red-400 text-sm">
                                  <div className="font-semibold mb-1">Failed to load Cash Log</div>
                                  <div className="text-xs text-muted-foreground">{(registersErrorObj as any)?.message || "Unknown error. Check browser console for details."}</div>
                                </td></tr>
                              )}
                              {!registersError && registers.length === 0 && (
                                <tr><td colSpan={8} className="px-4 py-10 text-center text-muted-foreground text-sm font-sans">No cash spends available.</td></tr>
                              )}
                              {registers.map((row: any) => {
                                const sourceMeta: Record<string, { label: string; color: string }> = {
                                  NMR:      { label: "NMR",       color: "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300" },
                                  Rate:     { label: "Rate",      color: "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300" },
                                  Machinery:{ label: "Machinery", color: "bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300" },
                                  Purchase: { label: "Purchase",  color: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300" },
                                  Store:    { label: "Store",     color: "bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300" },
                                  Cash:     { label: "Cash",      color: "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300" },
                                };
                                const meta = sourceMeta[row._source] || { label: row._source, color: "bg-muted text-muted-foreground" };
                                const isManual = row._source === "Cash";
                                return (
                                  <tr key={`${row._source}-${row.id}`} className="hover:bg-zinc-50 transition-colors">
                                    <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900 border-r border-zinc-200">{formatAccountsDate(row.date)}</td>
                                    <td className="px-4 py-2.5 border-r border-zinc-200">
                                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide ${meta.color}`}>{meta.label}</span>
                                    </td>
                                    <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900 border-r border-zinc-200">{row.vendor}</td>
                                    <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-600">{row.head}</td>
                                    <td className="px-4 py-2.5 text-right border-r border-zinc-200 font-bold text-red-700 dark:text-red-400 bg-zinc-50/40">₹ {row.amount_dt ? Number(row.amount_dt).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "-"}</td>
                                    <td className="px-4 py-2.5 border-r border-zinc-200 text-zinc-600 font-mono text-[11px]">{row.voucher_no || "-"}</td>
                                    <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-500 text-xs">{row.remarks || "-"}</td>
                                    <td className="px-4 py-1.5 flex justify-center">
                                      {isManual ? (
                                        <div className="flex gap-1">
                                          <Button size="icon" variant="ghost" className="h-7 w-7 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40" onClick={() => handleEditTransaction(row._sourceRow)}><Pencil className="h-3.5 w-3.5" /></Button>
                                          <Button size="icon" variant="ghost" className="h-7 w-7 text-red-600 dark:text-red-400 hover:bg-red-50 dark:bg-red-950/30" onClick={() => { if(confirm("Delete this cash entry?")) deleteRegMutation.mutate(row.id); }}><Trash2 className="h-3.5 w-3.5" /></Button>
                                        </div>
                                      ) : (
                                        <span className="text-[10px] text-zinc-400 font-sans italic py-1">auto</span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                            {registers.length > 0 && (
                              <tfoot className="bg-zinc-50/50 border-t border-zinc-200 text-xs font-bold text-zinc-900 font-sans">
                                <tr>
                                  <td colSpan={4} className="px-4 py-2.5 text-right border-r border-zinc-200">Total Spends</td>
                                  <td className="px-4 py-2.5 text-right font-mono border-r border-zinc-200 bg-zinc-50 font-bold text-red-700 dark:text-red-400">
                                    ₹ {registers.reduce((s: number, r: any) => s + (Number(r.amount_dt) || 0), 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </td>
                                  <td colSpan={3} />
                                </tr>
                              </tfoot>
                            )}
                          </>
                        )}

                        {/* INWARD LOG */}
                        {activeTab === "inward" && (
                          <>
                            <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-700 font-bold uppercase tracking-wider text-[9px]">
                              <tr>
                                <th className="px-4 py-3 border-r border-zinc-200 w-36">Date</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Source Site / Factory</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Item / Material</th>
                                <th className="px-4 py-3 border-r border-zinc-200 text-right">Qty Received</th>
                                <th className="px-4 py-3 border-r border-zinc-200 text-right">Rate / Unit</th>
                                <th className="px-4 py-3 border-r border-zinc-200 text-right text-zinc-950 font-extrabold bg-zinc-50/40">Total Value</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Received By</th>
                                <th className="px-4 py-3 border-r border-zinc-200">DC No.</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Vehicle / Driver</th>
                                <th className="px-4 py-3 border-r border-zinc-200">Remarks</th>
                                <th className="px-4 py-3 w-[100px] text-center">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-200 font-mono text-[12px] text-zinc-800">
                              {registers.map((row: any) => (
                                <tr key={row.id} className="hover:bg-zinc-50 transition-colors">
                                  <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900 border-r border-zinc-200">{formatAccountsDate(row.date)}</td>
                                  <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900 border-r border-zinc-200">{row.from_site?.name || "-"}</td>
                                  <td className="px-4 py-2.5 font-sans font-semibold border-r border-zinc-200 text-zinc-900">{row.item?.item_name || "-"}</td>
                                  <td className="px-4 py-2.5 text-right border-r border-zinc-200">{row.qty} {row.item?.unit?.name || ""}</td>
                                  <td className="px-4 py-2.5 text-right border-r border-zinc-200">₹ {Number(row.rate || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                                  <td className="px-4 py-2.5 text-right border-r border-zinc-200 font-bold text-zinc-900 bg-zinc-50/40">₹ {Number(row.amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                                  <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-600">{row.received_by || "-"}</td>
                                  <td className="px-4 py-2.5 border-r border-zinc-200 text-zinc-600 font-mono text-[11px]">{row.dc_no || "-"}</td>
                                  <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-500 text-xs">{[row.vehicle_no, row.driver_name].filter(Boolean).join(" / ") || "-"}</td>
                                  <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-500 text-xs">{row.remarks || "-"}</td>
                                  <td className="px-4 py-1.5 flex gap-1 justify-center">
                                    <Button size="icon" variant="ghost" className="h-7 w-7 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40" onClick={() => handleEditTransaction(row)}><Pencil className="h-3.5 w-3.5" /></Button>
                                    <Button size="icon" variant="ghost" className="h-7 w-7 text-red-600 dark:text-red-400 hover:bg-red-50 dark:bg-red-950/30" onClick={() => { if(confirm("Delete this log?")) deleteRegMutation.mutate(row.id); }}><Trash2 className="h-3.5 w-3.5" /></Button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                            {registers.length > 0 && (
                              <tfoot className="bg-zinc-50/50 border-t border-zinc-200 text-xs font-bold text-zinc-900 font-sans">
                                <tr>
                                  <td colSpan={5} className="px-4 py-2.5 text-right border-r border-zinc-200">Total Inward Value</td>
                                  <td className="px-4 py-2.5 text-right font-mono border-r border-zinc-200 bg-zinc-50 font-bold">
                                    ₹ {registers.reduce((s: number, r: any) => s + (Number(r.amount) || 0), 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </td>
                                  <td colSpan={5} />
                                </tr>
                              </tfoot>
                            )}
                          </>
                        )}
                      </table>
                    )
                  )}

                  {/* ── STORE TAB: Stock Ledger per Item ── */}
                  {activeTab === "stockledger" && (
                    stockLedgerLoading ? (
                      <div className="flex flex-col items-center justify-center py-20 text-muted-foreground text-sm">
                        <RefreshCw className="h-6 w-6 animate-spin mb-2" />
                        Loading store inventory…
                      </div>
                    ) : stockLedger.length === 0 ? (
                      <div className="text-center py-20 text-muted-foreground text-sm italic">
                        No items in store yet. Purchase or receive items via Inward Register to see stock here.
                      </div>
                    ) : (
                      <table className="w-full text-[13px] text-left border border-zinc-200">
                        <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-700 font-bold uppercase tracking-wider text-[9px]">
                          <tr>
                            <th className="px-4 py-3 border-r border-zinc-200">#</th>
                            <th className="px-4 py-3 border-r border-zinc-200">Item / Material</th>
                            <th className="px-4 py-3 border-r border-zinc-200">Unit</th>
                            <th className="px-4 py-3 border-r border-zinc-200 text-right">Purchased (IN)</th>
                            <th className="px-4 py-3 border-r border-zinc-200 text-right">Inward (IN)</th>
                            <th className="px-4 py-3 border-r border-zinc-200 text-right text-zinc-950 font-extrabold bg-zinc-50/40">Total IN</th>
                            <th className="px-4 py-3 border-r border-zinc-200 text-right">Issued (OUT)</th>
                            <th className="px-4 py-3 text-right">Balance</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-200 font-mono text-[12px] text-zinc-800">
                          {stockLedger.map((row: any, idx: number) => {
                            const balance = row.purchased + row.inward - row.issued;
                            const isLow = balance <= 0;
                            return (
                              <tr key={row.item_id} className="hover:bg-zinc-50 transition-colors">
                                <td className="px-4 py-2.5 border-r border-zinc-200 font-sans">{idx + 1}</td>
                                <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900 border-r border-zinc-200">{row.item_name}</td>
                                <td className="px-4 py-2.5 font-sans border-r border-zinc-200 text-zinc-600">{row.unit || "-"}</td>
                                <td className="px-4 py-2.5 text-right border-r border-zinc-200 text-sky-700">{row.purchased.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td>
                                <td className="px-4 py-2.5 text-right border-r border-zinc-200 text-indigo-700 dark:text-indigo-400">{row.inward > 0 ? row.inward.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : "-"}</td>
                                <td className="px-4 py-2.5 text-right border-r border-zinc-200 font-bold text-zinc-900 bg-zinc-50/40">{(row.purchased + row.inward).toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td>
                                <td className="px-4 py-2.5 text-right border-r border-zinc-200 text-orange-700">{row.issued > 0 ? row.issued.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : "-"}</td>
                                <td className={`px-4 py-2.5 text-right font-bold text-[13px] ${isLow ? "text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/30/30" : "text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-950/30/30"}`}>
                                  {balance.toLocaleString("en-IN", { maximumFractionDigits: 2 })} <span className="text-[10px] font-sans font-normal text-zinc-500">{row.unit}</span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot className="bg-zinc-50/50 border-t border-zinc-200 text-xs font-bold text-zinc-900 font-sans">
                          <tr>
                            <td colSpan={3} className="px-4 py-2.5 border-r border-zinc-200">{stockLedger.length} Item{stockLedger.length !== 1 ? "s" : ""}</td>
                            <td className="px-4 py-2.5 text-right font-mono border-r border-zinc-200 text-sky-700">
                              {stockLedger.reduce((s: number, r: any) => s + r.purchased, 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono border-r border-zinc-200 text-indigo-700 dark:text-indigo-400">
                              {stockLedger.reduce((s: number, r: any) => s + r.inward, 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono border-r border-zinc-200 bg-zinc-50 font-bold">
                              {stockLedger.reduce((s: number, r: any) => s + r.purchased + r.inward, 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono border-r border-zinc-200 text-orange-700">
                              {stockLedger.reduce((s: number, r: any) => s + r.issued, 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono" />
                          </tr>
                        </tfoot>
                      </table>
                    )
                  )}

                </div>
              </div>
            </TabsContent>
          </Tabs>
        )}
      </div>

      {/* ============================================================================
          TRANSACTION REGISTER INPUT DIALOG (ADD & EDIT)
          ============================================================================ */}
      <Dialog open={isOpen} onOpenChange={(o) => { setIsOpen(o); if (!o) resetForm(); }}>
        <DialogContent className="max-w-xl">
          {/* Coloured header band */}
          <div className={`-mx-6 -mt-6 px-6 pt-5 pb-4 mb-2 border-b border-border rounded-t-lg ${
            activeTab === "nmr" ? "bg-blue-50 dark:bg-blue-950/300/10" :
            activeTab === "rate" ? "bg-purple-500/10" :
            activeTab === "machinery" ? "bg-orange-500/10" :
            activeTab === "purchase" ? "bg-yellow-50 dark:bg-yellow-950/300/10" :
            activeTab === "store" ? "bg-teal-500/10" :
            activeTab === "inward" ? "bg-sky-500/10" :
            "bg-green-50 dark:bg-green-950/300/10"
          }`}>
            <DialogTitle className="text-base font-bold text-foreground tracking-tight">
              {editingId ? "Edit Register Entry" : `Add Daily ${
                activeTab === "nmr" ? "NMR Shift" :
                activeTab === "rate" ? "Piece-Rate" :
                activeTab === "machinery" ? "Machinery" :
                activeTab === "purchase" ? "Purchase" :
                activeTab === "store" ? "Store Issue" :
                activeTab === "inward" ? "Inward Material" :
                "Cash Book"
              } Log`}
            </DialogTitle>
            <p className="text-[11px] text-muted-foreground mt-0.5 uppercase tracking-wider mono">
              {activeTab === "nmr" ? "Record labour shift hours and payment" :
               activeTab === "rate" ? "Record piece-rate work completion" :
               activeTab === "machinery" ? "Record machinery hire usage" :
               activeTab === "purchase" ? "Record material purchase" :
               activeTab === "store" ? "Issue materials from store" :
               activeTab === "inward" ? "Record raw material received from another site or factory" :
               "Record cash receipt or payment"}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">

            {/* Entry Date Selector */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Entry Date <span className="text-red-500 dark:text-red-400">*</span></label>
              <Input
                type="date"
                className="h-9"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
              />
            </div>

            {/* Project / Cost Centre Auto-assigned */}
            {activeTab !== "stockledger" && (
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">
                  Project / Cost Centre (Auto)
                </label>
                <Input
                  className="h-9 bg-muted/60 font-medium text-xs text-foreground cursor-not-allowed"
                  readOnly
                  value={
                    (() => {
                      const proj = dbProjects.find((p: any) => p.id === selectedProjectId);
                      if (proj) {
                        return `${proj.project_code ? proj.project_code + " - " : ""}${proj.project_name}`;
                      }
                      return currentProjectCostCentre?.cost_centre || "Auto-assigned from Project";
                    })()
                  }
                />
              </div>
            )}

            {/* ── NMR LOG ENTRY FORM ── */}
            {activeTab === "nmr" && (<>
              <div className="col-span-2 space-y-1">
                <div className="flex justify-between items-center">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Select NMR Worker</label>
                  <Button variant="link" size="sm" className="h-5 text-xs text-primary p-0" onClick={() => setQuickAddType("worker")}>+ Add New Worker</Button>
                </div>
                <Select value={nmrWorkerId} onValueChange={handleNmrWorkerChange}>
                  <SelectTrigger className="h-9"><SelectValue placeholder="Choose worker" /></SelectTrigger>
                  <SelectContent>{dbWorkers.map((w: any) => <SelectItem key={w.id} value={w.id}>{w.worker_name} ({w.designation?.name})</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Designation (Auto)</label>
                <Input className="h-9 bg-muted/60 font-medium" readOnly value={nmrDesLabel} />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Contractor (Auto)</label>
                <Select value={nmrConId} onValueChange={setNmrConId} disabled>
                  <SelectTrigger className="h-9"><SelectValue placeholder="Contractor" /></SelectTrigger>
                  <SelectContent>{dbContractors.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.company_name || c.contractor_name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              {/* Work Order — mandatory for NMR */}
              {(() => {
                const nmrWos = dbWorkOrders.filter((wo: any) =>
                  (wo.wo_type === "Labour Work Order" || wo.wo_type === "Purchase Order" || wo.wo_type === "Service Order" || wo.wo_type === "Labour Work Order - Site" || wo.wo_type === "NMR") &&
                  wo.contractor_id === nmrConId &&
                  (!selectedProjectId || wo.project_id === selectedProjectId)
                );
                const hasWo = nmrWos.length > 0;
                return (<>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono flex justify-between">
                      <span>Work Order <span className="text-red-500 dark:text-red-400">*</span></span>
                      {!hasWo && nmrConId && <span className="text-red-500 dark:text-red-400 text-[10px]">No active WO for this contractor</span>}
                    </label>
                    <Select value={nmrWoId} onValueChange={id => { setNmrWoId(id); setNmrWoLineId(""); setNmrWoRemaining(null); setNmrWoUom(""); setNmrRate(""); }} disabled={!nmrConId}>
                      <SelectTrigger className={`h-9 ${!hasWo && nmrConId ? 'border-red-300' : ''}`}><SelectValue placeholder={!nmrConId ? "Select worker first" : hasWo ? "Select Work Order" : "No active Work Orders"} /></SelectTrigger>
                      <SelectContent>
                        {nmrWos.map((wo: any) => (
                          <SelectItem key={wo.id} value={wo.id}>{wo.wo_number} — {wo.project?.project_name || ""}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono flex justify-between">
                      <span>WO Line Item <span className="text-red-500 dark:text-red-400">*</span></span>
                      {nmrWoRemaining !== null && <span className="text-blue-600 dark:text-blue-400">Remaining: {nmrWoRemaining} {nmrWoUom}</span>}
                    </label>
                    <Select value={nmrWoLineId} onValueChange={id => {
                      setNmrWoLineId(id);
                      const wo = dbWorkOrders.find((w: any) => w.id === nmrWoId);
                      const line = wo?.lines.find((l: any) => l.id === id);
                      if (line) {
                        setNmrWoRemaining(line.remaining_qty);
                        setNmrRate(line.rate);
                        setNmrWoUom(line.uom || "Hrs");
                        // If UOM is hours-based, keep time pickers; else qty is manual
                      }
                    }} disabled={!nmrWoId}>
                      <SelectTrigger className="h-9"><SelectValue placeholder="Select WO Line" /></SelectTrigger>
                      <SelectContent>
                        {dbWorkOrders.find((wo: any) => wo.id === nmrWoId)?.lines.map((l: any) => (
                          <SelectItem key={l.id} value={l.id}>{l.work_type_name} — {l.uom} @ ₹{l.rate}/{l.uom}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </>);
              })()}
              {/* Hours: always shown for NMR */}
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Shift Start Time</label>
                <Input type="time" className="h-9" value={nmrStart} onChange={(e) => setNmrStart(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Shift Close Time</label>
                <Input type="time" className="h-9" value={nmrClose} onChange={(e) => setNmrClose(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Hours Worked (Auto)</label>
                <Input type="number" className="h-9 bg-muted/60 font-mono font-semibold" readOnly value={nmrQty} />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Rate / {nmrWoUom || "Hr"} (₹) — from WO</label>
                <Input type="number" className="h-9 font-mono bg-muted/60" readOnly={!!nmrWoLineId} value={nmrRate} onChange={(e) => setNmrRate(e.target.value ? Number(e.target.value) : "")} />
              </div>
              <div className="col-span-2 space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Type of Work / Remarks</label>
                <Input className="h-9" placeholder="e.g. Erection, Grouting, Shuttering" value={nmrWork} onChange={(e) => setNmrWork(e.target.value)} />
              </div>
            </>)}

            {/* ── RATE LOG ENTRY FORM ── */}
            {activeTab === "rate" && (<>
              <div className="col-span-2 space-y-1">
                <div className="flex justify-between items-center">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Select NMR Worker (Optional)</label>
                  <Button variant="link" size="sm" className="h-5 text-xs text-primary p-0" onClick={() => setQuickAddType("worker")}>+ Add New Worker</Button>
                </div>
                <Select value={rateWorkerId} onValueChange={handleRateWorkerChange}>
                  <SelectTrigger className="h-9"><SelectValue placeholder="Choose worker" /></SelectTrigger>
                  <SelectContent>{dbWorkers.map((w: any) => <SelectItem key={w.id} value={w.id}>{w.worker_name} ({w.designation?.name})</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="col-span-2 space-y-1">
                <div className="flex justify-between items-center">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Select Contractor</label>
                  <Button variant="link" size="sm" className="h-5 text-xs text-primary p-0" onClick={() => setQuickAddType("contractor")}>+ Add</Button>
                </div>
                <Select value={rateConId} onValueChange={id => { setRateConId(id); setRateWoId(""); setRateWoLineId(""); setRateWoRemaining(null); setRateWoUom(""); setRateVal(""); }} disabled={!!rateWorkerId}>
                  <SelectTrigger className="h-9"><SelectValue placeholder="Select Contractor" /></SelectTrigger>
                  <SelectContent>{dbContractors.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.company_name || c.contractor_name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              {/* Work Order — mandatory for Rate */}
              {(() => {
                const rateWos = dbWorkOrders.filter((wo: any) =>
                  (wo.wo_type === "Labour Work Order" || wo.wo_type === "Purchase Order" || wo.wo_type === "Service Order" || wo.wo_type === "Labour Work Order - Site" || wo.wo_type === "Rate Work") &&
                  wo.contractor_id === rateConId &&
                  (!selectedProjectId || wo.project_id === selectedProjectId)
                );
                const hasWo = rateWos.length > 0;
                return (<>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono flex justify-between">
                      <span>Work Order <span className="text-red-500 dark:text-red-400">*</span></span>
                      {!hasWo && rateConId && <span className="text-red-500 dark:text-red-400 text-[10px]">No active WO</span>}
                    </label>
                    <Select value={rateWoId} onValueChange={id => { setRateWoId(id); setRateWoLineId(""); setRateWoRemaining(null); setRateWoUom(""); setRateVal(""); }} disabled={!rateConId}>
                      <SelectTrigger className={`h-9 ${!hasWo && rateConId ? 'border-red-300' : ''}`}><SelectValue placeholder={!rateConId ? "Select contractor first" : hasWo ? "Select Work Order" : "No active Work Orders"} /></SelectTrigger>
                      <SelectContent>
                        {rateWos.map((wo: any) => (
                          <SelectItem key={wo.id} value={wo.id}>{wo.wo_number}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono flex justify-between">
                      <span>WO Line Item <span className="text-red-500 dark:text-red-400">*</span></span>
                      {rateWoRemaining !== null && <span className="text-blue-600 dark:text-blue-400">Remaining: {rateWoRemaining} {rateWoUom}</span>}
                    </label>
                    <Select value={rateWoLineId} onValueChange={id => {
                      setRateWoLineId(id);
                      const wo = dbWorkOrders.find((w: any) => w.id === rateWoId);
                      const line = wo?.lines.find((l: any) => l.id === id);
                      if (line) {
                        setRateWoRemaining(line.remaining_qty);
                        setRateVal(line.rate);
                        setRateWoUom(line.uom || "");
                        setRateUnitLabel(line.uom || "");
                        // If UOM is Hours, reset qty to 0 and show time pickers
                        if ((line.uom || "").toLowerCase() === "hours" || (line.uom || "").toLowerCase() === "hrs") {
                          setRateQty("");
                        }
                      }
                    }} disabled={!rateWoId}>
                      <SelectTrigger className="h-9"><SelectValue placeholder="Select WO Line" /></SelectTrigger>
                      <SelectContent>
                        {dbWorkOrders.find((wo: any) => wo.id === rateWoId)?.lines.map((l: any) => (
                          <SelectItem key={l.id} value={l.id}>{l.work_type_name} — {l.uom} @ ₹{l.rate}/{l.uom}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </>);
              })()}

              {/* If UOM from WO is Hours → time pickers, else plain qty */}
              {rateWoUom && (rateWoUom.toLowerCase() === "hours" || rateWoUom.toLowerCase() === "hrs") ? (<>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Start Time</label>
                  <Input type="time" className="h-9" value={nmrStart} onChange={(e) => setNmrStart(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Close Time</label>
                  <Input type="time" className="h-9" value={nmrClose} onChange={(e) => setNmrClose(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Hours (Auto)</label>
                  <Input type="number" className="h-9 bg-muted/60 font-mono font-semibold" readOnly value={calculateHours(nmrStart, nmrClose)} />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Rate / Hr (₹) — from WO</label>
                  <Input type="number" className="h-9 font-mono bg-muted/60" readOnly value={rateVal} />
                </div>
              </>) : (<>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Unit (Auto)</label>
                  <Input className="h-9 bg-muted/60 font-medium" readOnly value={rateUnitLabel} />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Quantity Completed</label>
                  <Input type="number" className="h-9 font-mono" placeholder="Enter Qty" value={rateQty} onChange={(e) => setRateQty(e.target.value ? Number(e.target.value) : "")} />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Rate / {rateWoUom || "Unit"} (₹) — from WO</label>
                  <Input type="number" className="h-9 font-mono bg-muted/60" readOnly={!!rateWoLineId} value={rateVal} onChange={(e) => setRateVal(e.target.value ? Number(e.target.value) : "")} />
                </div>
              </>)}
            </>)}

            {/* ── MACHINERY LOG ENTRY FORM ── */}
            {activeTab === "machinery" && (<>
              <div className="col-span-2 space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Machinery Type</label>
                <Select value={machId} onValueChange={handleMachTypeChange}>
                  <SelectTrigger className="h-9"><SelectValue placeholder="Choose Machinery" /></SelectTrigger>
                  <SelectContent>{dbMachinery.map((m: any) => <SelectItem key={m.id} value={m.id}>{m.machinery_type} ({m.billing_type})</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Supplier (Auto)</label>
                <Select value={machSupId} onValueChange={setMachSupId} disabled>
                  <SelectTrigger className="h-9"><SelectValue placeholder="Supplier" /></SelectTrigger>
                  <SelectContent>{dbContractors.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.company_name || c.contractor_name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              {/* Service Order — mandatory for Machinery */}
              {(() => {
                const machWos = dbWorkOrders.filter((wo: any) =>
                  (wo.wo_type === "Service Order Site" || wo.wo_type === "Service Order" || wo.wo_type === "Machinery") &&
                  wo.contractor_id === machSupId &&
                  (!selectedProjectId || wo.project_id === selectedProjectId)
                );
                const hasWo = machWos.length > 0;
                return (<>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono flex justify-between">
                      <span>Service Order <span className="text-red-500 dark:text-red-400">*</span></span>
                      {!hasWo && machSupId && <span className="text-red-500 dark:text-red-400 text-[10px]">No active Service Order</span>}
                    </label>
                    <Select value={machWoId} onValueChange={id => { setMachWoId(id); setMachWoLineId(""); setMachWoRemaining(null); setMachRate(""); }} disabled={!machSupId}>
                      <SelectTrigger className={`h-9 ${!hasWo && machSupId ? 'border-red-300' : ''}`}><SelectValue placeholder={!machSupId ? "Select machine first" : hasWo ? "Select Service Order" : "No active Service Orders"} /></SelectTrigger>
                      <SelectContent>
                        {machWos.map((wo: any) => (
                          <SelectItem key={wo.id} value={wo.id}>{wo.wo_number}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono flex justify-between">
                      <span>SO Line Item <span className="text-red-500 dark:text-red-400">*</span></span>
                      {machWoRemaining !== null && <span className="text-blue-600 dark:text-blue-400">Remaining: {machWoRemaining}</span>}
                    </label>
                    <Select value={machWoLineId} onValueChange={id => {
                      setMachWoLineId(id);
                      const wo = dbWorkOrders.find((w: any) => w.id === machWoId);
                      const line = wo?.lines.find((l: any) => l.id === id);
                      if (line) {
                        setMachWoRemaining(line.remaining_qty);
                        setMachRate(line.rate);
                        const uom = (line.uom || "").toLowerCase();
                        setMachBillingType(uom === "hours" || uom === "hrs" ? "hours" : "days");
                        setMachUnitLabel(uom === "hours" || uom === "hrs" ? "Hrs" : "Days");
                        if (uom !== "hours" && uom !== "hrs") setMachQty(1);
                      }
                    }} disabled={!machWoId}>
                      <SelectTrigger className="h-9"><SelectValue placeholder="Select Line" /></SelectTrigger>
                      <SelectContent>
                        {dbWorkOrders.find((wo: any) => wo.id === machWoId)?.lines.map((l: any) => (
                          <SelectItem key={l.id} value={l.id}>{l.work_type_name} — {l.uom} @ ₹{l.rate}/{l.uom}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </>);
              })()}
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Billing Type (Auto)</label>
                <Input className="h-9 bg-muted/60 capitalize font-medium" readOnly value={machBillingType} />
              </div>
              {machBillingType === "hours" && (<>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Start Time</label>
                  <Input type="time" className="h-9" value={machStart} onChange={(e) => setMachStart(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Close Time</label>
                  <Input type="time" className="h-9" value={machClose} onChange={(e) => setMachClose(e.target.value)} />
                </div>
              </>)}
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Quantity ({machUnitLabel || "Qty"})</label>
                <Input type="number" className="h-9 font-mono" placeholder="Enter Qty" value={machQty} onChange={(e) => setMachQty(e.target.value ? Number(e.target.value) : "")} />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Rate / {machUnitLabel || "Unit"} (₹) — from SO</label>
                <Input type="number" className="h-9 font-mono bg-muted/60" readOnly={!!machWoLineId} value={machRate} onChange={(e) => setMachRate(e.target.value ? Number(e.target.value) : "")} />
              </div>
            </>)}

            {/* ── PURCHASE REGISTER ENTRY FORM ── */}
            {activeTab === "purchase" && (<>
              <div className="col-span-2 space-y-1">
                <div className="flex justify-between items-center">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Material Item</label>
                  <Button variant="link" size="sm" className="h-5 text-xs text-primary p-0" onClick={() => setQuickAddType("item")}>+ Add New Item</Button>
                </div>
                <Select value={purItemId} onValueChange={handlePurchaseItemChange}>
                  <SelectTrigger className="h-9"><SelectValue placeholder="Choose Material Item" /></SelectTrigger>
                  <SelectContent>{dbItems.map((i: any) => <SelectItem key={i.id} value={i.id}>{i.item_name} ({i.category})</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="col-span-2 space-y-1">
                <div className="flex justify-between items-center">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Material Supplier</label>
                  <Button variant="link" size="sm" className="h-5 text-xs text-primary p-0" onClick={() => setQuickAddType("supplier")}>+ Add Supplier</Button>
                </div>
                <Select value={purSupId} onValueChange={id => { setPurSupId(id); setPurWoId(""); setPurWoLineId(""); setPurWoRemaining(null); setPurWoUom(""); }}>
                  <SelectTrigger className="h-9"><SelectValue placeholder="Select Supplier" /></SelectTrigger>
                  <SelectContent>
                    {dbSuppliers.map((s: any) => (
                      <SelectItem key={s.id} value={s.id}>
                        <div className="flex flex-col text-left py-0.5">
                          <span className="font-bold text-xs">{s.name}</span>
                          {s.contact_person && s.contact_person !== s.name && (
                            <span className="text-xs text-muted-foreground font-normal">{s.contact_person}</span>
                          )}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {/* Purchase Order selection */}
              {(() => {
                const purWos = dbWorkOrders.filter((wo: any) =>
                  wo.wo_type === "Purchase Order" &&
                  wo.supplier_id === purSupId &&
                  (!selectedProjectId || wo.project_id === selectedProjectId)
                );
                const hasWo = purWos.length > 0;
                const totalAmount = Number(purQty || 0) * Number(purRate || 0);
                const poRequired = totalAmount >= 10000;
                return (<>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono flex justify-between">
                      <span>Purchase Order {poRequired && <span className="text-red-500 dark:text-red-400">*</span>}</span>
                      {!hasWo && purSupId && <span className="text-red-500 dark:text-red-400 text-[10px]">No active PO</span>}
                    </label>
                    <Select value={purWoId} onValueChange={id => { setPurWoId(id); setPurWoLineId(""); setPurWoRemaining(null); setPurWoUom(""); }} disabled={!purSupId}>
                      <SelectTrigger className={`h-9 ${poRequired && !purWoId ? 'border-red-500' : ''}`}><SelectValue placeholder={!purSupId ? "Select supplier first" : hasWo ? "Select Purchase Order" : "No active POs"} /></SelectTrigger>
                      <SelectContent>
                        {purWos.map((wo: any) => (
                          <SelectItem key={wo.id} value={wo.id}>{wo.wo_number}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono flex justify-between">
                      <span>PO Line Item {poRequired && <span className="text-red-500 dark:text-red-400">*</span>}</span>
                      {purWoRemaining !== null && <span className="text-blue-600 dark:text-blue-400">Remaining: {purWoRemaining} {purWoUom}</span>}
                    </label>
                    <Select value={purWoLineId} onValueChange={id => {
                      setPurWoLineId(id);
                      const wo = dbWorkOrders.find((w: any) => w.id === purWoId);
                      const line = wo?.lines.find((l: any) => l.id === id);
                      if (line) {
                        setPurWoRemaining(line.remaining_qty);
                        setPurWoUom(line.uom || "");
                        setPurRate(line.rate);
                        setPurUnitLabel(line.uom || "");
                      }
                    }} disabled={!purWoId}>
                      <SelectTrigger className={`h-9 ${poRequired && !purWoLineId ? 'border-red-500' : ''}`}><SelectValue placeholder="Select PO Line" /></SelectTrigger>
                      <SelectContent>
                        {dbWorkOrders.find((wo: any) => wo.id === purWoId)?.lines.map((l: any) => (
                          <SelectItem key={l.id} value={l.id}>{l.work_type_name} — {l.uom} @ ₹{l.rate}/{l.uom}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </>);
              })()}
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Unit (Auto)</label>
                <Input className="h-9 bg-muted/60 font-medium" readOnly value={purUnitLabel} />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Quantity Purchased</label>
                <Input type="number" className="h-9 font-mono" placeholder="Enter Qty" value={purQty} onChange={(e) => setPurQty(e.target.value ? Number(e.target.value) : "")} />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Rate / Unit (₹)</label>
                <Input type="number" className={`h-9 font-mono ${purWoLineId ? 'bg-muted/60' : ''}`} readOnly={!!purWoLineId} placeholder="Rate" value={purRate} onChange={(e) => setPurRate(e.target.value ? Number(e.target.value) : "")} />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Payment Type</label>
                <Select value={purPayType} onValueChange={setPurPayType}>
                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Credit">Credit</SelectItem>
                    <SelectItem value="Cash">Cash</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Amount Paid (₹)</label>
                <Input type="number" className="h-9 font-mono" placeholder="Paid" value={purPaid} onChange={(e) => setPurPaid(e.target.value ? Number(e.target.value) : "")} />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">DC / Bill Details</label>
                <Input className="h-9" placeholder="Challan/Bill No." value={purDc} onChange={(e) => setPurDc(e.target.value)} />
              </div>
              <div className="col-span-2 space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Remarks</label>
                <Input className="h-9" placeholder="Optional comments" value={purRemarks} onChange={(e) => setPurRemarks(e.target.value)} />
              </div>
            </>)}

            {/* ── STORE ISSUE REGISTER ENTRY FORM ── */}
            {activeTab === "store" && (<>
              <div className="col-span-2 space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Material Item</label>
                <Select value={issueItemId} onValueChange={handleStoreItemChange}>
                  <SelectTrigger className="h-9"><SelectValue placeholder="Choose Material Item" /></SelectTrigger>
                  <SelectContent>{dbItems.map((i: any) => <SelectItem key={i.id} value={i.id}>{i.item_name} ({i.category})</SelectItem>)}</SelectContent>
                </Select>
              </div>
              {issueItemId && (
                <div className="col-span-2 bg-muted/60 px-3 py-2 rounded-sm border border-border flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-primary animate-pulse shrink-0" />
                  <span className="font-semibold text-xs text-foreground">
                    {stockLoading ? "Fetching running stock balance…" : `Site Running Stock Balance: ${stockBalance !== null ? `${stockBalance} ${issueUnitLabel}` : "0 UOM"}`}
                  </span>
                </div>
              )}
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Issue to Type</label>
                <Select value={issueToType} onValueChange={(t) => { setIssueToType(t); setIssueToId(""); }}>
                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="worker">Worker (NMR)</SelectItem>
                    <SelectItem value="contractor">Contractor (Labour)</SelectItem>
                    <SelectItem value="site">Another Site</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Issue Destination</label>
                {issueToType === "worker" && (
                  <Select value={issueToId} onValueChange={setIssueToId}>
                    <SelectTrigger className="h-9"><SelectValue placeholder="Select Worker" /></SelectTrigger>
                    <SelectContent>{dbWorkers.map((w: any) => <SelectItem key={w.id} value={w.id}>{w.worker_name}</SelectItem>)}</SelectContent>
                  </Select>
                )}
                {issueToType === "contractor" && (
                  <Select value={issueToId} onValueChange={setIssueToId}>
                    <SelectTrigger className="h-9"><SelectValue placeholder="Select Contractor" /></SelectTrigger>
                    <SelectContent>{dbContractors.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.company_name || c.contractor_name}</SelectItem>)}</SelectContent>
                  </Select>
                )}
                {issueToType === "site" && (
                  <Select value={issueToId} onValueChange={setIssueToId}>
                    <SelectTrigger className="h-9"><SelectValue placeholder="Select Site" /></SelectTrigger>
                    <SelectContent>{allSites.filter((s: any) => s.id !== selectedSiteId).map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                  </Select>
                )}
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Quantity Issued</label>
                <Input type="number" className="h-9 font-mono" placeholder="Enter Qty" value={issueQty} onChange={(e) => setIssueQty(e.target.value ? Number(e.target.value) : "")} />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Issue Rate / Unit — Auto Suggested (₹)</label>
                <Input type="number" className="h-9 font-mono" placeholder="Rate" value={issueRate} onChange={(e) => setIssueRate(e.target.value ? Number(e.target.value) : "")} />
              </div>
            </>)}

            {/* ── CASH BOOK ENTRY FORM ── */}
            {activeTab === "cash" && (<>
              <div className="col-span-2 space-y-1">
                <div className="flex justify-between items-center">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Accounting Head</label>
                  <Button variant="link" size="sm" className="h-5 text-xs text-primary p-0" onClick={() => setQuickAddType("head")}>+ Add Head</Button>
                </div>
                <Select value={cashHeadId} onValueChange={setCashHeadId}>
                  <SelectTrigger className="h-9"><SelectValue placeholder="Choose Account Head" /></SelectTrigger>
                  <SelectContent>{dbHeads.map((h: any) => <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Link Party Type</label>
                <Select value={cashPartyType} onValueChange={(t) => { setCashPartyType(t); setCashPartyId(""); }}>
                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="contractor">Contractor (Labour/Machinery)</SelectItem>
                    <SelectItem value="supplier">Supplier (Materials)</SelectItem>
                    <SelectItem value="internal">Internal (HO / Site)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Link Party</label>
                {cashPartyType === "contractor" ? (
                  <Select value={cashPartyId} onValueChange={setCashPartyId}>
                    <SelectTrigger className="h-9"><SelectValue placeholder="Select Contractor" /></SelectTrigger>
                    <SelectContent>{dbContractors.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.company_name || c.contractor_name}</SelectItem>)}</SelectContent>
                  </Select>
                ) : cashPartyType === "internal" ? (
                  <Select value={cashPartyId} onValueChange={setCashPartyId}>
                    <SelectTrigger className="h-9"><SelectValue placeholder="Select Source / Destination" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__head_office__">Head Office</SelectItem>
                      {allSites.map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                ) : (
                  <Select value={cashPartyId} onValueChange={setCashPartyId}>
                    <SelectTrigger className="h-9"><SelectValue placeholder="Select Supplier" /></SelectTrigger>
                    <SelectContent>{dbSuppliers.map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                  </Select>
                )}
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Debit / Receipt / IN (₹)</label>
                <Input type="number" className="h-9 font-mono" placeholder="0" value={cashDt} onChange={(e) => setCashDt(e.target.value ? Number(e.target.value) : "")} />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Credit / Payment / OUT (₹)</label>
                <Input type="number" className="h-9 font-mono" placeholder="0" value={cashCr} onChange={(e) => setCashCr(e.target.value ? Number(e.target.value) : "")} />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Voucher No.</label>
                <Input className="h-9 font-mono" placeholder="e.g. VCH-001" value={cashVoucher} onChange={(e) => setCashVoucher(e.target.value)} />
              </div>
              <div className="col-span-2 space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Remarks</label>
                <Input className="h-9" placeholder="Reference details" value={cashRemarks} onChange={(e) => setCashRemarks(e.target.value)} />
              </div>
            </>)}

            {/* ── INWARD LOG ENTRY FORM ── */}
            {activeTab === "inward" && (<>
              <div className="col-span-2 space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Source Site / Factory <span className="text-red-500 dark:text-red-400">*</span></label>
                <Select value={inwardFromSiteId} onValueChange={setInwardFromSiteId}>
                  <SelectTrigger className="h-9"><SelectValue placeholder="Select source site or factory" /></SelectTrigger>
                  <SelectContent>
                    {allSites.filter((s: any) => s.id !== selectedSiteId).map((s: any) => (
                      <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="col-span-2 space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Item / Material Received <span className="text-red-500 dark:text-red-400">*</span></label>
                <Select value={inwardItemId} onValueChange={(id) => {
                  setInwardItemId(id);
                  const it = dbItems.find((i: any) => i.id === id);
                  if (it) { setInwardUnitLabel(it.unit?.name || ""); setInwardRate(it.default_rate_unit || ""); }
                }}>
                  <SelectTrigger className="h-9"><SelectValue placeholder="Select item" /></SelectTrigger>
                  <SelectContent>
                    {dbItems.map((it: any) => <SelectItem key={it.id} value={it.id}>{it.item_name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Quantity Received {inwardUnitLabel && <span className="normal-case font-normal">({inwardUnitLabel})</span>} <span className="text-red-500 dark:text-red-400">*</span></label>
                <Input type="number" className="h-9 font-mono" placeholder="0" value={inwardQty} onChange={(e) => setInwardQty(e.target.value ? Number(e.target.value) : "")} />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Rate / Unit (₹) — For Costing</label>
                <Input type="number" className="h-9 font-mono" placeholder="0.00" value={inwardRate} onChange={(e) => setInwardRate(e.target.value ? Number(e.target.value) : "")} />
              </div>
              {inwardQty !== "" && inwardRate !== "" && (
                <div className="col-span-2 rounded-md bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-700/40 px-4 py-2 flex items-center justify-between">
                  <span className="text-[11px] uppercase font-bold tracking-wider text-sky-700 dark:text-sky-400 mono">Total Inward Value</span>
                  <span className="text-base font-bold font-mono text-sky-700 dark:text-sky-300">₹ {(Number(inwardQty) * Number(inwardRate)).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                </div>
              )}
              <div className="col-span-2 space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Received By (Acknowledgement)</label>
                <Input className="h-9" placeholder="Name of person who received the material" value={inwardReceivedBy} onChange={(e) => setInwardReceivedBy(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">DC / Delivery Challan No.</label>
                <Input className="h-9 font-mono" placeholder="e.g. DC-2024-001" value={inwardDcNo} onChange={(e) => setInwardDcNo(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Vehicle No. (Optional)</label>
                <Input className="h-9 font-mono" placeholder="e.g. TN 01 AB 1234" value={inwardVehicleNo} onChange={(e) => setInwardVehicleNo(e.target.value)} />
              </div>
              <div className="col-span-2 space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Driver Name (Optional)</label>
                <Input className="h-9" placeholder="Driver name" value={inwardDriverName} onChange={(e) => setInwardDriverName(e.target.value)} />
              </div>
              <div className="col-span-2 space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Remarks / Notes</label>
                <Input className="h-9" placeholder="Any additional notes" value={inwardRemarks} onChange={(e) => setInwardRemarks(e.target.value)} />
              </div>
            </>)}

          </div>

          <DialogFooter className="pt-2 border-t border-border mt-2">
            <Button variant="outline" className="h-9 text-xs uppercase tracking-wider font-semibold" onClick={() => { setIsOpen(false); resetForm(); }}>Cancel</Button>
            <Button className="h-9 text-xs uppercase tracking-wider font-semibold gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90" onClick={handleSaveTransaction} disabled={saveRegMutation.isPending}>
              {saveRegMutation.isPending ? "Submitting…" : editingId ? "Update Entry" : "Submit Log"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ============================================================================
          INLINE QUICK ADD DIALOGS (E.G. ADD NEW CONTRACTOR, WORKER, ITEM IN DROP DOWN)
          ============================================================================ */}
      <Dialog open={quickAddType !== null} onOpenChange={(o) => { if (!o) setQuickAddType(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="capitalize">
              Quick Add {quickAddType}
            </DialogTitle>
          </DialogHeader>

          <div className="grid gap-4 py-4 text-[13px]">
            <div className="space-y-1">
              <label className="font-medium text-muted-foreground">Name / Label</label>
              <Input className="h-9" placeholder={`Enter ${quickAddType} name`} value={quickAddName} onChange={(e) => setQuickAddName(e.target.value)} />
            </div>

            {quickAddType === "worker" && (
              <>
                <div className="space-y-1">
                  <label className="font-medium text-muted-foreground">Contractor</label>
                  <Select value={quickAddParentId} onValueChange={setQuickAddParentId}>
                    <SelectTrigger className="h-9"><SelectValue placeholder="Select Contractor" /></SelectTrigger>
                    <SelectContent>
                      {dbContractors.map((c: any) => (
                        <SelectItem key={c.id} value={c.id}>{c.company_name || c.contractor_name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-muted-foreground">Designation</label>
                  <Select value={quickAddCategory} onValueChange={setQuickAddCategory}>
                    <SelectTrigger className="h-9"><SelectValue placeholder="Select Designation" /></SelectTrigger>
                    <SelectContent>
                      {dbDesignations.map((d: any) => (
                        <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-muted-foreground">Rate / 8 Hours</label>
                  <Input type="number" className="h-9" placeholder="₹" value={quickAddRate} onChange={(e) => setQuickAddRate(e.target.value ? Number(e.target.value) : "")} />
                </div>
              </>
            )}

            {quickAddType === "item" && (
              <>
                <div className="space-y-1">
                  <label className="font-medium text-muted-foreground">Category</label>
                  <Select value={quickAddCategory} onValueChange={setQuickAddCategory}>
                    <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Consumable">Consumable</SelectItem>
                      <SelectItem value="Hardware">Hardware</SelectItem>
                      <SelectItem value="Steel">Steel</SelectItem>
                      <SelectItem value="Other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-muted-foreground">Unit</label>
                  <Select value={quickAddParentId} onValueChange={setQuickAddParentId}>
                    <SelectTrigger className="h-9"><SelectValue placeholder="Select Unit" /></SelectTrigger>
                    <SelectContent>
                      {dbUnits.map((u: any) => (
                        <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-muted-foreground">Default Rate / Unit</label>
                  <Input type="number" className="h-9" placeholder="₹" value={quickAddRate} onChange={(e) => setQuickAddRate(e.target.value ? Number(e.target.value) : "")} />
                </div>
              </>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" className="h-9" onClick={() => setQuickAddType(null)}>Cancel</Button>
            <Button className="h-9" onClick={() => saveQuickAdd.mutate()} disabled={!quickAddName || saveQuickAdd.isPending}>
              {saveQuickAdd.isPending ? "Adding…" : "Add to Masters"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
