import { createFileRoute, Link, Outlet, useMatchRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { 
  Plus, Search, Filter, Truck, Eye, Trash2, CheckCircle2, 
  RotateCcw, Calendar, FileText, MapPin, Building2, User, 
  Layers3, Scale, ShieldCheck, ExternalLink, ArrowRight
} from "lucide-react";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { 
  DispatchRecord, 
  DispatchStatus, 
  fetchDispatchesFromDatabase, 
  deleteDispatchFromDatabase, 
  updateDispatchStatusInDatabase 
} from "@/lib/dispatch-types";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/dispatch")({
  head: () => ({ meta: [{ title: "Dispatch Management · Precast ERP" }] }),
  component: DispatchPage,
});

function DispatchPage() {
  const matchRoute = useMatchRoute();
  const navigate = Route.useNavigate();
  const isRoot = matchRoute({ to: "/dispatch", fuzzy: false });
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);
  
  // View Details Modal State
  const [selectedDispatch, setSelectedDispatch] = useState<DispatchRecord | null>(null);
  const [isViewOpen, setIsViewOpen] = useState(false);
  const [isDeletingId, setIsDeletingId] = useState<string | null>(null);

  // Live Query directly from Supabase Database
  const { data: dispatches = [], isLoading, isError, error, refetch } = useQuery<DispatchRecord[]>({
    queryKey: ["dispatches_list"],
    queryFn: async () => {
      return await fetchDispatchesFromDatabase();
    },
  });

  // Calculate live dynamic KPI metrics
  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const kpis = useMemo(() => {
    const todayCount = dispatches.filter(
      (d) => d.date === todayStr || d.dc_date === todayStr || (d.created_at && d.created_at.startsWith(todayStr))
    ).length;

    const onRoadCount = dispatches.filter(
      (d) => d.status === "Dispatched" || d.status === "In-Transit"
    ).length;

    const deliveredElements = dispatches
      .filter((d) => d.status === "Delivered")
      .reduce((sum, d) => sum + (Number(d.elements) || Number(d.elements_count) || (d.items?.length || 0)), 0);

    const pendingWeight = dispatches
      .filter((d) => d.status === "Loaded" || d.status === "Draft" || d.status === "Submitted")
      .reduce((sum, d) => sum + (Number(d.net_weight) || Number(d.weighment_weight) || 0), 0);

    return {
      todayCount,
      onRoadCount,
      deliveredElements,
      pendingWeight: pendingWeight > 0 ? `${pendingWeight.toFixed(1)} T` : "0.0 T",
    };
  }, [dispatches, todayStr]);

  const dispatchAccessor = (d: DispatchRecord, key: string) => {
    if (key === "elements") return String(d.elements || d.elements_count || d.items?.length || 0);
    return String((d as any)[key] || "");
  };

  const filteredDispatches = useMemo(() => {
    const base = dispatches.filter((d) => {
      const matchStatus = statusFilter === "all" || d.status === statusFilter;
      const q = search.trim().toLowerCase();
      const matchSearch =
        !q ||
        [d.dn, d.dc_no, d.date, d.dc_date, d.vehicle, d.vehicle_reg, d.driver, d.driver_name, d.project, d.project_code, d.project_name, d.transporter]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q));
      return matchStatus && matchSearch;
    });
    return applyColumnFilters(base, colState, dispatchAccessor);
  }, [dispatches, search, statusFilter, colState]);

  // Handle status update directly in Supabase
  const handleUpdateStatus = async (dispatch: DispatchRecord, newStatus: DispatchStatus) => {
    try {
      await updateDispatchStatusInDatabase(dispatch.id, dispatch.dn || dispatch.dc_no, newStatus);
      queryClient.invalidateQueries({ queryKey: ["dispatches_list"] });
      toast.success(`Dispatch ${dispatch.dn || dispatch.dc_no} marked as ${newStatus} in database`);
      if (selectedDispatch && selectedDispatch.id === dispatch.id) {
        setSelectedDispatch({
          ...selectedDispatch,
          status: newStatus,
          updated_at: new Date().toISOString()
        });
      }
    } catch (err: any) {
      toast.error("Failed to update status in database: " + err.message);
    }
  };

  // Handle delete dispatch directly from Supabase
  const handleDeleteDispatch = async (dispatch: DispatchRecord) => {
    if (!window.confirm(`Are you sure you want to permanently delete dispatch ${dispatch.dn || dispatch.dc_no} from database?`)) {
      return;
    }

    setIsDeletingId(dispatch.id);
    try {
      await deleteDispatchFromDatabase(dispatch.id, dispatch.dn || dispatch.dc_no);
      queryClient.invalidateQueries({ queryKey: ["dispatches_list"] });
      toast.success(`Dispatch ${dispatch.dn || dispatch.dc_no} deleted from database`);
      if (selectedDispatch && selectedDispatch.id === dispatch.id) {
        setIsViewOpen(false);
        setSelectedDispatch(null);
      }
    } catch (err: any) {
      toast.error("Failed to delete dispatch: " + err.message);
    } finally {
      setIsDeletingId(null);
    }
  };

  if (!isRoot) {
    return <Outlet />;
  }

  return (
    <div>
      <PageHeader 
        title="Dispatch Management" 
        actions={
          <div className="flex items-center gap-2">
            <Button 
              variant="outline" 
              size="sm" 
              onClick={() => refetch()} 
              className="gap-1.5 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Refresh
            </Button>
            <Button 
              size="sm" 
              className="gap-1.5 bg-primary text-primary-foreground font-semibold" 
              onClick={() => navigate({ to: "/dispatch/create" })}
            >
              <Plus className="h-3.5 w-3.5" /> New Dispatch
            </Button>
          </div>
        }
      />
      <div className="p-6 space-y-5">
        {/* Dynamic KPI Metrics */}
        <div className="grid md:grid-cols-4 gap-3">
          <StatCard label="Today's Dispatches" value={kpis.todayCount} />
          <StatCard label="Vehicles On Road" value={kpis.onRoadCount} accent="accent" />
          <StatCard label="Elements Delivered" value={kpis.deliveredElements} accent="green" />
          <StatCard label="Pending Load" value={kpis.pendingWeight} />
        </div>

        <div className="border border-border rounded-sm bg-card overflow-hidden shadow-xs">
          {/* Table Header Filter Toolbar */}
          <div className="px-4 py-3 border-b border-border bg-muted/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-primary" />
              <span className="font-semibold text-sm text-foreground">Dispatch Deliveries</span>
              <span className="text-xs text-muted-foreground">
                ({filteredDispatches.length} of {dispatches.length})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              <div className="relative w-full sm:w-56">
                <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                <Input
                  placeholder="Search DN #, vehicle, driver..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-8 pl-8 text-xs bg-background"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <Filter className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="h-8 w-36 text-xs bg-background">
                    <SelectValue placeholder="All Statuses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="Delivered">Delivered</SelectItem>
                    <SelectItem value="Dispatched">Dispatched</SelectItem>
                    <SelectItem value="In-Transit">In-Transit</SelectItem>
                    <SelectItem value="Loaded">Loaded</SelectItem>
                    <SelectItem value="Draft">Draft</SelectItem>
                    <SelectItem value="Submitted">Submitted</SelectItem>
                    <SelectItem value="Approved">Approved</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/30 border-b border-border">
                <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                  <th className="text-left px-4 py-2.5">
                    <ColumnFilterHeader label="DN #" columnKey="dn" data={dispatches} accessor={dispatchAccessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="text-left px-4 py-2.5">
                    <ColumnFilterHeader label="Date" columnKey="date" data={dispatches} accessor={dispatchAccessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="text-left px-4 py-2.5">
                    <ColumnFilterHeader label="Vehicle" columnKey="vehicle" data={dispatches} accessor={dispatchAccessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="text-left px-4 py-2.5">
                    <ColumnFilterHeader label="Driver / Transporter" columnKey="driver" data={dispatches} accessor={dispatchAccessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="text-left px-4 py-2.5">
                    <ColumnFilterHeader label="Project" columnKey="project" data={dispatches} accessor={dispatchAccessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="text-right px-4 py-2.5">
                    <ColumnFilterHeader label="Elements" columnKey="elements" data={dispatches} accessor={dispatchAccessor} state={colState} onStateChange={setColState} className="justify-end" />
                  </th>
                  <th className="text-left px-4 py-2.5">
                    <ColumnFilterHeader label="Status" columnKey="status" data={dispatches} accessor={dispatchAccessor} state={colState} onStateChange={setColState} />
                  </th>
                  <th className="text-center px-4 py-2.5 w-24">Actions</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-sm text-muted-foreground italic">
                      Loading dispatches from database...
                    </td>
                  </tr>
                ) : isError ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-sm text-destructive">
                      Failed to load dispatches from database: {(error as Error)?.message || "Unknown error"}
                    </td>
                  </tr>
                ) : filteredDispatches.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center">
                      <div className="flex flex-col items-center justify-center space-y-2 text-muted-foreground">
                        <Truck className="h-8 w-8 opacity-40 text-muted-foreground" />
                        <p className="text-sm font-semibold text-foreground">No dispatches recorded yet</p>
                        <p className="text-xs text-muted-foreground max-w-sm">
                          Create a new dispatch entry to generate delivery notes and log precast shipments.
                        </p>
                        <Button 
                          size="sm" 
                          variant="outline" 
                          className="mt-2 text-xs" 
                          onClick={() => navigate({ to: "/dispatch/create" })}
                        >
                          <Plus className="h-3.5 w-3.5 mr-1" /> Create First Dispatch
                        </Button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredDispatches.map((d) => (
                    <tr key={d.id || d.dn} className="border-b border-border/60 hover:bg-accent/5 transition-colors">
                      <td className="px-4 py-3 mono font-bold text-primary">
                        <button 
                          onClick={() => { setSelectedDispatch(d); setIsViewOpen(true); }}
                          className="hover:underline focus:outline-none"
                        >
                          {d.dn || d.dc_no}
                        </button>
                      </td>
                      <td className="px-4 py-3 mono text-xs text-muted-foreground">{d.date || d.dc_date}</td>
                      <td className="px-4 py-3 mono text-xs font-semibold text-foreground">{d.vehicle || d.vehicle_reg || "—"}</td>
                      <td className="px-4 py-3 text-foreground font-medium">
                        <div>{d.driver || d.driver_name || "—"}</div>
                        {d.transporter && <div className="text-[11px] text-muted-foreground">{d.transporter}</div>}
                      </td>
                      <td className="px-4 py-3 mono text-xs text-muted-foreground">
                        {d.project || d.project_name || d.project_code || "—"}
                      </td>
                      <td className="px-4 py-3 text-right tabular font-bold">
                        {d.elements || d.elements_count || d.items?.length || 0}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={d.status} />
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-primary"
                            title="View Dispatch Details"
                            onClick={() => { setSelectedDispatch(d); setIsViewOpen(true); }}
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-destructive"
                            title="Delete Dispatch"
                            disabled={isDeletingId === d.id}
                            onClick={() => handleDeleteDispatch(d)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-500" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* VIEW DETAILS MODAL */}
      <Dialog open={isViewOpen} onOpenChange={setIsViewOpen}>
        <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col p-0 overflow-hidden">
          {selectedDispatch && (
            <>
              <DialogHeader className="p-5 border-b border-border bg-muted/10">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs uppercase tracking-wider text-muted-foreground mono font-semibold">
                      Dispatch Challan Details
                    </div>
                    <DialogTitle className="text-lg font-bold text-foreground flex items-center gap-2 mt-0.5">
                      {selectedDispatch.dn || selectedDispatch.dc_no}
                      <StatusBadge status={selectedDispatch.status} />
                    </DialogTitle>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-muted-foreground">Date</div>
                    <div className="text-sm font-semibold mono text-foreground">
                      {selectedDispatch.date || selectedDispatch.dc_date}
                    </div>
                  </div>
                </div>
              </DialogHeader>

              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                {/* Header Information Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-lg bg-muted/10 border border-border text-xs">
                  <div>
                    <span className="text-muted-foreground block">Project</span>
                    <span className="font-semibold text-foreground">
                      {selectedDispatch.project || selectedDispatch.project_name || "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Transporter</span>
                    <span className="font-semibold text-foreground">
                      {selectedDispatch.transporter || "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Vehicle Reg</span>
                    <span className="font-semibold mono text-foreground">
                      {selectedDispatch.vehicle || selectedDispatch.vehicle_reg || "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Driver</span>
                    <span className="font-semibold text-foreground">
                      {selectedDispatch.driver || selectedDispatch.driver_name || "—"}
                    </span>
                  </div>

                  <div>
                    <span className="text-muted-foreground block">Work Order Ref</span>
                    <span className="font-semibold mono text-foreground">
                      {selectedDispatch.work_order_ref || "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Trip Type</span>
                    <span className="font-semibold text-foreground">
                      {selectedDispatch.trip_type || "One Way"}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Net Weight</span>
                    <span className="font-semibold mono text-foreground">
                      {Number(selectedDispatch.net_weight || selectedDispatch.weighment_weight || 0).toFixed(2)} MT
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">E-Way Bill</span>
                    <span className="font-semibold mono text-foreground">
                      {selectedDispatch.eway_bill_no || "—"}
                    </span>
                  </div>
                </div>

                {/* Items Table */}
                <div className="border border-border rounded-lg overflow-hidden">
                  <div className="px-4 py-2.5 bg-muted/20 border-b border-border flex items-center justify-between text-xs font-semibold">
                    <span className="flex items-center gap-1.5">
                      <Layers3 className="h-4 w-4 text-primary" /> Dispatched Elements ({selectedDispatch.items?.length || selectedDispatch.elements || 0})
                    </span>
                  </div>
                  <table className="w-full text-xs text-left">
                    <thead className="bg-muted/30 border-b border-border text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 text-center w-10">#</th>
                        <th className="px-3 py-2">Category</th>
                        <th className="px-3 py-2">Mark No.</th>
                        <th className="px-3 py-2">Source</th>
                        <th className="px-3 py-2 text-right">Weight (MT)</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/40">
                      {(!selectedDispatch.items || selectedDispatch.items.length === 0) ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-6 text-center text-muted-foreground italic">
                            No individual element breakdown stored for this legacy record.
                          </td>
                        </tr>
                      ) : (
                        selectedDispatch.items.map((it, idx) => (
                          <tr key={it.id || idx} className="hover:bg-accent/5">
                            <td className="px-3 py-2 text-center text-muted-foreground">{idx + 1}</td>
                            <td className="px-3 py-2 font-medium text-foreground">{it.type}</td>
                            <td className="px-3 py-2 font-mono text-primary font-bold">{it.element}</td>
                            <td className="px-3 py-2">
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-muted text-muted-foreground">
                                {it.source || "YARD"}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right tabular mono">
                              {it.weight > 0 ? it.weight.toFixed(2) + " T" : "—"}
                            </td>
                            <td className="px-3 py-2 text-right tabular font-semibold">{it.qty} Nos</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Quick Status Updater */}
                <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded bg-muted/10 border border-border">
                  <span className="text-xs font-semibold text-muted-foreground">Update Dispatch Status:</span>
                  <div className="flex flex-wrap gap-2">
                    <Button 
                      size="sm" 
                      variant={selectedDispatch.status === "Loaded" ? "default" : "outline"} 
                      className="h-7 text-xs"
                      onClick={() => handleUpdateStatus(selectedDispatch, "Loaded")}
                    >
                      Loaded
                    </Button>
                    <Button 
                      size="sm" 
                      variant={selectedDispatch.status === "Dispatched" ? "default" : "outline"} 
                      className="h-7 text-xs"
                      onClick={() => handleUpdateStatus(selectedDispatch, "Dispatched")}
                    >
                      Dispatched
                    </Button>
                    <Button 
                      size="sm" 
                      variant={selectedDispatch.status === "In-Transit" ? "default" : "outline"} 
                      className="h-7 text-xs"
                      onClick={() => handleUpdateStatus(selectedDispatch, "In-Transit")}
                    >
                      In-Transit
                    </Button>
                    <Button 
                      size="sm" 
                      variant={selectedDispatch.status === "Delivered" ? "default" : "outline"} 
                      className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                      onClick={() => handleUpdateStatus(selectedDispatch, "Delivered")}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Delivered
                    </Button>
                  </div>
                </div>
              </div>

              <DialogFooter className="p-4 border-t border-border bg-muted/10 flex justify-between items-center">
                <Button 
                  variant="destructive" 
                  size="sm" 
                  onClick={() => handleDeleteDispatch(selectedDispatch)}
                  className="text-xs"
                >
                  <Trash2 className="h-3.5 w-3.5 mr-1.5" /> Delete Dispatch
                </Button>
                <Button variant="outline" size="sm" onClick={() => setIsViewOpen(false)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

