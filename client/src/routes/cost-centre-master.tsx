import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { 
  Building2, 
  Layers, 
  TrendingUp, 
  Scale, 
  BarChart3, 
  FileText, 
  Plus, 
  ArrowLeft, 
  Sparkles, 
  FileSpreadsheet, 
  RotateCcw,
  Search,
  Filter,
  CheckCircle2,
  ShieldCheck
} from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MasterExcelActions } from "@/components/MasterExcelActions";
import { exportRowsToExcel } from "@/lib/excel";

// Specialized Cost Centre Engine Components & Services
import { 
  costCentreApi, 
  CostCentreNode, 
  CostCentreTreeNode, 
  CostLedgerTransaction 
} from "@/lib/cost-centre-api";
import { CostCentreTreeBuilder } from "@/components/cost-centre/CostCentreTreeBuilder";
import { CostCentrePnLView } from "@/components/cost-centre/CostCentrePnLView";
import { BudgetVsActualReport } from "@/components/cost-centre/BudgetVsActualReport";
import { CostAllocationModal } from "@/components/cost-centre/CostAllocationModal";
import { BudgetRevisionModal } from "@/components/cost-centre/BudgetRevisionModal";
import { PostingSimulatorModal } from "@/components/cost-centre/PostingSimulatorModal";
import { CrossCentreAnalytics } from "@/components/cost-centre/CrossCentreAnalytics";

export const Route = createFileRoute("/cost-centre-master")({
  head: () => ({ meta: [{ title: "Cost Centre & Profit Centre Master · Precast ERP" }] }),
  component: CostCentreMasterPage,
});

type ActiveTab = "TREE" | "PNL" | "BUDGET_VARIANCE" | "ALLOCATION" | "ANALYTICS" | "LEDGER";

function CostCentreMasterPage() {
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<ActiveTab>("TREE");
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Selected Cost Centre for full ledger detail view
  const [selectedNodeIdForLedger, setSelectedNodeIdForLedger] = useState<string | null>(null);

  // Modal states
  const [isRevisionModalOpen, setIsRevisionModalOpen] = useState(false);
  const [revisionTargetNode, setRevisionTargetNode] = useState<CostCentreNode | null>(null);

  const [isAllocationModalOpen, setIsAllocationModalOpen] = useState(false);
  const [allocationPoolNode, setAllocationPoolNode] = useState<CostCentreNode | null>(null);

  const [isPostingModalOpen, setIsPostingModalOpen] = useState(false);
  const [postingNodeId, setPostingNodeId] = useState<string | undefined>(undefined);

  // Ledger Filter states
  const [ledgerSearch, setLedgerSearch] = useState("");
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState("all");

  const handleRefresh = () => {
    setRefreshTrigger(prev => prev + 1);
  };

  // Build hierarchy tree with computed rollups
  const tree = useMemo(() => {
    return costCentreApi.buildHierarchyTree();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshTrigger]);

  const allNodes = useMemo(() => {
    return costCentreApi.getNodes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshTrigger]);

  const allTransactions = useMemo(() => {
    return costCentreApi.getTransactions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshTrigger]);

  const selectedNode = allNodes.find(n => n.id === selectedNodeIdForLedger);

  // Transactions tagged to the selected node or its subtree
  const nodeTransactions = useMemo(() => {
    if (!selectedNode) return [];
    return allTransactions.filter(t => t.cost_centre_path.startsWith(selectedNode.path));
  }, [selectedNode, allTransactions]);

  const handleOpenRevisionModal = (node: CostCentreNode) => {
    setRevisionTargetNode(node);
    setIsRevisionModalOpen(true);
  };

  const handleOpenAllocationModal = (poolNode: CostCentreNode) => {
    setAllocationPoolNode(poolNode);
    setIsAllocationModalOpen(true);
  };

  const handleOpenPostingModal = (nodeId?: string) => {
    setPostingNodeId(nodeId);
    setIsPostingModalOpen(true);
  };

  const handleResetDemoData = () => {
    if (confirm("Reset to default Apollo Hospital demo data? All custom additions will be restored to clean baseline.")) {
      costCentreApi.resetToDefaultSeed();
      handleRefresh();
      toast.success("Cost Centre data reset to default demo dataset.");
    }
  };

  // If a cost centre is selected for full ledger detail, render detailed statement
  if (selectedNodeIdForLedger && selectedNode) {
    const totalDebit = nodeTransactions.filter(t => t.transaction_type === "DEBIT").reduce((s, t) => s + t.amount, 0);
    const totalCredit = nodeTransactions.filter(t => t.transaction_type === "CREDIT").reduce((s, t) => s + t.amount, 0);
    const netPosition = totalCredit - totalDebit;

    return (
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <Button 
            variant="outline" 
            size="sm" 
            className="gap-1.5 shadow-sm text-xs font-semibold"
            onClick={() => setSelectedNodeIdForLedger(null)}
          >
            <ArrowLeft className="h-4 w-4" /> Back to Cost Centre Command Center
          </Button>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5 text-xs text-primary"
              onClick={() => handleOpenPostingModal(selectedNode.id)}
            >
              <Plus className="h-3.5 w-3.5" /> Post Voucher to this Centre
            </Button>

            <Button
              size="sm"
              variant="outline"
              className="gap-1.5 text-xs text-purple-700 border-purple-200 bg-purple-50"
              onClick={() => handleOpenRevisionModal(selectedNode)}
            >
              <TrendingUp className="h-3.5 w-3.5" /> Revise Budget
            </Button>
          </div>
        </div>

        {/* Detailed Statement Header */}
        <div className="bg-card border border-border rounded-lg p-6 shadow-sm space-y-4">
          <div className="flex justify-between items-start pb-4 border-b border-border">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-primary/10 text-primary uppercase">
                  {selectedNode.centre_type.replace(/_/g, ' ')}
                </span>
                <span className="text-xs font-mono font-bold text-muted-foreground">
                  L{selectedNode.level} • {selectedNode.path}
                </span>
              </div>
              <h2 className="text-lg font-bold text-foreground mt-1">{selectedNode.name}</h2>
              <p className="text-xs text-muted-foreground">Subtree Financial Ledger Statement & Transaction Tagging</p>
            </div>

            <div className="text-right">
              <span className="text-xs font-bold font-mono bg-muted px-2.5 py-1 rounded border border-border text-foreground uppercase">
                CODE: {selectedNode.code}
              </span>
              <p className="text-[11px] text-muted-foreground mt-1">Status: <span className="text-emerald-600 font-bold">{selectedNode.status}</span></p>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
            <div className="bg-muted/30 p-3 rounded-lg">
              <div className="text-muted-foreground">Approved Budget:</div>
              <div className="font-bold text-foreground text-sm font-mono mt-0.5">
                ₹ {(selectedNode.revised_budget || selectedNode.base_budget).toLocaleString("en-IN")}
              </div>
              {selectedNode.revised_budget !== selectedNode.base_budget && (
                <span className="text-[10px] text-muted-foreground">Base: ₹ {selectedNode.base_budget.toLocaleString("en-IN")}</span>
              )}
            </div>

            <div className="bg-muted/30 p-3 rounded-lg">
              <div className="text-muted-foreground">Total Incurred Cost (Debit):</div>
              <div className="font-bold text-rose-600 text-sm font-mono mt-0.5">
                ₹ {totalDebit.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              </div>
            </div>

            <div className="bg-muted/30 p-3 rounded-lg">
              <div className="text-muted-foreground">RA Invoiced Revenue (Credit):</div>
              <div className="font-bold text-emerald-600 text-sm font-mono mt-0.5">
                ₹ {totalCredit.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              </div>
            </div>

            <div className="bg-muted/30 p-3 rounded-lg">
              <div className="text-muted-foreground">Net Margin / Position:</div>
              <div className={`font-bold text-sm font-mono mt-0.5 ${netPosition >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                ₹ {netPosition.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              </div>
            </div>
          </div>
        </div>

        {/* Ledger Transaction Postings Table */}
        <div className="bg-card border border-border rounded-lg overflow-hidden shadow-sm">
          <div className="p-4 bg-muted/20 border-b border-border flex items-center justify-between">
            <h3 className="font-bold text-xs uppercase tracking-wider text-foreground">
              Direct & Subtree Voucher Postings ({nodeTransactions.length})
            </h3>

            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs gap-1"
              onClick={() => {
                const rows = nodeTransactions.map(t => ({
                  "Date": t.date,
                  "Voucher No": t.voucher_no,
                  "Voucher Type": t.voucher_type,
                  "Cost Centre": t.cost_centre_name,
                  "Path": t.cost_centre_path,
                  "Accounting Head": t.accounting_head_name,
                  "Category": t.accounting_head_category,
                  "Type": t.transaction_type,
                  "Amount (₹)": t.amount,
                  "Notes": t.notes
                }));
                exportRowsToExcel(rows, [
                  { header: "Date", key: "Date" as const },
                  { header: "Voucher No", key: "Voucher No" as const },
                  { header: "Voucher Type", key: "Voucher Type" as const },
                  { header: "Cost Centre", key: "Cost Centre" as const },
                  { header: "Accounting Head", key: "Accounting Head" as const },
                  { header: "Type", key: "Type" as const },
                  { header: "Amount (₹)", key: "Amount (₹)" as const },
                  { header: "Notes", key: "Notes" as const },
                ], `Ledger_${selectedNode.code}.xlsx`);
              }}
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> Export Ledger
            </Button>
          </div>

          {nodeTransactions.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground text-xs italic">
              No transactions tagged under this node or its child elements yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/60 border-b border-border text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                  <tr>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Voucher #</th>
                    <th className="py-2.5 px-3">Cost Centre Node</th>
                    <th className="py-2.5 px-3">Accounting Head</th>
                    <th className="py-2.5 px-3">Voucher Type</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3">Entry Type</th>
                    <th className="py-2.5 px-3 text-right">Amount (₹)</th>
                    <th className="py-2.5 px-3">Memo / Narration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60 font-mono text-[11px]">
                  {nodeTransactions.map(row => (
                    <tr key={row.id} className="hover:bg-muted/30 transition">
                      <td className="py-2 px-3 font-sans text-muted-foreground">{row.date}</td>
                      <td className="py-2 px-3 font-bold text-primary font-mono">{row.voucher_no}</td>
                      <td className="py-2 px-3 font-sans">
                        <div className="font-semibold text-foreground">{row.cost_centre_name}</div>
                        <div className="text-[10px] text-muted-foreground font-mono">{row.cost_centre_path}</div>
                      </td>
                      <td className="py-2 px-3 font-sans text-foreground">{row.accounting_head_name}</td>
                      <td className="py-2 px-3 font-sans">
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-muted text-muted-foreground">
                          {row.voucher_type}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-sans text-muted-foreground text-[10px]">
                        {row.accounting_head_category.replace(/_/g, ' ')}
                      </td>
                      <td className="py-2 px-3 font-sans">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          row.transaction_type === "DEBIT"
                            ? "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400"
                            : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400"
                        }`}>
                          {row.transaction_type === "DEBIT" ? "DEBIT (Cost)" : "CREDIT (Rev)"}
                        </span>
                      </td>
                      <td className={`py-2 px-3 text-right font-bold ${
                        row.transaction_type === "DEBIT" ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"
                      }`}>
                        ₹ {row.amount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2 px-3 font-sans text-muted-foreground text-[11px] max-w-xs truncate">
                        {row.notes}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Header */}
      <PageHeader
        title="Cost Centre & Profit Centre Master"
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs"
              onClick={handleResetDemoData}
              title="Reset to default Apollo Hospital demo data"
            >
              <RotateCcw className="h-3.5 w-3.5 text-muted-foreground" /> Reset Demo Seed
            </Button>

            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border-amber-200 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300"
              onClick={() => {
                setAllocationPoolNode(null);
                setIsAllocationModalOpen(true);
              }}
            >
              <Scale className="h-3.5 w-3.5 text-amber-600" /> Cost Allocation Engine
            </Button>

            <Button
              size="sm"
              className="gap-1.5 text-xs font-semibold bg-primary text-primary-foreground shadow-sm"
              onClick={() => handleOpenPostingModal()}
            >
              <Plus className="h-3.5 w-3.5" /> Post Financial Voucher
            </Button>
          </div>
        }
      />

      <div className="p-6 space-y-6 pt-0">
        {/* Navigation Tabs Bar */}
        <div className="flex items-center gap-1.5 border-b border-border pb-1 overflow-x-auto">
          <button
            onClick={() => setActiveTab("TREE")}
            className={`px-4 py-2 text-xs font-bold rounded-t-lg transition flex items-center gap-2 border-b-2 ${
              activeTab === "TREE"
                ? "border-primary text-primary bg-primary/5"
                : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/50"
            }`}
          >
            <Layers className="h-4 w-4" /> 1. Hierarchy & Tree Builder
          </button>

          <button
            onClick={() => setActiveTab("PNL")}
            className={`px-4 py-2 text-xs font-bold rounded-t-lg transition flex items-center gap-2 border-b-2 ${
              activeTab === "PNL"
                ? "border-primary text-primary bg-primary/5"
                : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/50"
            }`}
          >
            <BarChart3 className="h-4 w-4" /> 2. Profit & Loss (P&L) Reports
          </button>

          <button
            onClick={() => setActiveTab("BUDGET_VARIANCE")}
            className={`px-4 py-2 text-xs font-bold rounded-t-lg transition flex items-center gap-2 border-b-2 ${
              activeTab === "BUDGET_VARIANCE"
                ? "border-primary text-primary bg-primary/5"
                : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/50"
            }`}
          >
            <TrendingUp className="h-4 w-4" /> 3. Budget vs Actual Variance
          </button>

          <button
            onClick={() => setActiveTab("ANALYTICS")}
            className={`px-4 py-2 text-xs font-bold rounded-t-lg transition flex items-center gap-2 border-b-2 ${
              activeTab === "ANALYTICS"
                ? "border-primary text-primary bg-primary/5"
                : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/50"
            }`}
          >
            <Building2 className="h-4 w-4" /> 4. Cross-Centre & Benchmark
          </button>

          <button
            onClick={() => setActiveTab("LEDGER")}
            className={`px-4 py-2 text-xs font-bold rounded-t-lg transition flex items-center gap-2 border-b-2 ${
              activeTab === "LEDGER"
                ? "border-primary text-primary bg-primary/5"
                : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/50"
            }`}
          >
            <FileText className="h-4 w-4" /> 5. Transaction Ledger & Tagging ({allTransactions.length})
          </button>
        </div>

        {/* Tab 1: Hierarchy Tree Builder */}
        {activeTab === "TREE" && (
          <CostCentreTreeBuilder
            tree={tree}
            onRefresh={handleRefresh}
            onSelectNodeForLedger={nodeId => setSelectedNodeIdForLedger(nodeId)}
            onOpenRevisionModal={handleOpenRevisionModal}
            onOpenAllocationModal={handleOpenAllocationModal}
          />
        )}

        {/* Tab 2: Profit & Loss (P&L) Reports */}
        {activeTab === "PNL" && (
          <CostCentrePnLView
            tree={tree}
            onSelectNodeForLedger={nodeId => setSelectedNodeIdForLedger(nodeId)}
          />
        )}

        {/* Tab 3: Budget vs Actual Variance Report */}
        {activeTab === "BUDGET_VARIANCE" && (
          <BudgetVsActualReport
            tree={tree}
            onOpenRevisionModal={handleOpenRevisionModal}
          />
        )}

        {/* Tab 4: Cross-Centre Benchmark Analytics */}
        {activeTab === "ANALYTICS" && (
          <CrossCentreAnalytics tree={tree} />
        )}

        {/* Tab 5: Unified Transaction Ledger */}
        {activeTab === "LEDGER" && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-card p-3 rounded-lg border border-border">
              <div className="flex items-center gap-3 flex-1">
                <div className="relative max-w-sm flex-1">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search Voucher, Cost Centre, or Memo..."
                    value={ledgerSearch}
                    onChange={e => setLedgerSearch(e.target.value)}
                    className="pl-8 h-8 text-xs"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">Type:</span>
                  <select
                    value={ledgerTypeFilter}
                    onChange={e => setLedgerTypeFilter(e.target.value)}
                    className="h-8 px-2 text-xs rounded border border-border bg-background"
                  >
                    <option value="all">All Entries</option>
                    <option value="DEBIT">Debit (Cost)</option>
                    <option value="CREDIT">Credit (Revenue / Offset)</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  className="h-8 gap-1.5 text-xs"
                  onClick={() => handleOpenPostingModal()}
                >
                  <Plus className="h-3.5 w-3.5" /> Post Transaction
                </Button>
              </div>
            </div>

            <div className="bg-card border border-border rounded-lg overflow-hidden shadow-sm">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/60 border-b border-border text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                  <tr>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Voucher #</th>
                    <th className="py-2.5 px-3">Cost Centre Node & Path</th>
                    <th className="py-2.5 px-3">Accounting Head</th>
                    <th className="py-2.5 px-3">Voucher Type</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3">Entry Type</th>
                    <th className="py-2.5 px-3 text-right">Amount (₹)</th>
                    <th className="py-2.5 px-3">Memo / Narration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60 font-mono text-[11px]">
                  {allTransactions
                    .filter(t => {
                      if (ledgerTypeFilter !== "all" && t.transaction_type !== ledgerTypeFilter) return false;
                      if (ledgerSearch) {
                        const q = ledgerSearch.toLowerCase();
                        return (
                          t.voucher_no.toLowerCase().includes(q) ||
                          t.cost_centre_name.toLowerCase().includes(q) ||
                          t.cost_centre_path.toLowerCase().includes(q) ||
                          t.notes.toLowerCase().includes(q) ||
                          t.accounting_head_name.toLowerCase().includes(q)
                        );
                      }
                      return true;
                    })
                    .map(row => (
                      <tr key={row.id} className="hover:bg-muted/30 transition">
                        <td className="py-2 px-3 font-sans text-muted-foreground">{row.date}</td>
                        <td className="py-2 px-3 font-bold text-primary">{row.voucher_no}</td>
                        <td className="py-2 px-3 font-sans">
                          <button
                            onClick={() => setSelectedNodeIdForLedger(row.cost_centre_id)}
                            className="text-left font-semibold text-foreground hover:underline"
                          >
                            {row.cost_centre_name}
                          </button>
                          <div className="text-[10px] text-muted-foreground font-mono">{row.cost_centre_path}</div>
                        </td>
                        <td className="py-2 px-3 font-sans text-foreground">{row.accounting_head_name}</td>
                        <td className="py-2 px-3 font-sans">
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-muted text-muted-foreground">
                            {row.voucher_type}
                          </span>
                        </td>
                        <td className="py-2 px-3 font-sans text-muted-foreground text-[10px]">
                          {row.accounting_head_category.replace(/_/g, ' ')}
                        </td>
                        <td className="py-2 px-3 font-sans">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            row.transaction_type === "DEBIT"
                              ? "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400"
                              : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400"
                          }`}>
                            {row.transaction_type === "DEBIT" ? "DEBIT (Cost)" : "CREDIT (Rev)"}
                          </span>
                        </td>
                        <td className={`py-2 px-3 text-right font-bold ${
                          row.transaction_type === "DEBIT" ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"
                        }`}>
                          ₹ {row.amount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-2 px-3 font-sans text-muted-foreground text-[11px] max-w-xs truncate">
                          {row.notes}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* --- REUSABLE MODALS --- */}
      <BudgetRevisionModal
        open={isRevisionModalOpen}
        onOpenChange={setIsRevisionModalOpen}
        node={revisionTargetNode}
        onSuccess={handleRefresh}
      />

      <CostAllocationModal
        open={isAllocationModalOpen}
        onOpenChange={setIsAllocationModalOpen}
        poolNode={allocationPoolNode}
        onSuccess={handleRefresh}
      />

      <PostingSimulatorModal
        open={isPostingModalOpen}
        onOpenChange={setIsPostingModalOpen}
        initialNodeId={postingNodeId}
        onSuccess={handleRefresh}
      />
    </div>
  );
}
