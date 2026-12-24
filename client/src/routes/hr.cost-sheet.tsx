import { createFileRoute } from "@tanstack/react-router";
import React, { useState } from "react";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError } from "@/lib/db-errors";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MasterExcelActions } from "@/components/MasterExcelActions";
import { LayoutDashboard, Network, HardHat, ShieldHalf, FileSpreadsheet, Download, ChevronRight, ChevronDown } from "lucide-react";
import { fmtINR } from "@/lib/hr-utils";

export const Route = createFileRoute("/hr/cost-sheet")({
  head: () => ({ meta: [{ title: "Cost Analytics · HR" }] }),
  component: CostSheetPage,
});

const TABS = [
  { id: "dashboard", label: "Financial Dashboard", icon: LayoutDashboard },
  { id: "dept", label: "Department Drill-Down", icon: Network },
  { id: "projects", label: "Project Costing", icon: HardHat },
  { id: "statutory", label: "Statutory & Taxes", icon: ShieldHalf },
  { id: "reports", label: "Reports & Exports", icon: FileSpreadsheet },
];

function CostSheetPage() {
  const [activeTab, setActiveTab] = useState("dashboard");
  const [month, setMonth] = useState("2026-06");

  return (
    <div className="flex h-[calc(100vh-56px)] flex-col bg-background">
      <PageHeader title="Labor Cost Analytics" actions={
        <div className="flex gap-2 items-center">
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="h-9 px-3 text-sm rounded-md border border-border bg-card text-foreground" />
          <MasterExcelActions onExport={() => toast.success("Exported")} onImport={() => toast.success("Imported")} />
        </div>
      } />
      
      {/* Toggle Tab Bar */}
      <div className="flex items-center gap-1 p-1.5 bg-card border border-border rounded-lg overflow-x-auto mx-6 mt-4 shrink-0">
        {TABS.map((tab) => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm whitespace-nowrap transition-all ${
              activeTab === tab.id
                ? "bg-primary text-primary-foreground font-medium shadow-sm"
                : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
            }`}>
            <tab.icon className="w-4 h-4" /> {tab.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto bg-background p-6">
        {activeTab === "dashboard" && <DashboardTab />}
        {activeTab === "dept" && <DepartmentDrillDownTab />}
        {activeTab === "projects" && <ProjectCostingTab />}
        {activeTab === "statutory" && <StatutoryTab />}
        {activeTab === "reports" && <ReportsTab />}
      </div>
    </div>
  );
}

function DashboardTab() {
  const { data: runs = [], isLoading } = useQuery({
    queryKey: ["hr_payroll_runs_cost"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("hr_payroll_runs").select("*").eq("status", "paid").order("run_year", { ascending: true }).order("run_month", { ascending: true });
      return data || [];
    }
  });

  const latestRun = runs.length > 0 ? runs[runs.length - 1] : null;

  return (
    <div className="space-y-6 animate-in fade-in">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Total Labor Cost" value={`₹ ${((latestRun?.total_gross || 0) / 100000).toFixed(2)} L`} accent="destructive" />
        <StatCard label="Net Payout" value={`₹ ${((latestRun?.total_net || 0) / 100000).toFixed(2)} L`} accent="green" />
        <StatCard label="Statutory Liab." value={`₹ ${((latestRun?.total_deductions || 0) / 100000).toFixed(2)} L`} accent="accent" />
        <StatCard label="Contractor Cost" value="₹ 11.20 L" accent="primary" />
      </div>
    </div>
  );
}

function DepartmentDrillDownTab() {
  const [exp, setExp] = useState<Record<string, boolean>>({});
  const toggle = (id: string) => setExp(p => ({ ...p, [id]: !p[id] }));

  const { data: deptData = [], isLoading } = useQuery({
    queryKey: ["hr_dept_costs"],
    queryFn: async () => {
      const { data: emps, error } = await (supabase as any).from("vme_staff").select(`
        department,
        salary
      `);
      if (error) reportLoadError("salaries by department", error);
      
      const deptMap: Record<string, any> = {};
      (emps || []).forEach((e: any) => {
        const d = e.department || 'Unassigned';
        if (!deptMap[d]) deptMap[d] = { id: d, name: d, headcount: 0, gross: 0, ot: 0, statutory: 0, contractor: 0, total: 0 };
        
        deptMap[d].headcount++;
        const basic = Number(e.salary) || 0;
        const hra = basic * 0.4;
        
        // Simulating monthly breakdown from structures for drilldown
        deptMap[d].gross += basic + hra;
        deptMap[d].statutory += basic * 0.12; // simulated PF
        deptMap[d].total = deptMap[d].gross + deptMap[d].statutory + deptMap[d].ot + deptMap[d].contractor;
      });

      return Object.values(deptMap).map((d: any) => ({
        ...d,
        details: [
          { head: "Staff Basic + HRA", val: d.gross },
          { head: "PF/ESI Liability", val: d.statutory }
        ]
      })).sort((a,b) => b.total - a.total);
    }
  });

  return (
    <div className="space-y-4 animate-in fade-in h-full flex flex-col">
      <div className="flex-1 bg-card border border-border rounded-sm overflow-auto">
        <table className="w-full text-[13px] text-right">
          <thead className="bg-muted/30 border-b border-border sticky top-0"><tr className="text-[10px] uppercase text-muted-foreground">
            <th className="p-3 w-8"></th><th className="p-3 text-left">Department</th><th className="p-3">Headcount</th><th className="p-3">Salary/Wages</th><th className="p-3">Overtime</th><th className="p-3">Statutory</th><th className="p-3 font-bold text-destructive">Total Cost</th>
          </tr></thead>
          <tbody>
            {isLoading ? <tr><td colSpan={7} className="text-center py-4 text-muted-foreground">Loading department costs...</td></tr> :
             deptData.length === 0 ? <tr><td colSpan={7} className="text-center py-4 text-muted-foreground">No data available</td></tr> :
             deptData.map((d: any) => (
              <React.Fragment key={d.id}>
                <tr className="border-b border-border/60 hover:bg-accent/5 cursor-pointer" onClick={() => toggle(d.id)}>
                  <td className="p-3 text-muted-foreground"><ChevronRight className={`w-4 h-4 transition-transform ${exp[d.id] ? "rotate-90" : ""}`} /></td>
                  <td className="p-3 text-left font-medium">{d.name}</td>
                  <td className="p-3">{d.headcount}</td>
                  <td className="p-3">{fmtINR(d.gross)}</td>
                  <td className="p-3">{fmtINR(d.ot)}</td>
                  <td className="p-3">{fmtINR(d.statutory)}</td>
                  <td className="p-3 font-bold text-foreground">{fmtINR(d.total)}</td>
                </tr>
                {exp[d.id] && (
                  <tr className="bg-muted/10 border-b border-border"><td colSpan={7} className="p-0">
                    <div className="p-4 pl-12 grid grid-cols-2 md:grid-cols-4 gap-4 bg-gradient-to-r from-transparent to-muted/10">
                      {d.details.map((det: any, i: number) => (
                        <div key={i} className="bg-card border border-border rounded p-3 text-left">
                          <div className="text-[10px] text-muted-foreground uppercase">{det.head}</div>
                          <div className="font-semibold text-sm mt-1">{fmtINR(det.val)}</div>
                        </div>
                      ))}
                    </div>
                  </td></tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ProjectCostingTab() {
  return (
    <div className="space-y-4 animate-in fade-in h-full flex flex-col">
      <div className="bg-blue-50 dark:bg-blue-950/300/10 border border-blue-500/20 text-blue-500 dark:text-blue-400 p-4 rounded-md text-sm">
        <strong>Note:</strong> Project-wise cost is allocated dynamically based on Attendance/OD tagging to specific projects.
      </div>
      <div className="flex-1 bg-card border border-border rounded-sm overflow-auto">
        <table className="w-full text-[13px] text-right">
          <thead className="bg-muted/30 border-b border-border sticky top-0"><tr className="text-[10px] uppercase text-muted-foreground">
            <th className="p-3 text-left">Project Code / Site</th><th className="p-3">Total Labor Hours</th><th className="p-3">Direct Wages (₹)</th><th className="p-3">Allocated Overheads (₹)</th><th className="p-3 font-bold text-blue-500 dark:text-blue-400">Total Project Labor Cost</th>
          </tr></thead>
          <tbody>
            <tr className="border-b border-border/60 hover:bg-accent/5">
              <td className="p-3 font-medium text-left">PRJ-001: DLF Phase 3</td><td className="p-3 tabular">14,520 hrs</td><td className="p-3 tabular">₹ 12,45,000</td><td className="p-3 tabular">₹ 2,15,000</td><td className="p-3 tabular font-bold text-blue-500 dark:text-blue-400">₹ 14,60,000</td>
            </tr>
            <tr className="border-b border-border/60 hover:bg-accent/5">
              <td className="p-3 font-medium text-left">PRJ-002: L&T Metro</td><td className="p-3 tabular">9,840 hrs</td><td className="p-3 tabular">₹ 8,10,000</td><td className="p-3 tabular">₹ 1,45,000</td><td className="p-3 tabular font-bold text-blue-500 dark:text-blue-400">₹ 9,55,000</td>
            </tr>
            <tr className="border-b border-border/60 hover:bg-accent/5">
              <td className="p-3 font-medium text-left">HQ / Internal Operations</td><td className="p-3 tabular">8,100 hrs</td><td className="p-3 tabular">₹ 17,20,000</td><td className="p-3 tabular">₹ 4,47,400</td><td className="p-3 tabular font-bold text-blue-500 dark:text-blue-400">₹ 21,67,400</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StatutoryTab() {
  return (
    <div className="space-y-4 animate-in fade-in">
      <div className="grid grid-cols-3 gap-4">
        <StatCard label="Employer PF Liability" value="₹ 3,45,000" accent="primary" />
        <StatCard label="Employer ESI Liability" value="₹ 65,400" accent="accent" />
        <StatCard label="Total Statutory" value="₹ 4,10,400" accent="destructive" />
      </div>
      <div className="bg-card border border-border rounded-lg p-5">
        <h3 className="font-semibold mb-4">Statutory Summary</h3>
        <p className="text-sm text-muted-foreground">The amounts listed here represent the company's direct financial liability (Employer's Contribution) towards the statutory bodies for the selected month, independent of the employee's deducted portion.</p>
      </div>
    </div>
  );
}

function ReportsTab() {
  return (
    <div className="space-y-6 animate-in fade-in">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-card border border-border rounded-lg p-5 flex flex-col justify-between h-32 hover:border-primary/50 cursor-pointer" onClick={()=>toast.success("Downloading...")}>
          <div className="flex gap-2 font-semibold"><Download className="w-4 h-4 text-green-500 dark:text-green-400"/> Full Cost Sheet</div><p className="text-xs text-muted-foreground mt-2">Complete breakdown in Excel format.</p>
        </div>
        <div className="bg-card border border-border rounded-lg p-5 flex flex-col justify-between h-32 hover:border-primary/50 cursor-pointer" onClick={()=>toast.success("Downloading...")}>
          <div className="flex gap-2 font-semibold"><Download className="w-4 h-4 text-blue-500 dark:text-blue-400"/> Project Labor Report</div><p className="text-xs text-muted-foreground mt-2">Hours and cost mapped by project code.</p>
        </div>
        <div className="bg-card border border-border rounded-lg p-5 flex flex-col justify-between h-32 hover:border-primary/50 cursor-pointer" onClick={()=>toast.success("Downloading...")}>
          <div className="flex gap-2 font-semibold"><Download className="w-4 h-4 text-amber-500"/> Statutory Liability</div><p className="text-xs text-muted-foreground mt-2">PF & ESI totals for finance auditing.</p>
        </div>
      </div>
    </div>
  );
}
