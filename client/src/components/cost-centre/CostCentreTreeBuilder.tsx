import React, { useState } from "react";
import { 
  CostCentreNode, 
  CostCentreTreeNode, 
  costCentreApi, 
  CostCentreType, 
  AllocationBasis 
} from "@/lib/cost-centre-api";
import { PRECAST_INDUSTRY_TEMPLATES, DEFAULT_ACCOUNTING_HEADS } from "@/lib/precast-templates-data";
import { 
  ChevronRight, 
  ChevronDown, 
  Plus, 
  Pencil, 
  Trash2, 
  FolderPlus, 
  Sparkles, 
  TrendingUp, 
  Layers, 
  ShieldAlert, 
  CheckCircle2, 
  AlertTriangle, 
  Percent, 
  Scale, 
  Search,
  Building2,
  FileSpreadsheet,
  ArrowUpRight,
  Info
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";

interface Props {
  tree: CostCentreTreeNode[];
  onRefresh: () => void;
  onSelectNodeForLedger: (nodeId: string) => void;
  onOpenRevisionModal: (node: CostCentreNode) => void;
  onOpenAllocationModal: (poolNode: CostCentreNode) => void;
}

export const CostCentreTreeBuilder: React.FC<Props> = ({
  tree,
  onRefresh,
  onSelectNodeForLedger,
  onOpenRevisionModal,
  onOpenAllocationModal,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({
    "wo-apollo-001": true,
    "cc-shared-pool": true,
    "pc-girls-tower": true,
    "pc-boys-tower": true,
    "gt-prod": true,
    "bt-prod": true,
  });

  // Modal States
  const [isAddEditOpen, setIsAddEditOpen] = useState(false);
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [editingNode, setEditingNode] = useState<CostCentreNode | null>(null);
  const [parentForNewNode, setParentForNewNode] = useState<CostCentreNode | null>(null);

  // Form Fields
  const [formCode, setFormCode] = useState("");
  const [formName, setFormName] = useState("");
  const [formType, setFormType] = useState<CostCentreType>("COST_CENTRE");
  const [formIsPool, setFormIsPool] = useState(false);
  const [formAllocBasis, setFormAllocBasis] = useState<AllocationBasis>("BY_VALUE");
  const [formBudget, setFormBudget] = useState<number>(0);
  const [formQuantity, setFormQuantity] = useState<number>(0);
  const [formAccountingHead, setFormAccountingHead] = useState<string>("");
  const [formDescription, setFormDescription] = useState("");

  // Template Blueprint Wizard States
  const [selectedTemplateId, setSelectedTemplateId] = useState("tpl-hostel-residential");
  const [tplWOCode, setTplWOCode] = useState("WO-KIMS-002");
  const [tplWOName, setTplWOName] = useState("KIMS Medical College - Multi-Speciality Precast Block");
  const [tplClient, setTplClient] = useState("KIMS Healthcare Foundation");
  const [tplTowers, setTplTowers] = useState("Hospital Block A, Hospital Block B, Doctors Residence");
  const [tplBudget, setTplBudget] = useState<number>(24000000);

  const toggleExpand = (id: string) => {
    setExpandedNodes(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const expandAll = () => {
    const allExp: Record<string, boolean> = {};
    const traverse = (nodes: CostCentreTreeNode[]) => {
      nodes.forEach(n => {
        allExp[n.id] = true;
        if (n.children && n.children.length > 0) traverse(n.children);
      });
    };
    traverse(tree);
    setExpandedNodes(allExp);
  };

  const collapseAll = () => {
    setExpandedNodes({});
  };

  const openAddChildModal = (parentNode: CostCentreNode) => {
    setEditingNode(null);
    setParentForNewNode(parentNode);
    setFormCode("");
    setFormName("");
    setFormType("COST_CENTRE");
    setFormIsPool(false);
    setFormAllocBasis("BY_VALUE");
    setFormBudget(0);
    setFormQuantity(0);
    setFormAccountingHead("");
    setFormDescription("");
    setIsAddEditOpen(true);
  };

  const openEditModal = (node: CostCentreNode) => {
    setEditingNode(node);
    setParentForNewNode(null);
    setFormCode(node.code);
    setFormName(node.name);
    setFormType(node.centre_type);
    setFormIsPool(node.is_allocation_pool);
    setFormAllocBasis(node.allocation_basis || "BY_VALUE");
    setFormBudget(node.base_budget || 0);
    setFormQuantity(node.quantity || 0);
    setFormAccountingHead(node.accounting_head_id || "");
    setFormDescription(node.description || "");
    setIsAddEditOpen(true);
  };

  const handleSaveNode = () => {
    if (!formCode.trim() || !formName.trim()) {
      toast.error("Please enter both Code and Cost Centre Name");
      return;
    }

    if (editingNode) {
      // Update
      costCentreApi.updateNode(editingNode.id, {
        code: formCode.toUpperCase().trim(),
        name: formName.trim(),
        centre_type: formType,
        is_allocation_pool: formIsPool,
        allocation_basis: formIsPool ? formAllocBasis : undefined,
        base_budget: Number(formBudget) || 0,
        revised_budget: editingNode.revised_budget || Number(formBudget) || 0,
        quantity: Number(formQuantity) || 0,
        accounting_head_id: formAccountingHead || undefined,
        description: formDescription.trim()
      });
      toast.success("Cost Centre updated successfully");
    } else {
      // Add Child
      const parentId = parentForNewNode ? parentForNewNode.id : null;
      const workOrderId = parentForNewNode ? parentForNewNode.work_order_id : `wo-${Date.now()}`;

      costCentreApi.addNode({
        code: formCode.toUpperCase().trim(),
        name: formName.trim(),
        parent_id: parentId,
        work_order_id: workOrderId,
        centre_type: formType,
        is_leaf: true,
        is_allocation_pool: formIsPool,
        allocation_basis: formIsPool ? formAllocBasis : undefined,
        base_budget: Number(formBudget) || 0,
        revised_budget: Number(formBudget) || 0,
        quantity: Number(formQuantity) || 0,
        status: "ACTIVE",
        accounting_head_id: formAccountingHead || undefined,
        description: formDescription.trim(),
        level: 0,
        path: ""
      });
      toast.success("Cost Centre child node created");
    }

    setIsAddEditOpen(false);
    onRefresh();
  };

  const handleDeleteNode = (node: CostCentreNode) => {
    if (confirm(`Are you sure you want to delete "${node.name}" (${node.code})?`)) {
      const res = costCentreApi.deleteNode(node.id);
      if (res.success) {
        toast.success("Cost Centre node deleted");
        onRefresh();
      } else {
        toast.error(res.message || "Failed to delete node");
      }
    }
  };

  const handleApplyTemplate = () => {
    if (!tplWOCode.trim() || !tplWOName.trim() || !tplClient.trim()) {
      toast.error("Please enter Work Order Code, Project Name, and Client Name");
      return;
    }

    const towers = tplTowers.split(",").map(t => t.trim()).filter(Boolean);
    if (towers.length === 0) {
      toast.error("Please specify at least one Tower / Sub-Structure name");
      return;
    }

    const res = costCentreApi.cloneTemplateToWorkOrder(
      selectedTemplateId,
      tplWOCode,
      tplWOName,
      tplClient,
      towers,
      Number(tplBudget) || 10000000
    );

    if (res.success) {
      toast.success(`Successfully generated full Precast hierarchy for "${tplWOName}"!`);
      setIsTemplateModalOpen(false);
      onRefresh();
      expandAll();
    } else {
      toast.error(res.error || "Failed to generate template");
    }
  };

  // Filter tree nodes based on search
  const filterNode = (node: CostCentreTreeNode): boolean => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    const matchSelf = node.name.toLowerCase().includes(q) || node.code.toLowerCase().includes(q) || (node.path && node.path.toLowerCase().includes(q));
    const matchChild = node.children.some(c => filterNode(c));
    return matchSelf || matchChild;
  };

  // Render recursive row
  const renderTreeRow = (node: CostCentreTreeNode, depth: number = 0): React.ReactNode => {
    if (searchQuery && !filterNode(node)) return null;

    const hasChildren = node.children && node.children.length > 0;
    const isExpanded = expandedNodes[node.id] || !!searchQuery;
    const m = node.metrics;

    // Badge styling based on level and type
    const isRoot = node.level === 0;
    const isProfitCentre = node.centre_type === "PROFIT_CENTRE";
    const isPool = node.is_allocation_pool;

    let ragColor = "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400";
    if (m.rag_status === "AMBER") ragColor = "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400";
    if (m.rag_status === "RED") ragColor = "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-400";

    return (
      <React.Fragment key={node.id}>
        <tr 
          className={`border-b border-border/70 hover:bg-sky-50/40 dark:hover:bg-slate-900/60 transition-colors ${
            isRoot ? "bg-muted/30 font-semibold" : depth === 1 ? "bg-card font-medium" : "bg-background"
          }`}
        >
          {/* Node Name & Hierarchy Level */}
          <td className="py-2.5 px-3">
            <div className="flex items-center gap-1.5" style={{ paddingLeft: `${depth * 22}px` }}>
              {hasChildren ? (
                <button 
                  onClick={() => toggleExpand(node.id)} 
                  className="p-1 text-muted-foreground hover:text-foreground hover:bg-muted rounded transition"
                >
                  {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </button>
              ) : (
                <span className="w-6 inline-block text-center text-muted-foreground/40 text-xs">•</span>
              )}

              <div className="flex items-center gap-2">
                {/* Level / Type Badge */}
                {isRoot ? (
                  <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-purple-100 text-purple-800 dark:bg-purple-950/50 dark:text-purple-300 border border-purple-200">
                    L0 WORK ORDER
                  </span>
                ) : isProfitCentre ? (
                  <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200">
                    L1 PROFIT CENTRE
                  </span>
                ) : isPool ? (
                  <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 border border-amber-200 flex items-center gap-1">
                    <Scale className="h-2.5 w-2.5" /> SHARED POOL
                  </span>
                ) : node.is_leaf ? (
                  <span className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300 border border-sky-200">
                    LEAF POSTABLE
                  </span>
                ) : (
                  <span className="px-1.5 py-0.5 text-[9px] font-medium rounded bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                    L{node.level} STAGE
                  </span>
                )}

                {/* Node Title & Code */}
                <div className="flex flex-col">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-primary">{node.code}</span>
                    <span className="text-xs text-foreground font-medium">{node.name}</span>
                  </div>
                  {node.client_name && (
                    <span className="text-[11px] text-muted-foreground">Client: {node.client_name}</span>
                  )}
                  {node.description && (
                    <span className="text-[10px] text-muted-foreground/80 line-clamp-1">{node.description}</span>
                  )}
                </div>
              </div>
            </div>
          </td>

          {/* Budget Figure */}
          <td className="py-2.5 px-3 text-right">
            <div className="font-mono text-xs font-semibold text-foreground">
              ₹ {m.total_budget.toLocaleString("en-IN")}
            </div>
            {node.revised_budget !== node.base_budget && (
              <span className="text-[10px] text-muted-foreground">
                Base: ₹ {node.base_budget.toLocaleString("en-IN")}
              </span>
            )}
          </td>

          {/* Actual Expense Spent */}
          <td className="py-2.5 px-3 text-right font-mono text-xs font-bold text-rose-600 dark:text-rose-400">
            ₹ {m.total_expense.toLocaleString("en-IN")}
          </td>

          {/* Client Revenue (if Profit Centre / Work Order) */}
          <td className="py-2.5 px-3 text-right font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
            {m.total_revenue > 0 ? `₹ ${m.total_revenue.toLocaleString("en-IN")}` : "—"}
          </td>

          {/* Net Profit / Margin % */}
          <td className="py-2.5 px-3 text-right">
            {isProfitCentre || isRoot ? (
              <div>
                <div className={`font-mono text-xs font-bold ${m.net_profit_loss >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                  ₹ {m.net_profit_loss.toLocaleString("en-IN")}
                </div>
                <span className={`text-[10px] font-bold ${m.margin_percentage >= 20 ? "text-emerald-600" : m.margin_percentage >= 0 ? "text-amber-600" : "text-rose-600"}`}>
                  {m.margin_percentage > 0 ? `+${m.margin_percentage}%` : `${m.margin_percentage}%`}
                </span>
              </div>
            ) : (
              <span className="text-muted-foreground/40 text-xs">—</span>
            )}
          </td>

          {/* Budget Utilized & RAG Indicator */}
          <td className="py-2.5 px-3 text-center">
            <div className="flex flex-col items-center gap-1">
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${ragColor}`}>
                {m.spent_percentage}% Spent
              </span>
              <div className="w-20 bg-muted rounded-full h-1.5 overflow-hidden">
                <div 
                  className={`h-full ${m.rag_status === "RED" ? "bg-rose-500" : m.rag_status === "AMBER" ? "bg-amber-500" : "bg-emerald-500"}`} 
                  style={{ width: `${Math.min(m.spent_percentage, 100)}%` }} 
                />
              </div>
            </div>
          </td>

          {/* Action Tools */}
          <td className="py-2.5 px-3 text-right">
            <div className="flex items-center justify-end gap-1">
              {/* If Shared Pool, show Allocation Action */}
              {isPool && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-[11px] gap-1 bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300"
                  onClick={() => onOpenAllocationModal(node)}
                  title="Run Shared Cost Allocation Engine"
                >
                  <Scale className="h-3 w-3" /> Apportion
                </Button>
              )}

              {/* Revise Budget */}
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-1.5 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => onOpenRevisionModal(node)}
                title="Revise Budget & View Revision Log"
              >
                <TrendingUp className="h-3.5 w-3.5" />
              </Button>

              {/* View Ledger */}
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-1.5 text-xs text-sky-600 hover:text-sky-700 hover:bg-sky-50"
                onClick={() => onSelectNodeForLedger(node.id)}
                title="View Tagged Transactions Ledger"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
              </Button>

              {/* Add Child */}
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-1.5 text-xs text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"
                onClick={() => openAddChildModal(node)}
                title="Add Sub-Centre / Child Node"
              >
                <Plus className="h-3.5 w-3.5" />
              </Button>

              {/* Edit */}
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-1.5 text-xs text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                onClick={() => openEditModal(node)}
                title="Edit Cost Centre"
              >
                <Pencil className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              </Button>

              {/* Delete */}
              {!isRoot && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-1.5 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                  onClick={() => handleDeleteNode(node)}
                  title="Delete Node"
                >
                  <Trash2 className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                </Button>
              )}
            </div>
          </td>
        </tr>

        {/* Recursive Children */}
        {hasChildren && isExpanded && node.children.map(child => renderTreeRow(child, depth + 1))}
      </React.Fragment>
    );
  };

  return (
    <div className="space-y-4">
      {/* Top Action Toolbar */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 bg-card p-3 rounded-lg border border-border shadow-sm">
        <div className="flex items-center gap-2 flex-1 w-full md:w-auto">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search Cost Centre, Code, or Path..."
              className="pl-8 h-9 text-xs"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            />
          </div>
          <Button variant="outline" size="sm" className="h-9 text-xs" onClick={expandAll}>
            Expand All
          </Button>
          <Button variant="outline" size="sm" className="h-9 text-xs" onClick={collapseAll}>
            Collapse All
          </Button>
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto justify-end">
          <Button 
            size="sm" 
            variant="outline" 
            className="h-9 gap-1.5 text-xs font-semibold border-purple-200 text-purple-800 bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/40 dark:text-purple-300"
            onClick={() => setIsTemplateModalOpen(true)}
          >
            <Sparkles className="h-3.5 w-3.5 text-purple-600" /> Apply Precast Blueprint
          </Button>

          <Button 
            size="sm" 
            className="h-9 gap-1.5 text-xs font-semibold bg-primary text-primary-foreground shadow-sm"
            onClick={() => {
              setEditingNode(null);
              setParentForNewNode(null);
              setFormCode("");
              setFormName("");
              setFormType("PROFIT_CENTRE");
              setFormIsPool(false);
              setFormAllocBasis("BY_VALUE");
              setFormBudget(0);
              setFormQuantity(0);
              setFormAccountingHead("");
              setFormDescription("");
              setIsAddEditOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" /> New Work Order / Root Centre
          </Button>
        </div>
      </div>

      {/* Tree View Table */}
      <div className="bg-card border border-border rounded-lg overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/60 border-b border-border text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
              <tr>
                <th className="py-3 px-3 min-w-[320px]">Cost / Profit Centre Hierarchy</th>
                <th className="py-3 px-3 text-right">Budget (₹)</th>
                <th className="py-3 px-3 text-right">Actual Cost (₹)</th>
                <th className="py-3 px-3 text-right">RA Revenue (₹)</th>
                <th className="py-3 px-3 text-right">Net Margin</th>
                <th className="py-3 px-3 text-center">Budget Spent %</th>
                <th className="py-3 px-3 text-right w-[160px]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {tree.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-muted-foreground">
                    <Building2 className="h-8 w-8 mx-auto mb-2 opacity-40" />
                    <p className="font-medium">No cost centre hierarchy found.</p>
                    <p className="text-xs text-muted-foreground mt-1">Click "Apply Precast Blueprint" to generate standard Precast Towers and Stages.</p>
                  </td>
                </tr>
              ) : (
                tree.map(rootNode => renderTreeRow(rootNode, 0))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* --- MODAL 1: ADD / EDIT COST CENTRE NODE --- */}
      <Dialog open={isAddEditOpen} onOpenChange={setIsAddEditOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editingNode 
                ? `Edit Cost Centre: ${editingNode.name}` 
                : parentForNewNode 
                  ? `Add Sub-Centre under "${parentForNewNode.name}"` 
                  : "Create New Work Order Root Profit Centre"}
            </DialogTitle>
            <DialogDescription>
              Define classification, budgeting, and default accounting head tags.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-4 py-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">Code / Identifier *</label>
              <Input
                placeholder="e.g. GT-PROD-WALL"
                value={formCode}
                onChange={e => setFormCode(e.target.value)}
                className="h-8 font-mono text-xs uppercase"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">Cost Centre Name *</label>
              <Input
                placeholder="e.g. GT Walls (150mm Solid Precast)"
                value={formName}
                onChange={e => setFormName(e.target.value)}
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">Classification Type</label>
              <Select value={formType} onValueChange={(val: CostCentreType) => setFormType(val)}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PROFIT_CENTRE">Profit Centre (Receives RA Revenue + Expenses)</SelectItem>
                  <SelectItem value="COST_CENTRE">Cost Centre (Expenses & Direct Costs Only)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">Base Approved Budget (₹)</label>
              <Input
                type="number"
                placeholder="0"
                value={formBudget || ""}
                onChange={e => setFormBudget(Number(e.target.value))}
                className="h-8 font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">Quantity / Metric (e.g. Area m² or MT)</label>
              <Input
                type="number"
                placeholder="e.g. 5800"
                value={formQuantity || ""}
                onChange={e => setFormQuantity(Number(e.target.value))}
                className="h-8 font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">Default Accounting Head Tag</label>
              <Select value={formAccountingHead || "none"} onValueChange={v => setFormAccountingHead(v === "none" ? "" : v)}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Select Cost Element" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None / Folder Node</SelectItem>
                  {DEFAULT_ACCOUNTING_HEADS.map(ah => (
                    <SelectItem key={ah.id} value={ah.id}>
                      [{ah.code}] {ah.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="col-span-2 flex items-center gap-3 p-3 bg-muted/40 rounded-lg border border-border">
              <input
                type="checkbox"
                id="isPoolCheck"
                checked={formIsPool}
                onChange={e => setFormIsPool(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-primary"
              />
              <label htmlFor="isPoolCheck" className="text-xs font-medium cursor-pointer">
                <span className="font-bold text-foreground">Shared Cost Allocation Pool</span>
                <p className="text-[11px] text-muted-foreground">
                  Check this if this centre captures shared project overheads to be distributed to towers (e.g. Common Mobilisation, Site QA/QC).
                </p>
              </label>
            </div>

            {formIsPool && (
              <div className="col-span-2 space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Allocation Distribution Basis</label>
                <Select value={formAllocBasis} onValueChange={(val: AllocationBasis) => setFormAllocBasis(val)}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="BY_VALUE">Apportion By Budget / Value Share (%)</SelectItem>
                    <SelectItem value="BY_AREA">Apportion By Element Built-up Area (m²)</SelectItem>
                    <SelectItem value="BY_QUANTITY">Apportion By Tonnage / Element Quantity</SelectItem>
                    <SelectItem value="EQUAL_SPLIT">Equal 50:50 Split across Towers</SelectItem>
                    <SelectItem value="BY_MANUAL_RATIO">Custom Manual % Ratio</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="col-span-2 space-y-1.5">
              <label className="text-xs font-semibold text-foreground">Description / Scope Notes</label>
              <Input
                placeholder="Technical specifications, scope boundary, or notes"
                value={formDescription}
                onChange={e => setFormDescription(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsAddEditOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSaveNode}>
              {editingNode ? "Update Cost Centre" : "Create Node"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* --- MODAL 2: APPLY PRECAST BLUEPRINT WIZARD --- */}
      <Dialog open={isTemplateModalOpen} onOpenChange={setIsTemplateModalOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-purple-600" />
              Precast Industry Hierarchy Blueprint Generator
            </DialogTitle>
            <DialogDescription>
              Generate a complete multi-tier Cost & Profit Centre tree with Production, Logistics, and Erection stages in 1 click.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* Template Selection Cards */}
            <div className="grid grid-cols-3 gap-3">
              {PRECAST_INDUSTRY_TEMPLATES.map(tpl => {
                const isSelected = selectedTemplateId === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    onClick={() => setSelectedTemplateId(tpl.id)}
                    className={`p-3 rounded-lg border cursor-pointer transition ${
                      isSelected 
                        ? "border-purple-600 bg-purple-50/70 dark:bg-purple-950/40 shadow-sm" 
                        : "border-border hover:border-zinc-400 bg-card"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-purple-700 dark:text-purple-300">
                        {tpl.project_type.replace(/_/g, ' ')}
                      </span>
                      {isSelected && <CheckCircle2 className="h-4 w-4 text-purple-600" />}
                    </div>
                    <h4 className="font-bold text-xs mt-1 text-foreground">{tpl.name}</h4>
                    <p className="text-[11px] text-muted-foreground mt-1 line-clamp-3 leading-relaxed">
                      {tpl.description}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Template Parameters */}
            <div className="grid grid-cols-2 gap-3 p-4 bg-muted/30 rounded-lg border border-border">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Work Order Code *</label>
                <Input
                  value={tplWOCode}
                  onChange={e => setTplWOCode(e.target.value)}
                  className="h-8 font-mono text-xs uppercase"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Client Name *</label>
                <Input
                  value={tplClient}
                  onChange={e => setTplClient(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>

              <div className="col-span-2 space-y-1">
                <label className="text-xs font-semibold text-foreground">Work Order / Project Title *</label>
                <Input
                  value={tplWOName}
                  onChange={e => setTplWOName(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>

              <div className="col-span-2 space-y-1">
                <label className="text-xs font-semibold text-foreground">Towers / Profit Centres (Comma separated) *</label>
                <Input
                  value={tplTowers}
                  onChange={e => setTplTowers(e.target.value)}
                  placeholder="e.g. Girls Tower, Boys Tower, Dining Block"
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Total Approved Budget (₹)</label>
                <Input
                  type="number"
                  value={tplBudget || ""}
                  onChange={e => setTplBudget(Number(e.target.value))}
                  className="h-8 font-mono text-xs"
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsTemplateModalOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" className="bg-purple-600 hover:bg-purple-700 text-white gap-1.5" onClick={handleApplyTemplate}>
              <Sparkles className="h-3.5 w-3.5" /> Generate Hierarchy Tree
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
