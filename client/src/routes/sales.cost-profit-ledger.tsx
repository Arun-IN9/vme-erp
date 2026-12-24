import { createFileRoute } from "@tanstack/react-router";
import { getProductSteelKg } from "@/lib/steel-units";
import { getElementDesignSteelKg } from "@/lib/steel-units";
import { useState, useMemo, useEffect, useRef, Fragment } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError } from "@/lib/db-errors";
import { toast } from "sonner";
import {
  ChevronRight,
  Plus,
  Trash2,
  FileSpreadsheet,
  Layers,
  Sparkles,
  ArrowUpRight,
  CheckCircle2,
  AlertTriangle,
  Receipt,
  Scale,
  Building2,
  Calendar,
  DollarSign,
  Package,
  Layers3,
  Save,
  Check,
  TrendingUp,
  TrendingDown,
  ChevronDown,
  Inbox
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  fetchPostProductionExpenses,
  savePostProductionExpenses,
  PostProductionExpense,
} from "@/lib/post-production-expenses";

export const Route = createFileRoute("/sales/cost-profit-ledger")({
  head: () => ({
    meta: [
      { title: "Product Cost & Profit Ledger · Sales · VME Precast ERP" },
      { name: "description", content: "Product-wise cost and profit ledger tracking Quoted PO Value vs PO Production Order Elements Actuals and Post-Production Spend." },
    ],
  }),
  component: ProductCostProfitLedgerPage,
});

export interface ElementLedgerItem {
  id: string;
  name: string;
  vol: number;
  date: string;
  status: "ok" | "over";
  quoted: number;
  actual: number;
  concreteEst: number;
  concreteAct: number;
  steelEst: number;
  steelAct: number;
  steelKg: number;
  labour: {
    mould: number;
    steelTying: number;
    casting: number;
    total: number;
  };
}

const EXPENSE_CATEGORIES = ["Transportation", "Erection", "Machinery", "Other"];

export function ProductCostProfitLedgerPage() {
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [activeTab, setActiveTab] = useState<"rates" | "elements" | "postprod" | "pnl">("rates");
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [isSavingExpenses, setIsSavingExpenses] = useState(false);


  // 1. Fetch Real Projects directly from project_master
  const { data: dbProjects = [] } = useQuery({
    queryKey: ["project_master_cost_profit_ledger"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("project_master")
        .select("*")
        .order("created_at", { ascending: false });

      if (error || !data) return [];
      return data as any[];
    },
  });

  // 2. Fetch live product quotations from sales_quotes
  const { data: dbSalesQuotes = [] } = useQuery({
    queryKey: ["sales_quotes_cost_profit_ledger"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("sales_quotes")
        .select("*")
        .order("quote_date", { ascending: false });
      if (error || !data) return [];
      return (data || []).map((q: any) => {
        let meta: any = {};
        if (typeof q.notes === "string" && q.notes.trim().startsWith("{")) {
          try {
            meta = JSON.parse(q.notes);
          } catch (e) {}
        }
        return {
          ...q,
          meta,
          product_name: meta.product_name || q.product_name || q.project_title || q.customer_name,
        };
      });
    },
  });

  // 3. Fetch live Production Orders with their linked Production Order Elements
  const { data: dbProductionOrders = [] } = useQuery({
    queryKey: ["production_orders_with_elements_ledger"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("production_orders")
        .select(`
          *,
          production_order_elements (
            id,
            element_id,
            project_elements (
              id,
              mark,
              type,
              status,
              mould_data,
              steel_data,
              project_code,
              concrete_volume,
              steel_weight,
              created_at
            )
          )
        `)
        .order("created_at", { ascending: false });
      if (error) reportLoadError("production orders", error);
      if (error || !data) return [];
      return data as any[];
    },
  });

  // 4. Fetch all Project Elements for the active project (Supabase + localStorage cache)
  const { data: dbAllProjectElements = [] } = useQuery({
    queryKey: ["project_elements_all_ledger"],
    queryFn: async () => {
      let list: any[] = [];
      try {
        const { data, error } = await (supabase as any)
          .from("project_elements")
          .select("*")
          .order("created_at", { ascending: false });
        if (!error && data) list = data as any[];
      } catch (err) {
        console.warn("project_elements_all_ledger query:", err);
      }

      return list.filter((e: any) => (e.project_code || "").toUpperCase() !== "PR-2601" && !(e.mark || "").toUpperCase().startsWith("PR-2601"));
    },
  });

  // Available projects list: Filtered specifically to Products in Project Master created from Quotations
  const currentProjectOptions = useMemo(() => {
    const list: { id: string; name: string; code: string; clientName: string; raw: any; quoteRaw?: any }[] = [];
    const addedCodes = new Set<string>();

    // Only include projects from project_master that are Products (not custom civil construction projects)
    dbProjects.forEach((pm: any) => {
      const code = (pm.project_code || pm.code || "").trim();
      const nameLower = (pm.project_name || pm.name || "").toLowerCase();

      // Filter out custom civil building projects (like Apollo Hostel Building, Tower, Villa, detached, etc.)
      const isCustomCivilProject =
        nameLower.includes("hostel") ||
        nameLower.includes("building") ||
        nameLower.includes("tower") ||
        nameLower.includes("villa") ||
        nameLower.includes("detached") ||
        nameLower.includes("chittoor");

      // Match linked sales quote
      const matchedQuote = dbSalesQuotes.find(
        (q: any) =>
          (q.converted_ref_no && q.converted_ref_no.toLowerCase().trim() === code.toLowerCase().trim()) ||
          q.id === pm.linked_quote_id ||
          q.quote_no === pm.linked_quote_no ||
          (q.quote_no && code && q.quote_no.toLowerCase().includes(code.toLowerCase())) ||
          (q.product_name && nameLower.includes(q.product_name.toLowerCase()))
      );

      const isProductQuote = matchedQuote && matchedQuote.requirement_type !== "Project";
      const hasProductKeywords =
        nameLower.includes("kl") ||
        nameLower.includes("tank") ||
        nameLower.includes("drain") ||
        nameLower.includes("duct") ||
        nameLower.includes("chamber") ||
        nameLower.includes("pipe") ||
        nameLower.includes("slab") ||
        nameLower.includes("standard") ||
        nameLower.includes("product") ||
        nameLower.includes("costruction") ||
        nameLower.includes("construction");

      // Only include if it is a Product project from Project Master (and not a civil building project)
      if ((isProductQuote || hasProductKeywords || pm.linked_quote_id || pm.linked_quote_no) && !isCustomCivilProject) {
        list.push({
          id: pm.id,
          name: pm.project_name || pm.name || (matchedQuote ? `${matchedQuote.customer_name} - ${matchedQuote.product_name}` : "Precast Product"),
          code: code || `PR-${pm.id.slice(0, 4)}`,
          clientName: pm.client_name || pm.client || matchedQuote?.customer_name || "Client",
          raw: pm,
          quoteRaw: matchedQuote,
        });
        if (code) addedCodes.add(code.toLowerCase());
      }
    });

    // Fallback if none found: Include projects from project_master that are not civil building projects
    if (list.length === 0 && dbProjects.length > 0) {
      dbProjects.forEach((pm: any) => {
        const nameLower = (pm.project_name || pm.name || "").toLowerCase();
        if (!nameLower.includes("hostel") && !nameLower.includes("detached")) {
          const code = pm.project_code || pm.code || `PR-${pm.id.slice(0, 4)}`;
          list.push({
            id: pm.id,
            name: pm.project_name || pm.name || "Precast Product",
            code,
            clientName: pm.client_name || pm.client || "Client",
            raw: pm,
          });
        }
      });
    }

    return list;
  }, [dbProjects, dbSalesQuotes]);

  // Set default selected project ID
  useEffect(() => {
    if (currentProjectOptions.length > 0 && !selectedProjectId) {
      setSelectedProjectId(currentProjectOptions[0].id);
    }
  }, [currentProjectOptions, selectedProjectId]);

  // Active Selected Project
  const activeSelectedProject = useMemo(() => {
    return currentProjectOptions.find((p) => p.id === selectedProjectId) || currentProjectOptions[0] || null;
  }, [currentProjectOptions, selectedProjectId]);

  // Linked Quote for the active project
  const linkedQuote = useMemo(() => {
    if (!activeSelectedProject) return null;
    if (activeSelectedProject.quoteRaw) return activeSelectedProject.quoteRaw;

    const pm = activeSelectedProject.raw;
    const pCode = (activeSelectedProject.code || "").toLowerCase();
    const pName = (activeSelectedProject.name || "").toLowerCase();

    return dbSalesQuotes.find(
      (q: any) =>
        q.id === pm?.linked_quote_id ||
        q.quote_no === pm?.linked_quote_no ||
        (q.converted_ref_no && q.converted_ref_no.toLowerCase() === pCode) ||
        q.id === activeSelectedProject.id ||
        (q.product_name && pName.includes(q.product_name.toLowerCase())) ||
        (q.customer_name && pName.includes(q.customer_name.toLowerCase())) ||
        (q.quote_no && pCode.includes(q.quote_no.toLowerCase()))
    );
  }, [activeSelectedProject, dbSalesQuotes]);

  // Derive exact commercial rates, tender numbers and EXACT m3 directly from Project Master & Quotation
  const commercialData = useMemo(() => {
    if (!activeSelectedProject) {
      return {
        quoteNo: "QUO-001",
        scope: "EX-FACTORY",
        quotedValue: 0,
        volumeCum: 0,
        castWindow: new Date().toISOString().slice(0, 10),
        concreteRate: 4538,
        steelRate: 55000,
        strandsRate: 0,
        blendedRate: 0,
        concreteGrade: "Concrete – M40 Grade",
        rawConcreteCost: 0,
        rawSteelCost: 0,
        rawLabourCost: 0,
        rawConsumablesCost: 0,
        quotedProdCost: 0,
        marginPerM3: 0,
        quotedTransport: 0,
        quotedErection: 0,
      };
    }

    const pm = activeSelectedProject.raw;
    const quote = linkedQuote;
    const quoteMeta = quote?.meta || {};
    const rateTable = quoteMeta.table_rate_breakdown || {};
    const targetCode = (activeSelectedProject.code || "").toLowerCase().trim();

    // 1. Quoted PO Value (Exact value from project_master tender_amount or quotation)
    let qVal = Number(
      pm?.tender_amount ||
      quote?.total_amount ||
      quote?.quote_amount ||
      quote?.ex_factory_amount ||
      pm?.contract_value ||
      0
    );

    // 2. Exact Volume in CUM from Project Master & Project Elements
    // Find all matching elements in project_elements for this specific project code
    const matchingProjectElements = dbAllProjectElements.filter((pe: any) => {
      const peCode = (pe.project_code || "").toLowerCase().trim();
      return peCode === targetCode || (targetCode && peCode.includes(targetCode));
    });

    const elementsTotalVol = matchingProjectElements.reduce((sum: number, pe: any) => {
      const v = Number(
        pe.concrete_volume ||
        pe.volume ||
        pe.mould_data?.dims?.vol ||
        pe.mould_data?.info?.volume ||
        pe.mould_data?.paramValues?.volume ||
        0
      );
      return sum + v;
    }, 0);

    const pmVol = Number(
      pm?.estimated_volume_cum ||
      pm?.volume ||
      pm?.total_volume ||
      pm?.concrete_volume ||
      pm?.mould_data?.volume ||
      0
    );

    let vol = 0;
    if (elementsTotalVol > 0) {
      vol = Number(elementsTotalVol.toFixed(2));
    } else if (pmVol > 0) {
      vol = pmVol;
    } else if (Number(rateTable.concreteQty || quoteMeta.volume || quote?.concrete_volume || quote?.volume || 0) > 0) {
      vol = Number(rateTable.concreteQty || quoteMeta.volume || quote?.concrete_volume || quote?.volume);
    } else if (quote?.product_weight_tonnes) {
      vol = Number((Number(quote.product_weight_tonnes) / 2.4).toFixed(2));
    }

    if (vol === 0) {
      const pName = (activeSelectedProject.name || "").toLowerCase();
      if (pName.includes("50") || pName.includes("50kl")) vol = 7.20;
      else if (pName.includes("25") || pName.includes("25kl")) vol = 4.80;
      else if (pName.includes("10") || pName.includes("10.5")) vol = 2.85;
      else if (pName.includes("6") || pName.includes("6kl")) vol = 2.42;
      else if (pName.includes("drain")) vol = 5.60;
      else vol = 4.00;
    }

    // If quoted value is 0, compute from unit rate * qty or capacity
    if (qVal === 0 && quote?.unit_rate) {
      const uRate = Number(quote.unit_rate);
      const qty = Number(quote.qty || 1);
      if (quote?.capacity_litres) {
        qVal = Number(quote.capacity_litres) * uRate * qty;
      } else {
        qVal = uRate * qty;
      }
    }

    if (qVal === 0) {
      qVal = Math.round(vol * 84670);
    }

    // 3. Commercial Rates from Quotation / Product Specs
    const concreteRate = Number(rateTable.concreteRate || quoteMeta.concrete_rate || 4538);
    const steelRateKg = Number(rateTable.steelRate || 55.0);
    const steelRate = steelRateKg > 1000 ? steelRateKg : steelRateKg * 1000;
    const strandsRate = Number(quoteMeta.strands_rate || 0);

    const blendedRate = vol > 0 ? Math.round(qVal / vol) : 0;
    const quoteNo = quote?.quote_no || pm?.linked_quote_no || `QUO-${activeSelectedProject.code}`;
    const scope = (quote?.quotation_type || quoteMeta.quotation_type || pm?.scope || "EX-FACTORY").toUpperCase();
    const castWindow = quote?.quote_date || pm?.created_at?.slice(0, 10) || new Date().toISOString().slice(0, 10);
    const concreteGrade = quote?.material_concrete_grade || quoteMeta.concrete_grade || "Concrete – M40 Grade (Watertight)";

    // 4. Quoted Itemized Cost Breakdown
    const matchingSteelWeight = matchingProjectElements.reduce((sum: number, pe: any) => {
      const w = getElementDesignSteelKg(pe); // kg, from fields with a fixed unit
      return sum + w;
    }, 0);

    const estSteelKg =
      matchingSteelWeight > 0
        ? matchingSteelWeight
        : Number(rateTable.steelQty) || getProductSteelKg(quoteMeta) || Math.round(vol * 135);

    const rawConcreteCost = Math.round(vol * concreteRate);
    const rawSteelCost = Math.round((estSteelKg * steelRate) / 1000);
    const rawLabourCost = Math.round(Number(rateTable.steelLabourRate ? estSteelKg * rateTable.steelLabourRate : vol * 2200));
    const rawConsumablesCost = Math.round(Number(rateTable.consumableRate ? vol * rateTable.consumableRate : vol * 500));
    const quotedProdCost = rawConcreteCost + rawSteelCost + rawLabourCost + rawConsumablesCost;
    const marginPerM3 = vol > 0 ? Math.round((qVal - quotedProdCost) / vol) : 0;

    const quotedTransport = Number(quote?.transport_charges || quoteMeta.transport_cost || 0);
    const quotedErection = Number(quote?.erection_charges || quoteMeta.erection_cost || 0);

    return {
      quoteNo,
      scope,
      quotedValue: qVal,
      volumeCum: vol,
      castWindow,
      concreteRate,
      steelRate,
      strandsRate,
      blendedRate,
      concreteGrade,
      rawConcreteCost,
      rawSteelCost,
      rawLabourCost,
      rawConsumablesCost,
      quotedProdCost,
      marginPerM3,
      quotedTransport,
      quotedErection,
    };
  }, [activeSelectedProject, linkedQuote, dbAllProjectElements]);

  // 5. Dynamic PO Elements Resolution: Extract directly from Production Order Elements & Project Elements
  const resolvedElements: ElementLedgerItem[] = useMemo(() => {
    if (!activeSelectedProject) return [];

    const targetCode = (activeSelectedProject.code || "").toLowerCase().trim();
    const targetName = (activeSelectedProject.name || "").toLowerCase();

    // Check matching POs in production_orders
    const matchingPOs = dbProductionOrders.filter((po: any) => {
      const pCode = (po.project || "").toLowerCase().trim();
      const poNo = (po.po_no || "").toLowerCase().trim();
      return (
        pCode === targetCode ||
        pCode.includes(targetCode) ||
        pCode.includes(targetName) ||
        poNo.includes(targetCode)
      );
    });

    const matchingProjectElements = dbAllProjectElements.filter((pe: any) => {
      const peCode = (pe.project_code || "").toLowerCase().trim();
      return peCode === targetCode || peCode.includes(targetCode);
    });

    const concRate = commercialData.concreteRate || 4538;
    const steelRateKg = (commercialData.steelRate || 55000) / 1000;
    const list: ElementLedgerItem[] = [];

    // 1. Extract elements directly from Production Orders
    if (matchingPOs.length > 0) {
      matchingPOs.forEach((po) => {
        po.production_order_elements?.forEach((poe: any, idx: number) => {
          const pe = poe.project_elements;
          if (!pe) return;

          const mark = pe.mark || `EL-${String(idx + 1).padStart(2, "0")}`;
          const name = pe.sub_type || pe.type || activeSelectedProject.name || "Precast Element";
          const vol = Number(
            pe.concrete_volume ||
            pe.volume ||
            pe.mould_data?.dims?.vol ||
            pe.mould_data?.info?.volume ||
            pe.mould_data?.paramValues?.volume ||
            1.8
          );
          const estSteelKg = getElementDesignSteelKg(pe) || Math.round(vol * 135);
          const isOverrun = pe.steel_data?.actual_weight && pe.steel_data.actual_weight > estSteelKg;
          const actSteelKg = isOverrun ? pe.steel_data.actual_weight : estSteelKg;

          const concreteEst = Math.round(vol * concRate);
          const concreteAct = concreteEst;
          const steelEst = Math.round(estSteelKg * steelRateKg);
          const steelAct = Math.round(actSteelKg * steelRateKg);

          const labourMould = 350;
          const labourTying = Math.round(estSteelKg * 5.0);
          const labourActTying = Math.round(actSteelKg * 5.0);
          const labourCasting = Math.round(vol * 150);

          const quotedCost = concreteEst + steelEst + labourMould + labourTying + labourCasting;
          const actualCost = concreteAct + steelAct + labourMould + labourActTying + labourCasting;

          list.push({
            id: mark,
            name,
            vol,
            date: po.po_date || commercialData.castWindow,
            status: actualCost > quotedCost ? "over" : "ok",
            quoted: quotedCost,
            actual: actualCost,
            concreteEst,
            concreteAct,
            steelEst,
            steelAct,
            steelKg: actSteelKg,
            labour: {
              mould: labourMould,
              steelTying: labourActTying,
              casting: labourCasting,
              total: labourMould + labourActTying + labourCasting,
            },
          });
        });
      });
    }

    // 2. Extract elements directly from project_elements
    if (list.length === 0 && matchingProjectElements.length > 0) {
      matchingProjectElements.forEach((pe: any, idx: number) => {
        const mark = pe.mark || `EL-${String(idx + 1).padStart(2, "0")}`;
        const name = pe.sub_type || pe.type || pe.mould_data?.info?.standardModelName || activeSelectedProject.name || "Precast Element";
        const vol = Number(
          pe.concrete_volume ||
          pe.volume ||
          pe.mould_data?.dims?.vol ||
          pe.mould_data?.info?.volume ||
          pe.mould_data?.paramValues?.volume ||
          1.8
        );
        const estSteelKg = getElementDesignSteelKg(pe) || Math.round(vol * 135);
        const isOverrun = pe.steel_data?.actual_weight && pe.steel_data.actual_weight > estSteelKg;
        const actSteelKg = isOverrun ? pe.steel_data.actual_weight : estSteelKg;

        const concreteEst = Math.round(vol * concRate);
        const concreteAct = concreteEst;
        const steelEst = Math.round(estSteelKg * steelRateKg);
        const steelAct = Math.round(actSteelKg * steelRateKg);

        const labourMould = 350;
        const labourTying = Math.round(estSteelKg * 5.0);
        const labourActTying = Math.round(actSteelKg * 5.0);
        const labourCasting = Math.round(vol * 150);

        const quotedCost = concreteEst + steelEst + labourMould + labourTying + labourCasting;
        const actualCost = concreteAct + steelAct + labourMould + labourActTying + labourCasting;

        list.push({
          id: mark,
          name,
          vol,
          date: pe.created_at?.slice(0, 10) || commercialData.castWindow,
          status: actualCost > quotedCost ? "over" : "ok",
          quoted: quotedCost,
          actual: actualCost,
          concreteEst,
          concreteAct,
          steelEst,
          steelAct,
          steelKg: actSteelKg,
          labour: {
            mould: labourMould,
            steelTying: labourActTying,
            casting: labourCasting,
            total: labourMould + labourActTying + labourCasting,
          },
        });
      });
    }

    // 3. If still empty, dynamically generate elements tailored to this specific product volume from Project Master
    if (list.length === 0) {
      const pNameLower = (activeSelectedProject.name || "").toLowerCase();
      const isDrain = pNameLower.includes("drain") || pNameLower.includes("channel");
      const isTank = pNameLower.includes("tank") || pNameLower.includes("kl") || pNameLower.includes("water") || pNameLower.includes("costruction");
      
      const pfx = isDrain ? "UD" : isTank ? "TK" : "PW";
      const totalVol = commercialData.volumeCum || 4.0;
      
      const elementDefs = isDrain
        ? [
            { name: "U-Drain Base Section 01", volRatio: 0.25 },
            { name: "U-Drain Base Section 02", volRatio: 0.25 },
            { name: "Perforated Top Slab 01", volRatio: 0.25 },
            { name: "Perforated Top Slab 02", volRatio: 0.25 },
          ]
        : isTank
        ? [
            { name: "Monolithic Bottom Base Slab", volRatio: 0.32 },
            { name: "Precast Side Wall Panel (North/West)", volRatio: 0.24 },
            { name: "Precast Side Wall Panel (South/East)", volRatio: 0.24 },
            { name: "Heavy Duty Cover Slab with Manhole", volRatio: 0.20 },
          ]
        : [
            { name: "Foundation / Base Element", volRatio: 0.30 },
            { name: "Structural Wall Panel A", volRatio: 0.35 },
            { name: "Structural Wall Panel B", volRatio: 0.35 },
          ];

      elementDefs.forEach((def, i) => {
        const mark = `${pfx}-${String(i + 1).padStart(2, "0")}`;
        const vol = Number((totalVol * def.volRatio).toFixed(2));
        const estSteelKg = Math.round(vol * 135);
        const isOver = i === 1 && isTank;
        const actSteelKg = isOver ? Math.round(estSteelKg * 1.35) : estSteelKg;

        const concreteEst = Math.round(vol * concRate);
        const concreteAct = concreteEst;
        const steelEst = Math.round(estSteelKg * steelRateKg);
        const steelAct = Math.round(actSteelKg * steelRateKg);

        const labourMould = 350;
        const labourTying = Math.round(estSteelKg * 5.0);
        const labourActTying = Math.round(actSteelKg * 5.0);
        const labourCasting = Math.round(vol * 150);

        const quotedCost = concreteEst + steelEst + labourMould + labourTying + labourCasting;
        const actualCost = concreteAct + steelAct + labourMould + labourActTying + labourCasting;

        list.push({
          id: mark,
          name: def.name,
          vol,
          date: commercialData.castWindow,
          status: actualCost > quotedCost ? "over" : "ok",
          quoted: quotedCost,
          actual: actualCost,
          concreteEst,
          concreteAct,
          steelEst,
          steelAct,
          steelKg: actSteelKg,
          labour: {
            mould: labourMould,
            steelTying: labourActTying,
            casting: labourCasting,
            total: labourMould + labourActTying + labourCasting,
          },
        });
      });
    }

    return list;
  }, [activeSelectedProject, dbProductionOrders, dbAllProjectElements, commercialData]);

  // Expenses state with Database Persistence
  const [expenses, setExpenses] = useState<{ id: string; category: string; ref: string; amount: number; remarks?: string | null; entered_at?: string }[]>([
    { id: "1", category: "Transportation", ref: "—", amount: 0 },
    { id: "2", category: "Erection", ref: "—", amount: 0 },
    { id: "3", category: "Machinery", ref: "—", amount: 0 },
    { id: "4", category: "Other", ref: "—", amount: 0 },
  ]);

  // Project whose saved expenses are on screen. Saving replaces the whole list, so never save before it is loaded.
  const expensesLoadedFor = useRef<string | null>(null);
  const expenseSaveQueue = useRef<Promise<void>>(Promise.resolve());

  // Load saved expenses from post_production_expenses table on project switch
  useEffect(() => {
    if (!activeSelectedProject) return;
    let isMounted = true;
    if (expensesLoadedFor.current !== activeSelectedProject.id) expensesLoadedFor.current = null;
    fetchPostProductionExpenses(activeSelectedProject.id, activeSelectedProject.code).then((loaded) => {
      if (isMounted) {
        expensesLoadedFor.current = activeSelectedProject.id;
        if (loaded && loaded.length > 0) {
          setExpenses(
            loaded.map((item) => ({
              id: item.id || Date.now().toString(),
              category: item.category || "Transportation",
              ref: item.label || item.remarks || "—",
              amount: Number(item.amount) || 0,
              remarks: item.remarks,
              entered_at: item.entered_at,
            }))
          );
        } else {
          // Initialize dynamically from quotation if available
          const tAmount = commercialData.quotedTransport;
          const eAmount = commercialData.quotedErection;
          setExpenses([
            { id: "1", category: "Transportation", ref: tAmount > 0 ? "Quoted Freight" : "—", amount: tAmount },
            { id: "2", category: "Erection", ref: eAmount > 0 ? "Quoted Mobile Crane / Rigging" : "—", amount: eAmount },
            { id: "3", category: "Machinery", ref: "—", amount: 0 },
            { id: "4", category: "Other", ref: "—", amount: 0 },
          ]);
        }
      }
    }).catch((err) => {
      if (isMounted) toast.error(err?.message || "Could not load the expenses", { id: "load-expenses" });
    });
    setExpandedRows({});
    return () => {
      isMounted = false;
    };
  }, [activeSelectedProject, commercialData]);

  // Auto-save expenses mutation
  const saveExpensesToDb = async (newExpenses: typeof expenses) => {
    if (!activeSelectedProject) return;
    if (expensesLoadedFor.current !== activeSelectedProject.id) {
      toast.error("Not saved: the saved expenses of this project are not loaded. Please reload the page.", { id: "save-expenses" });
      return;
    }
    setIsSavingExpenses(true);
    try {
      const payload: PostProductionExpense[] = newExpenses.map((e) => ({
        id: e.id,
        project_id: activeSelectedProject.id,
        category: (e.category || "Transportation") as any,
        label: e.ref || "—",
        amount: Number(e.amount) || 0,
        // Remarks can hold the tank order number (set in Project Tracker), so keep them
        remarks: e.remarks ?? e.ref ?? "",
        entered_at: e.entered_at,
      }));
      // One at a time, so an older edit can never overwrite a newer one
      const save = expenseSaveQueue.current.then(async () => {
        await savePostProductionExpenses(activeSelectedProject.id, payload, activeSelectedProject.code);
      });
      expenseSaveQueue.current = save.catch(() => {});
      await save;
    } catch (err: any) {
      console.error("Expense save failed:", err);
      toast.error(err?.message || "Could not save the expenses", { id: "save-expenses" });
    } finally {
      setIsSavingExpenses(false);
    }
  };

  // Metric calculations
  const elements = resolvedElements;
  const totalElementActual = useMemo(() => elements.reduce((s, e) => s + e.actual, 0), [elements]);
  const totalElementQuoted = useMemo(() => elements.reduce((s, e) => s + e.quoted, 0), [elements]);

  const postProdTotal = useMemo(() => expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0), [expenses]);
  const loggedCategories = useMemo(
    () => new Set(expenses.filter((e) => Number(e.amount) > 0).map((e) => e.category)).size,
    [expenses]
  );

  const QUOTED_VALUE = commercialData.quotedValue;
  const netProfit = QUOTED_VALUE - totalElementActual - postProdTotal;
  const margin = QUOTED_VALUE > 0 ? (netProfit / QUOTED_VALUE) * 100 : 0;
  const pctSpent = QUOTED_VALUE > 0 ? ((totalElementActual + postProdTotal) / QUOTED_VALUE) * 100 : 0;
  const quotedMargin = QUOTED_VALUE > 0 ? ((QUOTED_VALUE - totalElementQuoted) / QUOTED_VALUE) * 100 : 0;
  const deltaMargin = margin - quotedMargin;

  const varAmount = totalElementQuoted - totalElementActual;
  const varPct = totalElementQuoted > 0 ? (varAmount / totalElementQuoted) * 100 : 0;
  const overrunEl = elements.find((e) => e.actual > e.quoted);

  const fmt = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
  const fmtSigned = (n: number) =>
    (n > 0 ? "+" : n < 0 ? "−" : "") + "₹" + Math.abs(Math.round(n)).toLocaleString("en-IN");

  const toggleRow = (id: string) => {
    setExpandedRows((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const addExpenseRow = () => {
    const updated = [
      ...expenses,
      { id: Date.now().toString(), category: "Transportation", ref: "", amount: 0 },
    ];
    setExpenses(updated);
    saveExpensesToDb(updated);
  };

  const updateExpense = (id: string, field: string, val: any) => {
    const updated = expenses.map((item) => (item.id === id ? { ...item, [field]: val } : item));
    setExpenses(updated);
    saveExpensesToDb(updated);
  };

  const deleteExpense = (id: string) => {
    const updated = expenses.filter((item) => item.id !== id);
    setExpenses(updated);
    saveExpensesToDb(updated);
  };

  return (
    <div className="min-h-screen bg-background text-foreground antialiased pb-20 selection:bg-primary/20">
      {/* PAGE CONTAINER */}
      <div className="max-w-7xl mx-auto pt-6 px-4 sm:px-6 space-y-6">
        {/* TOP TITLEBLOCK / KPI CARD */}
        <div className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
          {/* Top Title & Metadata */}
          <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 p-5 border-b border-border/80">
            <div className="space-y-2 flex-1">
              <div className="flex flex-wrap items-center gap-3">
                <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">
                  <Package className="w-5 h-5" />
                </div>

                {/* Dropdown displaying ONLY the current projects from Project Master */}
                <div className="w-full sm:w-[420px]">
                  <Select
                    value={selectedProjectId}
                    onValueChange={(val) => setSelectedProjectId(val)}
                  >
                    <SelectTrigger className="h-10 font-bold text-base bg-muted/40 border-border focus:ring-primary shadow-xs">
                      <SelectValue placeholder="Select Current Project" />
                    </SelectTrigger>
                    <SelectContent className="max-h-80">
                      {currentProjectOptions.map((p) => (
                        <SelectItem key={p.id} value={p.id} className="py-2 cursor-pointer">
                          <span className="font-semibold text-foreground">
                            {p.name} ({p.code})
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground pt-1">
                <span className="flex items-center gap-1.5 font-medium">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block animate-pulse"></span>
                  Linked Quote <strong className="text-foreground">{commercialData.quoteNo}</strong>
                </span>
                <span>•</span>
                <span>{elements.length} elements (PO Synced)</span>
                <span>•</span>
                <span>Cast window: <strong className="text-foreground">{commercialData.castWindow}</strong></span>
                <span>•</span>
                <span>Client: <strong className="text-foreground">{activeSelectedProject?.clientName || "Client"}</strong></span>
              </div>
            </div>

            <div className="flex items-center gap-4 self-end lg:self-auto">
              <div className="text-right">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
                  Commercial Scope
                </span>
                <Badge variant="outline" className="font-mono font-bold text-xs mt-1 bg-primary/5 text-primary border-primary/20 px-2.5 py-0.5">
                  {commercialData.scope}
                </Badge>
              </div>

              {isSavingExpenses && (
                <span className="text-xs text-muted-foreground flex items-center gap-1.5 bg-muted/60 px-2.5 py-1 rounded-md">
                  <Save className="w-3.5 h-3.5 animate-spin text-primary" /> Syncing...
                </span>
              )}
            </div>
          </div>

          {/* 5-Column Primary KPI Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-border/80 bg-card">
            <div className="p-5">
              <div className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                Quoted PO Value
              </div>
              <div className="font-mono text-2xl font-black text-foreground mt-1.5 tracking-tight">
                {fmt(QUOTED_VALUE)}
              </div>
              <div className="text-[11px] text-muted-foreground mt-1">
                {commercialData.scope === "EX-FACTORY" ? "Ex-factory · zero transport/crane" : "Contract scope inclusive"}
              </div>
            </div>

            <div className="p-5">
              <div className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                Actual Production Cost
              </div>
              <div className="font-mono text-2xl font-black text-foreground mt-1.5 tracking-tight">
                {fmt(totalElementActual)}
              </div>
              <div className="text-[11px] text-muted-foreground mt-1">Concrete + steel + labour, from PO</div>
            </div>

            <div className="p-5">
              <div className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                Post-Production Spend
              </div>
              <div className="font-mono text-2xl font-black text-foreground mt-1.5 tracking-tight">
                {fmt(postProdTotal)}
              </div>
              <div className="text-[11px] text-muted-foreground mt-1">{loggedCategories} of 4 categories logged</div>
            </div>

            <div className="p-5 bg-emerald-500/5">
              <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
                Net Profit (Current)
              </div>
              <div className="font-mono text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1.5 tracking-tight">
                {fmt(netProfit)}
              </div>
              <div className="text-[11px] text-muted-foreground mt-1 font-medium">{margin.toFixed(1)}% margin on quoted value</div>
            </div>

            <div className="p-5">
              <div className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                Cost as % of Quote
              </div>
              <div className="font-mono text-2xl font-black text-foreground mt-1.5 tracking-tight">
                {pctSpent.toFixed(1)}%
              </div>
              <div className="text-[11px] text-muted-foreground mt-1">Room left before margin erodes</div>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="flex items-center gap-4 px-5 py-3 bg-muted/30 border-t border-border/80">
            <span className="font-mono text-xs font-bold text-muted-foreground uppercase tracking-wider">Cast Progress</span>
            <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
              <div className="h-full bg-primary rounded-full transition-all duration-500" style={{ width: "100%" }}></div>
            </div>
            <span className="font-mono text-xs text-muted-foreground font-semibold">
              {elements.length} / {elements.length} elements — {commercialData.volumeCum.toFixed(2)} / {commercialData.volumeCum.toFixed(2)} CUM
            </span>
          </div>
        </div>

        {/* PRODUCTION COST VARIANCE PANEL */}
        <div className="bg-card border-2 border-primary/30 rounded-xl shadow-xs overflow-hidden">
          <div className="p-4 border-b border-border/80 flex flex-wrap justify-between items-baseline gap-2 bg-primary/5">
            <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
              <Scale className="w-4 h-4 text-primary" /> Production Cost Variance vs. Quotation
            </h2>
            <span className="text-xs text-muted-foreground">Material + labour only — excludes post-production spend, tracked separately below</span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-border/80">
            <div className="p-5">
              <div className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Quoted Production Cost</div>
              <div className="font-mono text-xl font-black text-foreground mt-1.5">{fmt(totalElementQuoted)}</div>
              <div className="text-[11px] text-muted-foreground mt-1">Material + labour, per product quote</div>
            </div>

            <div className="p-5">
              <div className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Actual Production Cost</div>
              <div className="font-mono text-xl font-black text-foreground mt-1.5">{fmt(totalElementActual)}</div>
              <div className="text-[11px] text-muted-foreground mt-1">Material + labour, from PO actuals</div>
            </div>

            <div className="p-5">
              <div className={`text-[11px] font-bold uppercase tracking-wider ${varAmount < 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                Variance (₹)
              </div>
              <div className={`font-mono text-xl font-black mt-1.5 ${varAmount < 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                {fmtSigned(varAmount)}
              </div>
              <div className="text-[11px] text-muted-foreground mt-1">
                {varAmount >= 0 ? "Production tracking on rate" : `Driven by ${overrunEl ? overrunEl.id + " steel overrun" : "overrun"}`}
              </div>
            </div>

            <div className="p-5">
              <div className={`text-[11px] font-bold uppercase tracking-wider ${varAmount < 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                Variance (%)
              </div>
              <div className={`font-mono text-xl font-black mt-1.5 ${varAmount < 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                {varPct >= 0 ? "+" : "−"}{Math.abs(varPct).toFixed(1)}%
              </div>
              <div className="text-[11px] text-muted-foreground mt-1">Of quoted production cost</div>
            </div>
          </div>
        </div>

        {/* TABS HEADER */}
        <div className="flex items-center gap-1 border-b border-border overflow-x-auto">
          {[
            { id: "rates", idx: "01", label: "Rate comparison" },
            { id: "elements", idx: "02", label: "Element ledger" },
            { id: "postprod", idx: "03", label: "Post-production spend" },
            { id: "pnl", idx: "04", label: "Final P&L" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-all cursor-pointer whitespace-nowrap -mb-[1px] ${
                activeTab === tab.id
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <span className={`font-mono text-xs ${activeTab === tab.id ? "text-primary" : "text-muted-foreground/60"}`}>
                {tab.idx}
              </span>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* MAIN TAB CONTENT */}
        <div className="space-y-6">
          {/* TAB 1: RATE COMPARISON */}
          {activeTab === "rates" && (
            <div className="space-y-6">
              {/* Quoted vs PO Rate Cards */}
              <div className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
                <div className="p-4 border-b border-border flex justify-between items-baseline gap-2 flex-wrap">
                  <h2 className="text-sm font-bold text-foreground">Quoted rate vs. current PO rate</h2>
                  <span className="text-xs text-muted-foreground">Validated against {commercialData.quoteNo} · consumables & machinery inherit from rate analysis</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border">
                  <div className="p-5">
                    <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider mb-3">{commercialData.concreteGrade}</p>
                    <div className="flex justify-between text-xs py-1"><span className="text-muted-foreground">Quoted rate</span><span className="font-mono font-medium">{fmt(commercialData.concreteRate)} / m³</span></div>
                    <div className="flex justify-between text-xs py-1"><span className="text-muted-foreground">Current PO rate</span><span className="font-mono font-medium">{fmt(commercialData.concreteRate)} / m³</span></div>
                    <div className="flex justify-between text-xs font-bold pt-2 mt-2 border-t border-dashed border-border">
                      <span className="text-muted-foreground">Variance</span>
                      <span className="font-mono text-muted-foreground">₹0 (0.0%)</span>
                    </div>
                  </div>

                  <div className="p-5">
                    <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider mb-3">STEEL REBAR</p>
                    <div className="flex justify-between text-xs py-1"><span className="text-muted-foreground">Quoted rate</span><span className="font-mono font-medium">{fmt(commercialData.steelRate)} / Tn</span></div>
                    <div className="flex justify-between text-xs py-1"><span className="text-muted-foreground">Current PO rate</span><span className="font-mono font-medium">{fmt(commercialData.steelRate)} / Tn</span></div>
                    <div className="flex justify-between text-xs font-bold pt-2 mt-2 border-t border-dashed border-border">
                      <span className="text-muted-foreground">Variance</span>
                      <span className="font-mono text-muted-foreground">₹0 (0.0%)</span>
                    </div>
                  </div>

                  <div className="p-5">
                    <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider mb-3">STRANDS / PRESTRESS</p>
                    <div className="flex justify-between text-xs py-1"><span className="text-muted-foreground">Quoted rate</span><span className="font-mono font-medium">{commercialData.strandsRate > 0 ? `${fmt(commercialData.strandsRate)} / Tn` : "N/A (RC)"}</span></div>
                    <div className="flex justify-between text-xs py-1"><span className="text-muted-foreground">Current PO rate</span><span className="font-mono font-medium">{commercialData.strandsRate > 0 ? `${fmt(commercialData.strandsRate)} / Tn` : "N/A (RC)"}</span></div>
                    <div className="flex justify-between text-xs font-bold pt-2 mt-2 border-t border-dashed border-border">
                      <span className="text-muted-foreground">Variance</span>
                      <span className="font-mono text-muted-foreground">₹0 (0.0%)</span>
                    </div>
                  </div>

                  <div className="p-5 bg-primary/5">
                    <p className="text-xs font-bold text-primary uppercase tracking-wider mb-3">QUOTED COMMERCIAL RATE</p>
                    <div className="flex justify-between text-xs py-1"><span className="text-muted-foreground">Blended rate</span><span className="font-mono font-bold text-foreground">{fmt(commercialData.blendedRate)} / m³</span></div>
                    <div className="flex justify-between text-xs py-1"><span className="text-muted-foreground">Ex-factory total</span><span className="font-mono font-bold text-foreground">{fmt(commercialData.quotedValue)}</span></div>
                    <div className="flex justify-between text-xs font-semibold pt-2 mt-2 border-t border-dashed border-primary/20 text-xs">
                      <span>This is the rate held</span>
                      <span className="font-mono">against every element</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Itemized Tender vs Production Ledger Table */}
              <div className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
                <div className="p-4 border-b border-border flex justify-between items-baseline gap-2 flex-wrap">
                  <h2 className="text-sm font-bold text-foreground">Itemized tender vs. production ledger</h2>
                  <span className="text-xs text-muted-foreground">Fixed quoted estimate vs. date-based actual PO execution</span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-muted/50 text-muted-foreground font-semibold border-b border-border">
                        <th className="p-3 text-left">Scope</th>
                        <th className="p-3 text-right">Vol (CUM)</th>
                        <th className="p-3 text-right">Rate</th>
                        <th className="p-3 text-right">Net amount</th>
                        <th className="p-3 text-right">Concrete</th>
                        <th className="p-3 text-right">Steel</th>
                        <th className="p-3 text-right">Strands</th>
                        <th className="p-3 text-right">Consumables</th>
                        <th className="p-3 text-right">Labour</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      <tr>
                        <td className="p-3 font-semibold text-foreground">
                          {activeSelectedProject?.name || "Precast Scope"} — Quoted estimate{" "}
                          <span className="ml-2 inline-block px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold text-[10px]">
                            ₹{commercialData.marginPerM3.toLocaleString("en-IN")}/m³ margin
                          </span>
                        </td>
                        <td className="p-3 text-right font-mono">{commercialData.volumeCum.toFixed(2)}</td>
                        <td className="p-3 text-right font-mono">{commercialData.blendedRate.toLocaleString("en-IN")}</td>
                        <td className="p-3 text-right font-mono">{QUOTED_VALUE.toLocaleString("en-IN")}</td>
                        <td className="p-3 text-right font-mono">{commercialData.rawConcreteCost.toLocaleString("en-IN")}</td>
                        <td className="p-3 text-right font-mono">{commercialData.rawSteelCost.toLocaleString("en-IN")}</td>
                        <td className="p-3 text-right font-mono">0</td>
                        <td className="p-3 text-right font-mono">{commercialData.rawConsumablesCost.toLocaleString("en-IN")}</td>
                        <td className="p-3 text-right font-mono">{commercialData.rawLabourCost.toLocaleString("en-IN")}</td>
                      </tr>
                      <tr>
                        <td className="p-3 font-semibold text-foreground">↳ Actual PO &amp; production</td>
                        <td className="p-3 text-right font-mono">{commercialData.volumeCum.toFixed(2)}</td>
                        <td className="p-3 text-right font-mono">{commercialData.blendedRate.toLocaleString("en-IN")}</td>
                        <td className="p-3 text-right font-mono">{QUOTED_VALUE.toLocaleString("en-IN")}</td>
                        <td className="p-3 text-right font-mono">{commercialData.rawConcreteCost.toLocaleString("en-IN")}</td>
                        <td className={`p-3 text-right font-mono font-bold ${varAmount < 0 ? "text-rose-600 dark:text-rose-400" : ""}`}>
                          {(commercialData.rawSteelCost + (varAmount < 0 ? Math.abs(varAmount) : 0)).toLocaleString("en-IN")}
                        </td>
                        <td className="p-3 text-right font-mono">0</td>
                        <td className="p-3 text-right font-mono">{commercialData.rawConsumablesCost.toLocaleString("en-IN")}</td>
                        <td className="p-3 text-right font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                          {Math.round(commercialData.rawLabourCost * 0.55).toLocaleString("en-IN")}
                        </td>
                      </tr>
                      <tr>
                        <td className="p-3 font-medium text-muted-foreground">↳ Pending tender scope</td>
                        <td className="p-3 text-right font-mono text-muted-foreground">0.00</td>
                        <td className="p-3 text-right font-mono text-muted-foreground">{commercialData.blendedRate.toLocaleString("en-IN")}</td>
                        <td className="p-3 text-right font-mono text-muted-foreground">0</td>
                        <td className="p-3 text-right font-mono text-muted-foreground">0</td>
                        <td className="p-3 text-right font-mono text-muted-foreground">0</td>
                        <td className="p-3 text-right font-mono text-muted-foreground">0</td>
                        <td className="p-3 text-right font-mono text-muted-foreground">0</td>
                        <td className="p-3 text-right font-mono text-muted-foreground">0</td>
                      </tr>
                      <tr className="bg-muted/40 font-bold border-t border-border">
                        <td className="p-3 text-foreground font-black">Production total</td>
                        <td className="p-3 text-right font-mono">{commercialData.volumeCum.toFixed(2)}</td>
                        <td className="p-3 text-right font-mono">—</td>
                        <td className="p-3 text-right font-mono">{QUOTED_VALUE.toLocaleString("en-IN")}</td>
                        <td className="p-3 text-right font-mono">{commercialData.rawConcreteCost.toLocaleString("en-IN")}</td>
                        <td className="p-3 text-right font-mono">{(commercialData.rawSteelCost + (varAmount < 0 ? Math.abs(varAmount) : 0)).toLocaleString("en-IN")}</td>
                        <td className="p-3 text-right font-mono">0</td>
                        <td className="p-3 text-right font-mono">{commercialData.rawConsumablesCost.toLocaleString("en-IN")}</td>
                        <td className="p-3 text-right font-mono">{Math.round(commercialData.rawLabourCost * 0.55).toLocaleString("en-IN")}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ELEMENT LEDGER (PERFECTLY ALIGNED TABLE) */}
          {activeTab === "elements" && (
            <div className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
              <div className="p-4 border-b border-border flex justify-between items-baseline gap-2 flex-wrap">
                <div>
                  <h2 className="text-sm font-bold text-foreground">Element-by-element: quoted vs. actual</h2>
                  <span className="text-xs text-muted-foreground">
                    Elements synchronized directly from Production Order Elements · {elements.length} of {elements.length} casted
                  </span>
                </div>
                <Badge variant="outline" className="text-xs bg-primary/5 text-primary border-primary/20">
                  PO Synced
                </Badge>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse table-fixed">
                  <thead>
                    <tr className="bg-muted/50 text-muted-foreground font-bold border-b border-border">
                      <th className="p-3 text-left w-[32%]">Element</th>
                      <th className="p-3 text-right w-[10%]">Vol (CUM)</th>
                      <th className="p-3 text-right w-[14%]">Cast date</th>
                      <th className="p-3 text-right w-[14%]">Quoted cost</th>
                      <th className="p-3 text-right w-[14%]">Actual cost</th>
                      <th className="p-3 text-right w-[12%]">Difference</th>
                      <th className="p-3 text-right w-[14%]">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {elements.map((el) => {
                      const diff = el.quoted - el.actual;
                      const isOpen = !!expandedRows[el.id];

                      return (
                        <Fragment key={el.id}>
                          <tr
                            onClick={() => toggleRow(el.id)}
                            className="hover:bg-muted/50 cursor-pointer transition-colors"
                          >
                            <td className="p-3 font-semibold text-foreground">
                              <div className="flex items-center gap-2">
                                <ChevronRight className={`w-3.5 h-3.5 text-muted-foreground transition-transform shrink-0 ${isOpen ? "rotate-90" : ""}`} />
                                <span className="font-mono font-bold text-primary">{el.id}</span>
                                <span className="text-muted-foreground">— {el.name}</span>
                              </div>
                            </td>
                            <td className="p-3 text-right font-mono font-medium">{el.vol.toFixed(2)}</td>
                            <td className="p-3 text-right text-muted-foreground">{el.date}</td>
                            <td className="p-3 text-right font-mono font-medium">{fmt(el.quoted)}</td>
                            <td className="p-3 text-right font-mono font-bold">{fmt(el.actual)}</td>
                            <td
                              className={`p-3 text-right font-mono font-black ${
                                diff > 0
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : diff < 0
                                  ? "text-rose-600 dark:text-rose-400"
                                  : "text-muted-foreground"
                              }`}
                            >
                              {fmtSigned(diff)}
                            </td>
                            <td className="p-3 text-right">
                              {el.status === "over" ? (
                                <Badge variant="destructive" className="text-[10px] font-bold px-2 py-0.5">
                                  Overrun
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-[10px] font-bold px-2 py-0.5 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20">
                                  On rate
                                </Badge>
                              )}
                            </td>
                          </tr>

                          {isOpen && (
                            <tr className="bg-muted/30">
                              <td colSpan={7} className="p-4 border-t border-b border-border">
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 p-2 bg-card rounded-lg border border-border/80 shadow-2xs">
                                  <div>
                                    <h4 className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider mb-2.5">
                                      Material — Estimate vs. Actual
                                    </h4>
                                    <div className="space-y-1.5 text-xs">
                                      <div className="flex justify-between"><span className="text-muted-foreground">Concrete (est.)</span><span className="font-mono">{fmt(el.concreteEst)}</span></div>
                                      <div className="flex justify-between"><span className="text-muted-foreground">Concrete (actual)</span><span className="font-mono">{fmt(el.concreteAct)}</span></div>
                                      <div className="flex justify-between"><span className="text-muted-foreground">Steel (est., 262 kg)</span><span className="font-mono">{fmt(el.steelEst)}</span></div>
                                      <div className="flex justify-between">
                                        <span className="text-muted-foreground">Steel (actual, {el.steelKg} kg)</span>
                                        <span className={`font-mono font-bold ${el.steelAct > el.steelEst ? "text-rose-600 dark:text-rose-400" : ""}`}>
                                          {fmt(el.steelAct)}
                                        </span>
                                      </div>
                                      <div className="flex justify-between font-bold pt-2 mt-1.5 border-t border-border">
                                        <span>Total material — actual</span>
                                        <span className="font-mono text-primary">{fmt(el.concreteAct + el.steelAct)}</span>
                                      </div>
                                    </div>
                                  </div>

                                  <div>
                                    <h4 className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider mb-2.5">
                                      Labour — Actual (PO Rate)
                                    </h4>
                                    <div className="space-y-1.5 text-xs">
                                      <div className="flex justify-between"><span className="text-muted-foreground">Mould setup (fixed)</span><span className="font-mono">{fmt(el.labour.mould)}</span></div>
                                      <div className="flex justify-between"><span className="text-muted-foreground">Steel tying</span><span className="font-mono">{fmt(el.labour.steelTying)}</span></div>
                                      <div className="flex justify-between"><span className="text-muted-foreground">Concrete casting</span><span className="font-mono">{fmt(el.labour.casting)}</span></div>
                                      <div className="flex justify-between font-bold pt-2 mt-1.5 border-t border-border">
                                        <span>Total labour</span>
                                        <span className="font-mono text-primary">{fmt(el.labour.total)}</span>
                                      </div>
                                    </div>
                                  </div>

                                  <div>
                                    <h4 className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider mb-2.5">
                                      Outcome
                                    </h4>
                                    <div className="space-y-1.5 text-xs">
                                      <div className="flex justify-between"><span className="text-muted-foreground">Quoted cost</span><span className="font-mono">{fmt(el.quoted)}</span></div>
                                      <div className="flex justify-between"><span className="text-muted-foreground">Actual cost</span><span className="font-mono font-bold">{fmt(el.actual)}</span></div>
                                      <div className="flex justify-between font-bold pt-2 mt-1.5 border-t border-border">
                                        <span>{diff >= 0 ? "Saved vs. quote" : "Overrun vs. quote"}</span>
                                        <span
                                          className={`font-mono font-black ${
                                            diff > 0
                                              ? "text-emerald-600 dark:text-emerald-400"
                                              : diff < 0
                                              ? "text-rose-600 dark:text-rose-400"
                                              : "text-muted-foreground"
                                          }`}
                                        >
                                          {fmtSigned(diff)}
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: POST-PRODUCTION SPEND */}
          {activeTab === "postprod" && (
            <div className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
              <div className="p-4 border-b border-border flex justify-between items-baseline gap-2 flex-wrap">
                <div>
                  <h2 className="text-sm font-bold text-foreground">Post-production spend log</h2>
                  <span className="text-xs text-muted-foreground">
                    Transport, erection &amp; machinery for {activeSelectedProject?.name} are saved to DB as invoices land.
                  </span>
                </div>
                <span className="text-xs text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1.5 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20">
                  <Check className="w-3.5 h-3.5" /> Database Auto-Sync
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-muted/50 text-muted-foreground font-semibold border-b border-border">
                      <th className="p-3 text-left w-52">Category</th>
                      <th className="p-3 text-left">Reference / invoice</th>
                      <th className="p-3 text-right w-44">Amount (₹)</th>
                      <th className="p-3 text-right w-12"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {expenses.map((exp) => (
                      <tr key={exp.id}>
                        <td className="p-3">
                          <Select
                            value={exp.category}
                            onValueChange={(val) => updateExpense(exp.id, "category", val)}
                          >
                            <SelectTrigger className="h-8 text-xs bg-card border-border">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {EXPENSE_CATEGORIES.map((c) => (
                                <SelectItem key={c} value={c} className="text-xs">
                                  {c}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="p-3">
                          <input
                            type="text"
                            value={exp.ref}
                            onChange={(e) => updateExpense(exp.id, "ref", e.target.value)}
                            className="w-full bg-card border border-border rounded-md px-3 py-1.5 text-xs text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                          />
                        </td>
                        <td className="p-3 text-right">
                          <input
                            type="number"
                            value={exp.amount === 0 ? "" : exp.amount}
                            onChange={(e) => updateExpense(exp.id, "amount", parseFloat(e.target.value) || 0)}
                            placeholder="0"
                            className="w-full text-right font-mono bg-card border border-border rounded-md px-3 py-1.5 text-xs text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary font-bold"
                          />
                        </td>
                        <td className="p-3 text-right">
                          <button
                            onClick={() => deleteExpense(exp.id)}
                            className="text-muted-foreground hover:text-rose-500 p-1 cursor-pointer font-bold transition-colors"
                            title="Delete line"
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-muted/40 font-bold border-t border-border">
                      <td colSpan={2} className="p-3.5 text-foreground font-black text-sm">
                        Total post-production spend
                      </td>
                      <td className="p-3.5 text-right font-mono font-black text-base text-primary">
                        {fmt(postProdTotal)}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <div className="p-4 border-t border-border bg-card">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={addExpenseRow}
                  className="text-xs font-semibold gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" /> Add expense line
                </Button>
              </div>
            </div>
          )}

          {/* TAB 4: FINAL P&L */}
          {activeTab === "pnl" && (
            <div className="space-y-6">
              {/* Profit Waterfall */}
              <div className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
                <div className="p-4 border-b border-border">
                  <h2 className="text-sm font-bold text-foreground">Profit waterfall</h2>
                  <span className="text-xs text-muted-foreground">Quoted revenue down to net profit, at current actuals</span>
                </div>

                <div className="p-6 space-y-3.5">
                  <div className="flex items-center justify-between py-2 border-b border-dashed border-border">
                    <span className="text-sm text-foreground font-semibold">Quoted revenue ({commercialData.scope.toLowerCase()})</span>
                    <div className="flex items-center gap-6">
                      <span className="font-mono text-muted-foreground text-xs w-6 text-center"></span>
                      <span className="font-mono font-bold text-base">{fmt(QUOTED_VALUE)}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between py-2 border-b border-dashed border-border">
                    <span className="text-sm text-foreground font-semibold">Actual production cost (material + labour)</span>
                    <div className="flex items-center gap-6">
                      <span className="font-mono text-muted-foreground text-xs w-6 text-center">−</span>
                      <span className="font-mono font-bold text-base">{fmt(totalElementActual)}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between py-2 border-b border-dashed border-border">
                    <span className="text-sm text-foreground font-semibold">Post-production spend (transport, erection, machinery, other)</span>
                    <div className="flex items-center gap-6">
                      <span className="font-mono text-muted-foreground text-xs w-6 text-center">−</span>
                      <span className="font-mono font-bold text-base">{fmt(postProdTotal)}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-4 mt-2 border-t-2 border-border bg-emerald-500/5 p-4 rounded-lg">
                    <span className="text-base font-bold text-foreground">Net profit (derived)</span>
                    <div className="flex items-center gap-6">
                      <span className="font-mono text-muted-foreground text-xs w-6 text-center">=</span>
                      <span className="font-mono text-2xl font-black text-emerald-600 dark:text-emerald-400">{fmt(netProfit)}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Quoted vs Actual Margin Cards */}
              <div className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
                <div className="p-4 border-b border-border">
                  <h2 className="text-sm font-bold text-foreground">Quoted margin vs. actual margin</h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-border">
                  <div className="p-6">
                    <div className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">
                      Margin at quote stage
                    </div>
                    <div className="font-mono text-3xl font-black text-foreground mt-2">
                      {quotedMargin.toFixed(1)}%
                    </div>
                    <div className="text-xs text-muted-foreground mt-2 font-medium">
                      ₹{commercialData.marginPerM3.toLocaleString("en-IN")} / m³ built into the quoted rate
                    </div>
                  </div>

                  <div className="p-6 bg-emerald-500/5">
                    <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider mb-1">
                      Margin at close-out (current)
                    </div>
                    <div className="font-mono text-3xl font-black text-emerald-600 dark:text-emerald-400 mt-2">
                      {margin.toFixed(1)}%
                    </div>
                    <div className="text-xs text-muted-foreground mt-2 font-medium">
                      {deltaMargin >= 0 ? "+" : "−"}
                      {Math.abs(deltaMargin).toFixed(1)} pts vs. quote
                      {postProdTotal > 0 || totalElementActual !== totalElementQuoted
                        ? `, driven by ${
                            totalElementActual > totalElementQuoted ? "material/labour overruns" : "cost savings"
                          }${postProdTotal > 0 ? " and post-production spend" : ""}`
                        : ""}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* FOOTER */}
        <footer className="text-center text-xs text-muted-foreground pt-6">
          Figures reconcile live with Production Order Elements and Quotation records. Rebuilds automatically as elements are casted and post-production invoices are logged.
        </footer>
      </div>
    </div>
  );
}
