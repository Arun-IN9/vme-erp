import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError } from "@/lib/db-errors";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState, useEffect } from "react";
import { FileDown, FileSpreadsheet, RefreshCw, Layers3, CalendarDays, Check, Save } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { exportRowsToExcel } from "@/lib/excel";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export const Route = createFileRoute("/site-daily/reports")({
  head: () => ({ meta: [{ title: "Project Daily Summary & Reports Export · Precast ERP" }] }),
  component: DailyReportsPage,
});

function DailyReportsPage() {
  const qc = useQueryClient();

  // Selected Project state
  const [selectedProjectId, setSelectedProjectId] = useState("all");

  // Date Range (default: current month start to today)
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(1); // First day of current month
    return d.toISOString().split("T")[0];
  });
  const [endDate, setEndDate] = useState(() => new Date().toISOString().split("T")[0]);

  // Track inline edited element counts before save: date string -> numeric string
  const [localErected, setLocalErected] = useState<Record<string, string>>({});

  // Fetch all active projects
  const { data: dbProjects = [] } = useQuery({
    queryKey: ["active_projects_rep"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("project_master").select("*").order("project_name");
      return data || [];
    }
  });

  // Fetch all active sites for fallback cost centre name matching
  const { data: allSites = [] } = useQuery({
    queryKey: ["active_sites_rep"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("site_master").select("*").order("name");
      return data || [];
    }
  });

  // Auto-select first project when projects list loads if none selected
  useEffect(() => {
    if (dbProjects.length > 0 && selectedProjectId === "all") {
      setSelectedProjectId(dbProjects[0].id);
    }
  }, [dbProjects]);

  // Fetch Daily Reports list filtered specifically by selected Project between dates
  const { data: reportDataList = [], isLoading: reportLoading } = useQuery({
    queryKey: ["view_site_daily_reports_list", selectedProjectId, startDate, endDate],
    enabled: !!startDate && !!endDate,
    queryFn: async () => {
      if (!selectedProjectId) return [];

      let ccIds: string[] = [];
      let woIds: string[] = [];
      let matchedSiteId = "";

      if (selectedProjectId !== "all") {
        const proj = dbProjects.find((p: any) => p.id === selectedProjectId);
        
        // 1. Fetch cost centres explicitly assigned to this project ID or matching costcentre names
        const { data: ccData } = await (supabase as any)
          .from("cost_centre_master")
          .select("id, cost_centre, project_id");
        if (ccData && ccData.length > 0) {
          ccIds = ccData
            .filter((c: any) => 
              c.project_id === selectedProjectId || 
              (proj?.site_costcentre && c.cost_centre?.toLowerCase().trim() === proj.site_costcentre.toLowerCase().trim()) ||
              (proj?.factory_costcentre && c.cost_centre?.toLowerCase().trim() === proj.factory_costcentre.toLowerCase().trim())
            )
            .map((c: any) => c.id);
        }

        // 2. Fetch work orders for this project (by project_id or project_code / project_name)
        const { data: woData, error: woError } = await (supabase as any)
          .from("work_orders")
          .select("id, project_id, project_code, project_name");
        if (woError) reportLoadError("work orders of this project", woError);
        if (woData && woData.length > 0) {
          woIds = woData
            .filter((w: any) => 
              w.project_id === selectedProjectId ||
              (proj?.project_code && w.project_code === proj.project_code) ||
              (proj?.project_name && w.project_name === proj.project_name)
            )
            .map((w: any) => w.id);
        }

        // 3. Match site_master if site_costcentre matches site name
        if (proj?.site_costcentre) {
          const ccStr = proj.site_costcentre.toLowerCase().replace(/[-\s]+/g, " ").trim();
          const matchedSite = allSites.find((s: any) => {
            const sn = s.name.toLowerCase().replace(/[-\s]+/g, " ").trim();
            return sn === ccStr;
          });
          if (matchedSite) matchedSiteId = matchedSite.id;
        }

        // IF NO FILTER CRITERIA EXIST FOR THIS PROJECT, RETURN EMPTY REPORT LIST DIRECTLY
        // (Do NOT fetch unfiltered database logs!)
        if (ccIds.length === 0 && woIds.length === 0 && !matchedSiteId) {
          return [];
        }
      }

      // Helper to strictly scope log queries by project
      const applyProjectFilter = (builder: any) => {
        if (selectedProjectId === "all") return builder;

        const conditions: string[] = [];
        if (ccIds.length > 0) conditions.push(`cost_centre_id.in.(${ccIds.join(",")})`);
        if (woIds.length > 0) conditions.push(`wo_id.in.(${woIds.join(",")})`);
        if (matchedSiteId) conditions.push(`site_id.eq.${matchedSiteId}`);

        if (conditions.length > 0) {
          return builder.or(conditions.join(","));
        }
        return builder;
      };

      // Query NMR entries
      let nmrQuery = (supabase as any).from("site_daily_nmr_reports")
        .select("date, amount, cost_centre_id, site_id, wo_id")
        .gte("date", startDate)
        .lte("date", endDate);
      nmrQuery = applyProjectFilter(nmrQuery);
      const { data: nmrLogs, error: nmrError } = await nmrQuery;
      if (nmrError) reportLoadError("NMR costs", nmrError);

      // Query Rate entries
      let rateQuery = (supabase as any).from("site_daily_rate_reports")
        .select("date, amount, cost_centre_id, site_id, wo_id")
        .gte("date", startDate)
        .lte("date", endDate);
      rateQuery = applyProjectFilter(rateQuery);
      const { data: rateLogs, error: rateError } = await rateQuery;
      if (rateError) reportLoadError("rate work costs", rateError);

      // Query Machinery entries
      let machQuery = (supabase as any).from("site_daily_machinery_logs")
        .select("date, amount, cost_centre_id, site_id, wo_id")
        .gte("date", startDate)
        .lte("date", endDate);
      machQuery = applyProjectFilter(machQuery);
      const { data: machLogs, error: machError } = await machQuery;
      if (machError) reportLoadError("machinery costs", machError);

      // Query Store Issue entries
      let storeQuery = (supabase as any).from("site_daily_store_issues")
        .select("date, amount, cost_centre_id, site_id")
        .gte("date", startDate)
        .lte("date", endDate);
      storeQuery = applyProjectFilter(storeQuery);
      const { data: storeLogs, error: storeError } = await storeQuery;
      if (storeError) reportLoadError("store issue costs", storeError);

      // Query Site Daily Reports (elements erected)
      let repQuery = (supabase as any).from("site_daily_reports")
        .select("date, elements_erected, site_id")
        .gte("date", startDate)
        .lte("date", endDate);
      if (selectedProjectId !== "all" && matchedSiteId) {
        repQuery = repQuery.eq("site_id", matchedSiteId);
      }
      const { data: repLogs, error: repError } = await repQuery;
      if (repError) reportLoadError("erected elements", repError);

      // Aggregate per Date for the selected project
      const dateMap = new Map<string, {
        date: string;
        labour_cost: number;
        machinery_cost: number;
        consumable_cost: number;
        total_costs: number;
        elements_erected: number;
        cost_per_element: number;
      }>();

      const allDates = new Set<string>();
      ((nmrLogs || []) as any[]).forEach(r => allDates.add(r.date));
      ((rateLogs || []) as any[]).forEach(r => allDates.add(r.date));
      ((machLogs || []) as any[]).forEach(r => allDates.add(r.date));
      ((storeLogs || []) as any[]).forEach(r => allDates.add(r.date));
      ((repLogs || []) as any[]).forEach(r => allDates.add(r.date));

      allDates.forEach(date => {
        const labour = (((nmrLogs || []) as any[]).filter(r => r.date === date).reduce((sum, r) => sum + Number(r.amount || 0), 0))
                     + (((rateLogs || []) as any[]).filter(r => r.date === date).reduce((sum, r) => sum + Number(r.amount || 0), 0));
        const machinery = ((machLogs || []) as any[]).filter(r => r.date === date).reduce((sum, r) => sum + Number(r.amount || 0), 0);
        const consumable = ((storeLogs || []) as any[]).filter(r => r.date === date).reduce((sum, r) => sum + Number(r.amount || 0), 0);
        const total = labour + machinery + consumable;
        
        const erectedObj = ((repLogs || []) as any[]).find(r => r.date === date);
        const erected = erectedObj ? Number(erectedObj.elements_erected || 0) : 0;
        const cpe = erected > 0 ? total / erected : 0;

        dateMap.set(date, {
          date,
          labour_cost: labour,
          machinery_cost: machinery,
          consumable_cost: consumable,
          total_costs: total,
          elements_erected: erected,
          cost_per_element: cpe
        });
      });

      return Array.from(dateMap.values()).sort((a, b) => b.date.localeCompare(a.date));
    }
  });

  // Save manual elements erected count mutation
  const saveElementsMutation = useMutation({
    mutationFn: async ({ date, qty }: { date: string; qty: number }) => {
      let targetSiteId = allSites[0]?.id || "";
      if (selectedProjectId && selectedProjectId !== "all") {
        const proj = dbProjects.find((p: any) => p.id === selectedProjectId);
        if (proj?.site_costcentre) {
          const ccStr = proj.site_costcentre.toLowerCase().replace(/[-\s]+/g, " ").trim();
          const matchedSite = allSites.find((s: any) => {
            const sn = s.name.toLowerCase().replace(/[-\s]+/g, " ").trim();
            return sn === ccStr;
          });
          if (matchedSite) targetSiteId = matchedSite.id;
        }
      }

      const { data: existing } = await supabase
        .from("site_daily_reports")
        .select("id")
        .eq("site_id", targetSiteId)
        .eq("date", date)
        .maybeSingle();

      if (existing) {
        const { error } = await supabase
          .from("site_daily_reports")
          .update({ elements_erected: qty })
          .eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("site_daily_reports")
          .insert({ site_id: targetSiteId, date: date, elements_erected: qty });
        if (error) throw error;
      }
    },
    onSuccess: (_, variables) => {
      qc.invalidateQueries({ queryKey: ["view_site_daily_reports_list", selectedProjectId, startDate, endDate] });
      toast.success(`Erected count saved for ${variables.date}`);
      setLocalErected(prev => {
        const next = { ...prev };
        delete next[variables.date];
        return next;
      });
    },
    onError: (e: any) => {
      toast.error("Error saving: " + e.message);
    }
  });

  // EXPORT REGISTERS FOR SELECTED RANGE
  const handleExportRegister = async (registerType: string) => {
    let ccIds: string[] = [];
    let matchedSiteId = "";

    const proj = dbProjects.find((p: any) => p.id === selectedProjectId);
    const projLabel = proj ? (proj.project_code || proj.project_name) : "All_Projects";

    if (selectedProjectId && selectedProjectId !== "all" && proj) {
      const { data: ccData } = await (supabase as any)
        .from("cost_centre_master")
        .select("id")
        .or(`project_id.eq.${selectedProjectId},cost_centre.eq.${proj.site_costcentre || '___'},cost_centre.eq.${proj.factory_costcentre || '___'}`);
      if (ccData && ccData.length > 0) {
        ccIds = ccData.map((c: any) => c.id);
      }
      if (proj.site_costcentre) {
        const ccStr = proj.site_costcentre.toLowerCase().replace(/[-\s]+/g, " ").trim();
        const matchedSite = allSites.find((s: any) => {
          const sn = s.name.toLowerCase().replace(/[-\s]+/g, " ").trim();
          return sn === ccStr;
        });
        if (matchedSite) matchedSiteId = matchedSite.id;
      }
    }

    try {
      let query: any;
      let cols: any[] = [];
      let filename = "";

      if (registerType === "nmr") {
        query = (supabase as any).from("site_daily_nmr_reports")
          .select("*, contractor:subcontractor_master(company_name), worker:site_daily_nmr_labour(worker_name, designation:site_daily_designations(name)), wo:work_orders(wo_number), wo_line:work_order_lines(work_type_name)")
          .gte("date", startDate)
          .lte("date", endDate)
          .order("date");
        if (selectedProjectId !== "all") {
          if (ccIds.length > 0 && matchedSiteId) query = query.or(`cost_centre_id.in.(${ccIds.join(",")}),site_id.eq.${matchedSiteId}`);
          else if (ccIds.length > 0) query = query.in("cost_centre_id", ccIds);
          else if (matchedSiteId) query = query.eq("site_id", matchedSiteId);
        }
        cols = [
          { header: "Date", key: "date" },
          { header: "Worker Name", getValue: (r: any) => r.worker?.worker_name },
          { header: "Contractor", getValue: (r: any) => r.contractor?.company_name || r.contractor?.contractor_name },
          { header: "Designation", getValue: (r: any) => r.worker?.designation?.name },
          { header: "Hours Worked", key: "qty" },
          { header: "Rate/Hr", key: "rate" },
          { header: "Amount", key: "amount" },
          { header: "Type of Work", key: "type_of_work" },
          { header: "WO Number", getValue: (r: any) => r.wo?.wo_number || "" },
          { header: "WO Line", getValue: (r: any) => r.wo_line?.work_type_name || "" }
        ];
        filename = `NMR_Register_${projLabel}_${startDate}_to_${endDate}.xlsx`;
      } else if (registerType === "rate") {
        query = (supabase as any).from("site_daily_rate_reports")
          .select("*, contractor:subcontractor_master(company_name), work:site_daily_rates(type_of_work, unit:site_daily_units(name)), wo:work_orders(wo_number), wo_line:work_order_lines(work_type_name)")
          .gte("date", startDate)
          .lte("date", endDate)
          .order("date");
        if (selectedProjectId !== "all") {
          if (ccIds.length > 0 && matchedSiteId) query = query.or(`cost_centre_id.in.(${ccIds.join(",")}),site_id.eq.${matchedSiteId}`);
          else if (ccIds.length > 0) query = query.in("cost_centre_id", ccIds);
          else if (matchedSiteId) query = query.eq("site_id", matchedSiteId);
        }
        cols = [
          { header: "Date", key: "date" },
          { header: "Type of Work", getValue: (r: any) => r.work?.type_of_work },
          { header: "Contractor", getValue: (r: any) => r.contractor?.company_name || r.contractor?.contractor_name },
          { header: "Unit", getValue: (r: any) => r.work?.unit?.name },
          { header: "Qty", key: "qty" },
          { header: "Rate/Unit", key: "rate" },
          { header: "Amount", key: "amount" },
          { header: "WO Number", getValue: (r: any) => r.wo?.wo_number || "" },
          { header: "WO Line", getValue: (r: any) => r.wo_line?.work_type_name || "" }
        ];
        filename = `PieceRate_Register_${projLabel}_${startDate}_to_${endDate}.xlsx`;
      } else if (registerType === "machinery") {
        query = (supabase as any).from("site_daily_machinery_logs")
          .select("*, supplier:subcontractor_master(company_name), machine:site_daily_machinery(machinery_type), wo:work_orders(wo_number), wo_line:work_order_lines(work_type_name)")
          .gte("date", startDate)
          .lte("date", endDate)
          .order("date");
        if (selectedProjectId !== "all") {
          if (ccIds.length > 0 && matchedSiteId) query = query.or(`cost_centre_id.in.(${ccIds.join(",")}),site_id.eq.${matchedSiteId}`);
          else if (ccIds.length > 0) query = query.in("cost_centre_id", ccIds);
          else if (matchedSiteId) query = query.eq("site_id", matchedSiteId);
        }
        cols = [
          { header: "Date", key: "date" },
          { header: "Machinery Type", getValue: (r: any) => r.machine?.machinery_type },
          { header: "Supplier", getValue: (r: any) => r.supplier?.company_name || r.supplier?.contractor_name },
          { header: "Start Time", key: "start_time" },
          { header: "Close Time", key: "close_time" },
          { header: "Qty", key: "qty" },
          { header: "Rate/Unit", key: "rate" },
          { header: "Amount", key: "amount" },
          { header: "WO Number", getValue: (r: any) => r.wo?.wo_number || "" },
          { header: "WO Line", getValue: (r: any) => r.wo_line?.work_type_name || "" }
        ];
        filename = `Machinery_Log_${projLabel}_${startDate}_to_${endDate}.xlsx`;
      } else if (registerType === "purchase") {
        query = (supabase as any).from("site_daily_purchases")
          .select("*, supplier:site_daily_suppliers(name), item:site_daily_items(item_name, unit:site_daily_units(name))")
          .gte("date", startDate)
          .lte("date", endDate)
          .order("date");
        if (selectedProjectId !== "all") {
          if (ccIds.length > 0 && matchedSiteId) query = query.or(`cost_centre_id.in.(${ccIds.join(",")}),site_id.eq.${matchedSiteId}`);
          else if (ccIds.length > 0) query = query.in("cost_centre_id", ccIds);
          else if (matchedSiteId) query = query.eq("site_id", matchedSiteId);
        }
        cols = [
          { header: "Date", key: "date" },
          { header: "Item Name", getValue: (r: any) => r.item?.item_name },
          { header: "Supplier", getValue: (r: any) => r.supplier?.name },
          { header: "Unit", getValue: (r: any) => r.item?.unit?.name },
          { header: "Qty", key: "qty" },
          { header: "Rate", key: "rate" },
          { header: "Amount", key: "amount" },
          { header: "Payment Type", key: "payment_type" },
          { header: "Paid Amount", key: "amount_paid" },
          { header: "Balance to Pay", key: "balance_to_pay" },
          { header: "Challan/DC No.", key: "dc_details" },
          { header: "Remarks", key: "remarks" }
        ];
        filename = `Purchase_Register_${projLabel}_${startDate}_to_${endDate}.xlsx`;
      } else if (registerType === "store") {
        query = (supabase as any).from("site_daily_store_issues")
          .select("*, item:site_daily_items(item_name, unit:site_daily_units(name)), worker:site_daily_nmr_labour!issued_to_worker_id(worker_name), contractor:subcontractor_master!issued_to_contractor_id(company_name), issue_site:site_master!issued_to_site_id(name)")
          .gte("date", startDate)
          .lte("date", endDate)
          .order("date");
        if (selectedProjectId !== "all") {
          if (ccIds.length > 0 && matchedSiteId) query = query.or(`cost_centre_id.in.(${ccIds.join(",")}),site_id.eq.${matchedSiteId}`);
          else if (ccIds.length > 0) query = query.in("cost_centre_id", ccIds);
          else if (matchedSiteId) query = query.eq("site_id", matchedSiteId);
        }
        cols = [
          { header: "Date", key: "date" },
          { header: "Item Name", getValue: (r: any) => r.item?.item_name },
          { header: "Unit", getValue: (r: any) => r.item?.unit?.name },
          { header: "Qty Issued", key: "qty" },
          { header: "Rate", key: "rate" },
          { header: "Amount", key: "amount" },
          { header: "Issued To (Worker)", getValue: (r: any) => r.worker?.worker_name || "" },
          { header: "Issued To (Contractor)", getValue: (r: any) => r.contractor?.company_name || r.contractor?.contractor_name || "" },
          { header: "Issued To (Site)", getValue: (r: any) => r.issue_site?.name || "" }
        ];
        filename = `StoreIssue_Register_${projLabel}_${startDate}_to_${endDate}.xlsx`;
      } else if (registerType === "cash") {
        query = (supabase as any).from("view_site_daily_cash_book")
          .select("*, contractor:subcontractor_master(company_name), supplier:site_daily_suppliers(name), head:site_daily_accounting_heads(name)")
          .gte("date", startDate)
          .lte("date", endDate)
          .order("date");
        if (matchedSiteId) query = query.eq("site_id", matchedSiteId);
        cols = [
          { header: "Date", key: "date" },
          { header: "Accounting Head", getValue: (r: any) => r.head?.name },
          { header: "Party Link", getValue: (r: any) => r.contractor?.company_name || r.contractor?.contractor_name ? `Contractor: ${r.contractor.company_name || r.contractor.contractor_name}` : r.supplier?.name ? `Supplier: ${r.supplier.name}` : "" },
          { header: "Debit (Recd)", key: "amount_dt" },
          { header: "Credit (Paid)", key: "amount_cr" },
          { header: "Closing Balance", key: "closing_balance" },
          { header: "Voucher No", key: "voucher_no" },
          { header: "Remarks", key: "remarks" }
        ];
        filename = `CashBook_${projLabel}_${startDate}_to_${endDate}.xlsx`;
      }

      const { data, error } = await query;
      if (error) throw error;
      if (!data || data.length === 0) {
        toast.info("No records to export in this date range.");
        return;
      }

      exportRowsToExcel(data, cols, filename);
      toast.success(`${registerType.toUpperCase()} Register exported successfully!`);
    } catch (e: any) {
      toast.error("Export failed: " + e.message);
    }
  };

  // EXPORT EXCEL PROJECT SUMMARY FOR CHOSEN RANGE
  const handleExportExcelSummary = () => {
    const proj = dbProjects.find((p: any) => p.id === selectedProjectId);
    const projName = proj ? `${proj.project_code}_${proj.project_name}` : "All_Projects";

    const rows = reportDataList.map((r: any) => ({
      date: r.date,
      labour_cost: `₹ ${Number(r.labour_cost || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`,
      machinery_cost: `₹ ${Number(r.machinery_cost || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`,
      consumable_cost: `₹ ${Number(r.consumable_cost || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`,
      total_costs: `₹ ${Number(r.total_costs || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`,
      elements_erected: r.elements_erected || 0,
      cost_per_element: `₹ ${Number(r.cost_per_element || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`
    }));

    const cols = [
      { header: "Date", key: "date" },
      { header: "Labour", key: "labour_cost" },
      { header: "Machinery Hire", key: "machinery_cost" },
      { header: "Consumable consumption", key: "consumable_cost" },
      { header: "Total Costs", key: "total_costs" },
      { header: "Number of elements erected", key: "elements_erected" },
      { header: "Cost of element/day", key: "cost_per_element" }
    ];

    exportRowsToExcel(rows as any[], cols as any[], `Project_Daily_Summary_${projName}_${startDate}_to_${endDate}.xlsx`);
    toast.success("Excel project summary exported!");
  };

  // EXPORT DAILY PROJECT SUMMARY TO PDF FOR A SINGLE ROW
  const handleExportPDFForDate = (date: string, rowData: any) => {
    const proj = dbProjects.find((p: any) => p.id === selectedProjectId);
    const projTitle = proj ? `${proj.project_code} - ${proj.project_name}` : "ALL PROJECTS";

    const doc = new jsPDF();
    doc.setFillColor(15, 23, 42); 
    doc.rect(0, 0, 210, 25, "F");
    
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.text("PRECAST ERP - DAILY PROJECT REPORT", 14, 11);
    
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.text(`Project: ${projTitle.toUpperCase()}   ·   Date: ${date}`, 14, 19);

    doc.setTextColor(50, 50, 50);
    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.text("Daily Cost Summary Details:", 14, 38);

    autoTable(doc, {
      startY: 42,
      theme: "striped",
      styles: { fontSize: 10, cellPadding: 4 },
      headStyles: { fillColor: [71, 85, 105], textColor: [255, 255, 255] },
      head: [["Cost Center/Category", "Daily Expense Amount"]],
      body: [
        ["Labour Cost (NMR + Piece-rate logs)", `INR ${Number(rowData.labour_cost).toLocaleString("en-IN")}`],
        ["Machinery Rental Cost (Logs)", `INR ${Number(rowData.machinery_cost).toLocaleString("en-IN")}`],
        ["Consumables Consumption (Issues)", `INR ${Number(rowData.consumable_cost).toLocaleString("en-IN")}`],
        ["Total Project Cost", `INR ${Number(rowData.total_costs).toLocaleString("en-IN")}`],
        ["Precast Elements Erected", `${rowData.elements_erected || 0} units`],
        ["Unit Cost Per Element Erected", `INR ${Number(rowData.cost_per_element || 0).toFixed(2)}`]
      ],
      columnStyles: {
        0: { fontStyle: "bold", cellWidth: 100 },
        1: { fontStyle: "bold", textColor: [22, 101, 52] }
      }
    });

    const finalY = (doc as any).lastAutoTable.finalY + 30;
    doc.setTextColor(100, 100, 100);
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.text("Prepared By: Project Engineer", 14, finalY);
    doc.text("Approved By: Project Manager / Admin", 130, finalY);
    
    doc.line(14, finalY - 5, 60, finalY - 5);
    doc.line(130, finalY - 5, 190, finalY - 5);

    doc.setFontSize(8);
    doc.setTextColor(150, 150, 150);
    doc.text(`Generated automatically via Precast ERP on ${new Date().toLocaleString("en-IN")}`, 14, 285);

    doc.save(`Daily_Project_Report_${(proj?.project_code || "ALL")}_${date}.pdf`);
    toast.success(`PDF Report generated for ${date}!`);
  };

  return (
    <div className="flex flex-col min-h-screen">
      <PageHeader title="Project Daily Summary & Reports Export" actions={<></>} />
      
      {/* Project and Date selection bar */}
      <div className="p-6 pb-2">
        <div className="bg-card border border-border p-4 rounded-sm flex flex-col md:flex-row gap-4 items-center justify-between shadow-sm">
          <div className="flex flex-wrap gap-4 items-center w-full md:w-auto">
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Select Project</label>
              <Select value={selectedProjectId} onValueChange={setSelectedProjectId}>
                <SelectTrigger className="w-64 h-9 font-medium text-[13px]">
                  <SelectValue placeholder="Select Project" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Projects (Cumulative)</SelectItem>
                  {dbProjects.map((p: any) => (
                    <SelectItem key={p.id} value={p.id}>{p.project_code} - {p.project_name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">Start Date</label>
              <Input
                type="date"
                className="h-9 w-36 font-medium text-[13px]"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mono">End Date</label>
              <Input
                type="date"
                className="h-9 w-36 font-medium text-[13px]"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>
          
          <div className="flex flex-wrap gap-2 w-full md:w-auto justify-end">
            <Button
              variant="outline"
              className="h-9 gap-1.5 border-green-500/20 text-green-600 dark:text-green-400 hover:bg-green-50 dark:bg-green-950/30 hover:text-green-700 dark:text-green-400 dark:hover:bg-green-950/20 font-medium text-xs uppercase tracking-wider"
              disabled={reportLoading}
              onClick={handleExportExcelSummary}
            >
              <FileSpreadsheet className="h-4 w-4" /> Download Excel Summary
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  className="h-9 gap-1.5 border-blue-500/20 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:bg-blue-950/30 hover:text-blue-700 dark:text-blue-400 dark:hover:bg-blue-950/20 font-medium text-xs uppercase tracking-wider"
                  disabled={reportLoading}
                >
                  <Layers3 className="h-4 w-4" /> Export Individual logs
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-60" align="end">
                <DropdownMenuItem className="text-xs cursor-pointer gap-2 py-2" onClick={() => handleExportRegister("nmr")}>
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600" /> Export NMR Labour Shift Log
                </DropdownMenuItem>
                <DropdownMenuItem className="text-xs cursor-pointer gap-2 py-2" onClick={() => handleExportRegister("rate")}>
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600" /> Export Piece-Rate Labour Log
                </DropdownMenuItem>
                <DropdownMenuItem className="text-xs cursor-pointer gap-2 py-2" onClick={() => handleExportRegister("machinery")}>
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600" /> Export Machinery Log
                </DropdownMenuItem>
                <DropdownMenuItem className="text-xs cursor-pointer gap-2 py-2" onClick={() => handleExportRegister("purchase")}>
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600" /> Export Purchase Register
                </DropdownMenuItem>
                <DropdownMenuItem className="text-xs cursor-pointer gap-2 py-2" onClick={() => handleExportRegister("store")}>
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600" /> Export Store Issue Register
                </DropdownMenuItem>
                <DropdownMenuItem className="text-xs cursor-pointer gap-2 py-2" onClick={() => handleExportRegister("cash")}>
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600" /> Export Cash Book Register
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      {/* Main Multi-Row reports sheet */}
      <div className="p-6 pt-2">
        <Card className="shadow-sm border-border">
          <CardHeader className="bg-muted/10 border-b border-border py-4">
            <div>
              <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
                <CalendarDays className="h-4 w-4 text-primary" />
                Project Daily Cost Sheet Logs
              </CardTitle>
              <CardDescription>
                Historical ledger for all aggregated costing components scoped to the selected project and date range.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {reportLoading ? (
              <div className="flex flex-col items-center justify-center py-20 text-muted-foreground text-sm">
                <RefreshCw className="h-6 w-6 animate-spin mb-2" />
                Aggregating project cost details…
              </div>
            ) : reportDataList.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-muted-foreground text-sm">
                No logs recorded for this project within the selected date range.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border border-zinc-200">
                  <thead>
                    <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-700 uppercase font-bold tracking-wider text-[9px]">
                      <th className="px-4 py-3 border-r border-zinc-200 w-36">Date</th>
                      <th className="px-4 py-3 border-r border-zinc-200 text-right">Labour Cost</th>
                      <th className="px-4 py-3 border-r border-zinc-200 text-right">Machinery Hire</th>
                      <th className="px-4 py-3 border-r border-zinc-200 text-right">Consumable consumption</th>
                      <th className="px-4 py-3 border-r border-zinc-200 text-right text-zinc-900 font-extrabold bg-zinc-50/80">Total Costs</th>
                      <th className="px-4 py-3 border-r border-zinc-200 text-center w-36">Erected Qty</th>
                      <th className="px-4 py-3 border-r border-zinc-200 text-right font-extrabold text-zinc-900 bg-zinc-50/80">Cost / Element</th>
                      <th className="px-4 py-3 text-center w-24">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 font-mono text-[12px] text-zinc-800">
                    {reportDataList.map((row: any) => {
                      const isSaving = saveElementsMutation.isPending && saveElementsMutation.variables?.date === row.date;
                      const localVal = localErected[row.date] !== undefined ? localErected[row.date] : String(row.elements_erected || 0);
                      const isEdited = localErected[row.date] !== undefined && Number(localErected[row.date]) !== row.elements_erected;

                      // Professional Accounting date style: e.g. "12 Jul 2026"
                      const dObj = new Date(row.date);
                      const day = String(dObj.getDate()).padStart(2, "0");
                      const month = dObj.toLocaleString("en-GB", { month: "short" });
                      const year = dObj.getFullYear();
                      const dateDisplay = `${day} ${month} ${year}`;
                      
                      return (
                        <tr key={row.date} className="hover:bg-zinc-50 transition-colors">
                          <td className="px-4 py-2.5 font-sans font-semibold text-zinc-900 text-left border-r border-zinc-200">{dateDisplay}</td>
                          <td className="px-4 py-2.5 text-right border-r border-zinc-200">₹ {Number(row.labour_cost || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          <td className="px-4 py-2.5 text-right border-r border-zinc-200">₹ {Number(row.machinery_cost || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          <td className="px-4 py-2.5 text-right border-r border-zinc-200">₹ {Number(row.consumable_cost || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          <td className="px-4 py-2.5 text-right border-r border-zinc-200 font-bold text-zinc-900 bg-zinc-50/40">₹ {Number(row.total_costs || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          <td className="px-4 py-1.5 border-r border-zinc-200">
                            <div className="flex items-center justify-center gap-1.5">
                              <Input
                                type="number"
                                className="h-7 w-20 px-1 py-0 text-center font-mono font-bold border-zinc-300"
                                value={localVal}
                                onChange={(e) => setLocalErected(prev => ({ ...prev, [row.date]: e.target.value }))}
                              />
                              <Button
                                size="icon"
                                variant={isEdited ? "default" : "ghost"}
                                className={`h-7 w-7 ${isEdited ? "bg-zinc-900 hover:bg-zinc-800 text-white" : "text-muted-foreground hover:bg-accent/50"}`}
                                title={isEdited ? "Save Count" : "Save Changes"}
                                disabled={isSaving}
                                onClick={() => saveElementsMutation.mutate({ date: row.date, qty: Number(localVal) })}
                              >
                                {isSaving ? (
                                  <RefreshCw className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Check className="h-4 w-4" />
                                )}
                              </Button>
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right border-r border-zinc-200 font-bold text-zinc-900 bg-zinc-50/40">
                            ₹ {Number(row.cost_per_element || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="px-4 py-1.5 text-center">
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8 text-zinc-600 hover:bg-zinc-100"
                              title="Download PDF Daily Report"
                              onClick={() => handleExportPDFForDate(row.date, row)}
                            >
                              <FileDown className="h-4 w-4" />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
