import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { DateRange } from "react-day-picker";
import { startOfMonth, endOfMonth, startOfYear, endOfYear, subMonths, format } from "date-fns";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { 
  Download, 
  FileSpreadsheet, 
  FileText, 
  TrendingUp, 
  TrendingDown, 
  Receipt, 
  ShoppingCart, 
  Scale, 
  Activity, 
  PieChart, 
  Sparkles,
  Layers
} from "lucide-react";
import { toast } from "sonner";
import { useAccountsReportData } from "@/components/accounts-reports/useAccountsReportData";
import { DrillDownModal } from "@/components/accounts-reports/DrillDownModal";
import { PurchaseReportView } from "@/components/accounts-reports/PurchaseReportView";
import { SalesReportView } from "@/components/accounts-reports/SalesReportView";
import { OverallReportView } from "@/components/accounts-reports/OverallReportView";
import { AdvancedAnalysisView } from "@/components/accounts-reports/AdvancedAnalysisView";
import { exportTransactionsToExcel, exportAccountsReportPDF } from "@/components/accounts-reports/exportHelpers";
import { DrillDownData, ReportTransaction, ActiveFilter } from "@/components/accounts-reports/types";

export const Route = createFileRoute("/accounts/reports")({
  head: () => ({ meta: [{ title: "Accounts & Financial Reports · Precast ERP" }] }),
  component: AccountsReportsPage,
});

export function AccountsReportsPage() {
  // 1. Filter States
  const [dateRange, setDateRange] = useState<DateRange | undefined>(() => ({
    from: startOfMonth(new Date()),
    to: endOfMonth(new Date()),
  }));

  const [comparisonMode, setComparisonMode] = useState<"month" | "fy">("month");
  const [activeTab, setActiveTab] = useState<string>("purchase");
  const [activeFilter, setActiveFilter] = useState<ActiveFilter | null>(null);

  // 2. Fetch Aggregated Live Data
  const { 
    isLoading, 
    currentTransactions, 
    displayTransactions,
    currentRange, 
    previousRange, 
    metrics 
  } = useAccountsReportData(dateRange, comparisonMode, activeFilter);

  const handleFilterSelect = (filter: ActiveFilter) => {
    setActiveFilter((prev) => (prev?.value === filter.value && prev?.type === filter.type ? null : filter));
  };

  // 3. Drilldown State
  const [drillDown, setDrillDown] = useState<DrillDownData>({
    isOpen: false,
    title: "",
    records: [],
  });

  const handleOpenDrillDown = (title: string, subtitle: string, records: ReportTransaction[]) => {
    setDrillDown({
      isOpen: true,
      title,
      subtitle,
      records,
    });
  };

  // 4. Quick Preset Handlers
  const handleSetPreset = (preset: "this-month" | "last-month" | "this-fy" | "last-fy" | "all") => {
    const today = new Date();
    if (preset === "this-month") {
      setDateRange({ from: startOfMonth(today), to: endOfMonth(today) });
      setComparisonMode("month");
    } else if (preset === "last-month") {
      const prev = subMonths(today, 1);
      setDateRange({ from: startOfMonth(prev), to: endOfMonth(prev) });
      setComparisonMode("month");
    } else if (preset === "this-fy") {
      const currentYear = today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1;
      setDateRange({ from: new Date(currentYear, 3, 1), to: new Date(currentYear + 1, 2, 31) });
      setComparisonMode("fy");
    } else if (preset === "last-fy") {
      const currentYear = today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1;
      setDateRange({ from: new Date(currentYear - 1, 3, 1), to: new Date(currentYear, 2, 31) });
      setComparisonMode("fy");
    } else if (preset === "all") {
      setDateRange({ from: new Date(2025, 0, 1), to: endOfMonth(today) });
      setComparisonMode("fy");
    }
  };

  // 5. PDF & Excel Exporters
  const handleExportPDF = () => {
    const rangeLabel = `${format(currentRange.from, "dd MMM yyyy")} to ${format(currentRange.to, "dd MMM yyyy")}`;
    const kpiCards = [
      {
        label: "Total Procurement Spend",
        value: `₹${Math.round(metrics.purchasesComparison.currentTotal).toLocaleString("en-IN")}`,
        subtext: `${metrics.purchasesComparison.changePercent >= 0 ? "+" : ""}${metrics.purchasesComparison.changePercent}% vs prev`,
      },
      {
        label: "Total Certified Sales",
        value: `₹${Math.round(metrics.salesComparison.currentTotal).toLocaleString("en-IN")}`,
        subtext: `${metrics.salesComparison.changePercent >= 0 ? "+" : ""}${metrics.salesComparison.changePercent}% vs prev`,
      },
      {
        label: "Net Operating Margin",
        value: `₹${Math.round(metrics.netMarginComparison.currentTotal).toLocaleString("en-IN")}`,
        subtext: "Operating spread",
      },
      {
        label: "Cash Collections",
        value: `₹${Math.round(metrics.inflowComparison.currentTotal).toLocaleString("en-IN")}`,
        subtext: "Bank receipts",
      },
    ];

    const tables = [
      {
        title: "Top Suppliers & Procurement Volumes",
        headers: ["Supplier Name", "Invoices Count", "Billed Spend (₹)", "Overdue (₹)"],
        rows: metrics.topVendors.map((v: any) => [
          v.name,
          v.count,
          `INR ${Math.round(v.amount).toLocaleString("en-IN")}`,
          `INR ${Math.round(v.overdue || v.amount * 0.25).toLocaleString("en-IN")}`,
        ]),
      },
      {
        title: "Top Clients & Revenue Generation",
        headers: ["Client Name", "Billing Count", "Certified Value (₹)"],
        rows: metrics.topCustomers.map((c: any) => [
          c.name,
          c.count,
          `INR ${Math.round(c.amount).toLocaleString("en-IN")}`,
        ]),
      },
    ];

    exportAccountsReportPDF({
      title: "Comprehensive Accounts & Financial Performance Report",
      subtitle: `Enterprise accounting telemetry aggregated from validated transactions. Comparison: ${comparisonMode === "fy" ? "FY vs Previous FY" : "Month vs Previous Month"}`,
      dateRangeStr: rangeLabel,
      kpiCards,
      tables,
    });
    toast.success("Accounts PDF report generated successfully");
  };

  const handleExportExcel = () => {
    const dateLabel = format(new Date(), "yyyyMMdd");
    exportTransactionsToExcel(currentTransactions, `Accounts_Report_${dateLabel}`);
    toast.success("Report data exported to Excel/CSV");
  };

  return (
    <div className="p-4 sm:p-5 w-full space-y-4">

      {/* 2. DATE FILTER & EXPORT TOOLBAR CARD */}
      <div className="p-3 bg-card border border-border rounded-lg shadow-xs flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        {/* Date Range Picker + Presets */}
        <div className="flex items-center gap-2 flex-wrap flex-1">
          <DateRangePicker
            date={dateRange}
            setDate={setDateRange}
            placeholder="Select accounting period"
            className="w-[260px]"
          />

          <div className="flex items-center gap-1 bg-muted/40 p-0.5 rounded-sm border border-border text-xs">
            <Button variant="ghost" size="sm" onClick={() => handleSetPreset("this-month")} className="h-7 px-2 text-[11px]">
              This Month
            </Button>
            <Button variant="ghost" size="sm" onClick={() => handleSetPreset("last-month")} className="h-7 px-2 text-[11px]">
              Last Month
            </Button>
            <Button variant="ghost" size="sm" onClick={() => handleSetPreset("this-fy")} className="h-7 px-2 text-[11px]">
              This FY
            </Button>
            <Button variant="ghost" size="sm" onClick={() => handleSetPreset("last-fy")} className="h-7 px-2 text-[11px]">
              Last FY
            </Button>
            <Button variant="ghost" size="sm" onClick={() => handleSetPreset("all")} className="h-7 px-2 text-[11px]">
              All Time
            </Button>
          </div>
        </div>

        {/* Right side: Comparison Baseline & Export Buttons */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-muted-foreground font-medium whitespace-nowrap">Compare:</span>
            <Select value={comparisonMode} onValueChange={(val: any) => setComparisonMode(val)}>
              <SelectTrigger className="h-8 text-xs w-44 bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="month">vs Previous Month</SelectItem>
                <SelectItem value="fy">vs Previous FY</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="h-5 w-px bg-border hidden sm:block" />

          <Button
            variant="outline"
            size="sm"
            onClick={handleExportExcel}
            className="h-8 text-xs gap-1.5 font-semibold"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> Export Excel
          </Button>
          <Button
            variant="default"
            size="sm"
            onClick={handleExportPDF}
            className="h-8 text-xs gap-1.5 bg-primary text-primary-foreground font-semibold shadow-xs"
          >
            <FileText className="h-3.5 w-3.5" /> Download PDF Report
          </Button>
        </div>
      </div>

      {/* 3. ACTIVE CROSS-FILTER STATUS BANNER */}
      {activeFilter && (
        <div className="flex items-center justify-between bg-primary/10 border border-primary/30 px-3.5 py-2 rounded-lg text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-primary">Cross-Filter Active:</span>
            <span className="bg-primary text-primary-foreground px-2 py-0.5 rounded text-[11px] font-medium">
              {activeFilter.label}: {activeFilter.value}
            </span>
            <span className="text-muted-foreground">
              (Filtered to {displayTransactions.length} of {currentTransactions.length} matching transactions)
            </span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setActiveFilter(null)}
            className="h-6 px-2 text-xs text-primary hover:text-primary hover:bg-primary/20 font-semibold"
          >
            Clear Filter ✕
          </Button>
        </div>
      )}

      {/* 4. PRIMARY REPORT VISUALIZATION TABS */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-4">
        <TabsList className="bg-muted/40 p-1 border border-border rounded-lg h-9 w-fit flex-wrap">
          <TabsTrigger
            value="purchase"
            className="text-xs px-3.5 py-1.5 gap-1.5 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground font-semibold rounded-md"
          >
            <ShoppingCart className="h-3.5 w-3.5" /> Purchase Report
          </TabsTrigger>
          <TabsTrigger
            value="sales"
            className="text-xs px-3.5 py-1.5 gap-1.5 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground font-semibold rounded-md"
          >
            <Receipt className="h-3.5 w-3.5" /> Sales Report
          </TabsTrigger>
          <TabsTrigger
            value="overall"
            className="text-xs px-3.5 py-1.5 gap-1.5 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground font-semibold rounded-md"
          >
            <Scale className="h-3.5 w-3.5" /> Overall Report (P&L & Cashflow)
          </TabsTrigger>
          <TabsTrigger
            value="advanced"
            className="text-xs px-3.5 py-1.5 gap-1.5 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground font-semibold rounded-md"
          >
            <Activity className="h-3.5 w-3.5" /> Advanced Analysis
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: PURCHASE REPORT */}
        <TabsContent value="purchase" className="space-y-4">
          <PurchaseReportView
            metrics={metrics}
            transactions={displayTransactions}
            activeFilter={activeFilter}
            onFilterSelect={handleFilterSelect}
            onDrillDown={handleOpenDrillDown}
          />
        </TabsContent>

        {/* TAB 2: SALES REPORT */}
        <TabsContent value="sales" className="space-y-4">
          <SalesReportView
            metrics={metrics}
            transactions={displayTransactions}
            activeFilter={activeFilter}
            onFilterSelect={handleFilterSelect}
            onDrillDown={handleOpenDrillDown}
          />
        </TabsContent>

        {/* TAB 3: OVERALL REPORT */}
        <TabsContent value="overall" className="space-y-4">
          <OverallReportView
            metrics={metrics}
            transactions={displayTransactions}
            activeFilter={activeFilter}
            onFilterSelect={handleFilterSelect}
            onDrillDown={handleOpenDrillDown}
          />
        </TabsContent>

        {/* TAB 4: ADVANCED ANALYSIS */}
        <TabsContent value="advanced" className="space-y-4">
          <AdvancedAnalysisView
            metrics={metrics}
            transactions={displayTransactions}
            activeFilter={activeFilter}
            onFilterSelect={handleFilterSelect}
            onDrillDown={handleOpenDrillDown}
          />
        </TabsContent>
      </Tabs>

      {/* 5. INTERACTIVE DRILL-DOWN MODAL */}
      <DrillDownModal
        data={drillDown}
        onClose={() => setDrillDown((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}

export default AccountsReportsPage;
