import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useRef, useEffect, useMemo } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Save, Plus, Trash2, Printer, Search, X, Layers3, AlertTriangle, CheckCircle2, ArrowLeft } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/StatusBadge";
import { Checkbox } from "@/components/ui/checkbox";
import { 
  DispatchRecord, 
  fetchDispatchesFromDatabase,
  generateNextDNNumber, 
  saveDispatchToDatabase 
} from "@/lib/dispatch-types";

export const Route = createFileRoute("/dispatch/create")({
  head: () => ({ meta: [{ title: "New Dispatch · Precast ERP" }] }),
  component: DispatchCreatePage,
});

type DispatchElement = {
  id: string;
  type: string;
  element: string; // mark number
  unitRate: number;
  qty: number;
  weight: number; // 0 for manual
  source: "YARD" | "MANUAL";
  location?: string;
};

// A casted element is ready to dispatch: there is no curing wait.

function getDimensionsForType(type: string): string {
  if (type === "Column") return "400x400x3200 mm";
  if (type === "Beam") return "300x600x4500 mm";
  if (type === "Slab") return "150x1200x5200 mm";
  if (type === "Wall Panel" || type === "Panel") return "200x2400x3000 mm";
  if (type === "Staircase") return "1200x1500x2800 mm";
  return "200x1000x3000 mm";
}

/** Concrete density used for element weights (t/m³), as in the configurator. */
const CONCRETE_T_PER_M3 = 2.4;

/**
 * The element's own weight in tonnes: the stored weight, else its concrete volume
 * × density, else its dimensions. 0 when unknown (shown as "—").
 */
function elementWeightTonnes(el: any): number {
  let md: any = el?.mould_data || {};
  if (typeof md === "string") {
    try { md = JSON.parse(md); } catch { md = {}; }
  }
  const info = md?.info || {};
  const stored = Number(info.weight ?? md.weight ?? el?.weight);
  if (stored > 0) return Math.round(stored * 100) / 100;
  let vol = Number(el?.volume ?? info.volume ?? md.volume ?? md.concrete_volume);
  if (!(vol > 0)) {
    const l = Number(el?.length ?? info.length), w = Number(el?.width ?? info.width), h = Number(el?.height ?? info.height);
    if (l > 0 && w > 0 && h > 0) vol = (l * w * h) / 1e9;
  }
  return vol > 0 ? Math.round(vol * CONCRETE_T_PER_M3 * 100) / 100 : 0;
}

function DispatchCreatePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  
  // Section 01: Basic Information
  const [billing, setBilling] = useState("Client");
  const [dcNo, setDcNo] = useState("");
  const [dcDate, setDcDate] = useState(new Date().toISOString().slice(0, 10));
  const [dcStatus, setDcStatus] = useState("Draft");
  const [selectedProject, setSelectedProject] = useState("");
  const [workOrderNo, setWorkOrderNo] = useState("");
  const [transporter, setTransporter] = useState("");
  const [vehicleNo, setVehicleNo] = useState("");
  const [driverName, setDriverName] = useState("");

  // Section 02: Logistics & Trip
  const [tripType, setTripType] = useState("One Way");
  const [minWeight, setMinWeight] = useState<number | "">("");
  const [weighmentWeight, setWeighmentWeight] = useState<number | "">("");
  const [netWeight, setNetWeight] = useState<number | "">("");
  const [rate, setRate] = useState<number | "">("");
  const tripTotal = Number(netWeight) * Number(rate) || 0;

  // Section 03: Compliance & E-Invoice
  const [distance, setDistance] = useState<number | "">("");
  const [eWayBillNo, setEWayBillNo] = useState("");
  const [eWayBillDate, setEWayBillDate] = useState("");
  const [eWayValidUpto, setEWayValidUpto] = useState("");
  const [ackNo, setAckNo] = useState("");
  const [ackDate, setAckDate] = useState("");
  const [irnNo, setIrnNo] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [attachmentName, setAttachmentName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Section 04: Sourcing & Elements
  const [sourcingMode, setSourcingMode] = useState<"YARD" | "MANUAL">("YARD");
  const [elements, setElements] = useState<DispatchElement[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Manual Entry form fields
  const [manualType, setManualType] = useState("Column");
  const [manualElement, setManualElement] = useState("");

  const [manualQty, setManualQty] = useState<number | "">("");

  // Yard modal filtering states
  const [modalSearch, setModalSearch] = useState("");
  const [modalProject, setModalProject] = useState("all");
  const [modalCategory, setModalCategory] = useState("all");
  const [modalStatus, setModalStatus] = useState("all");
  const [modalSelectedIds, setModalSelectedIds] = useState<string[]>([]);

  // Fetch standard database master data
  const { data: dbProjects = [] } = useQuery({
    queryKey: ["project_master_dispatch"],
    queryFn: async () => {
      const { data, error } = await supabase.from("project_master").select("*");
      if (error) throw error;
      return data || [];
    }
  });

  const { data: dbElements = [], isLoading: isLoadingElements, refetch: refetchYardElements } = useQuery({
    queryKey: ["project_elements_dispatch_create"],
    queryFn: async () => {
      // Only elements in the yard (casted) are dispatchable
      const { data, error } = await supabase.from("project_elements" as any).select("*").in("status", ["Casted", "Ready"]);
      if (error) throw error;
      return data || [];
    }
  });

  // Auto-generate sequential DC / DN number from database records
  useEffect(() => {
    if (!dcNo) {
      fetchDispatchesFromDatabase()
        .then((existing) => setDcNo(generateNextDNNumber(existing)))
        .catch(() => setDcNo("DN-1101"));
    }
  }, []);

  // Dynamic calculations for yard inventory
  const yardInventory = useMemo(() => {
    // Select elements in the yard status
    const rawYard = dbElements.filter((el: any) => el.status === "Casted" || el.status === "Ready");

    return rawYard.map((el: any, index: number) => {
      const type = el.type || "Default";
      let status: "READY" | "QC_HOLD" | "RESERVED" = "READY";
      let disabledReason = "";

      if (el.status === "Reserved") {
        status = "RESERVED";
        disabledReason = "Reserved for Project";
      } else if (el.status === "QC Fail" || el.status === "QC Hold") {
        status = "QC_HOLD";
        disabledReason = "QC Hold / Quality Issue";
      }

      return {
        id: el.id,
        mark: el.mark,
        type: el.type || "Default",
        projectCode: el.project_code,
        zone: el.zone || "YZ-A",
        dimensions: getDimensionsForType(el.type),
        unitWeight: elementWeightTonnes(el),
        status,
        disabledReason,
        availableQty: 1
      };
    });
  }, [dbElements]);

  // Combined weight of elements sourced from the yard
  const totalYardWeight = useMemo(() => {
    return elements.reduce((sum, el) => sum + (el.source === "YARD" ? el.weight * el.qty : 0), 0);
  }, [elements]);

  // Filtered Yard elements for modal table
  const filteredYardInventory = useMemo(() => {
    return yardInventory.filter((item) => {
      const matchSearch = item.mark.toLowerCase().includes(modalSearch.toLowerCase()) ||
                          item.type.toLowerCase().includes(modalSearch.toLowerCase());
      const matchProj = modalProject === "all" ? true : item.projectCode === modalProject;
      const matchCat = modalCategory === "all" ? true : item.type === modalCategory;
      const matchStat = modalStatus === "all" ? true : item.status === modalStatus;

      return matchSearch && matchProj && matchCat && matchStat;
    });
  }, [yardInventory, modalSearch, modalProject, modalCategory, modalStatus]);

  // Trip config lists
  const transporters = ["Navata Transport", "VRL Logistics", "SafeExpress", "TCI Express", "Internal Fleet"];
  const tripTypes = ["One Way", "Round Trip", "Multi-Drop"];

  // File handler
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setAttachment(file);
      setAttachmentName(file.name);
      toast.success("Document attached successfully");
    }
  };

  // Manual entry submission
  const handleAddManualElement = () => {
    if (!manualElement || manualQty === "") {
      toast.error("Please fill all manual element fields");
      return;
    }
    const newEl: DispatchElement = {
      id: "manual-" + Date.now(),
      type: manualType,
      element: manualElement,
      unitRate: 0, // prices are not shown or kept on a dispatch
      qty: Number(manualQty),
      weight: 0,
      source: "MANUAL"
    };

    setElements(prev => [...prev, newEl]);
    setManualElement("");
    setManualQty("");
    toast.success("Manual item added successfully");
  };

  // Remove element from list
  const handleRemoveElement = (id: string) => {
    setElements(prev => prev.filter(el => el.id !== id));
    toast.success("Element removed from dispatch");
  };

  // Select/Deselect elements in Yard modal
  const handleToggleSelectId = (id: string) => {
    setModalSelectedIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleAddSelectedYard = () => {
    const selectedYardItems = yardInventory.filter(item => modalSelectedIds.includes(item.id));
    const newElements: DispatchElement[] = selectedYardItems.map(item => ({
      id: item.id,
      type: item.type,
      element: item.mark,
      unitRate: 0,
      qty: 1,
      weight: item.unitWeight,
      source: "YARD",
      location: item.zone
    }));

    setElements(prev => {
      // Remove any previously added element with same ID to prevent duplication
      const filteredPrev = prev.filter(el => !newElements.some(n => n.id === el.id));
      return [...filteredPrev, ...newElements];
    });

    setModalSelectedIds([]);
    setIsModalOpen(false);
    toast.success(`${newElements.length} elements added from Yard stock`);
  };

  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async (statusOverride: string) => {
    if (!dcNo) {
      toast.error("Please enter a DC / DN Number");
      return;
    }
    if (!selectedProject) {
      toast.error("Please select a project");
      return;
    }
    if (!transporter) {
      toast.error("Please select a transporter");
      return;
    }
    if (elements.length === 0) {
      toast.error("Please add at least one element to the dispatch list");
      return;
    }

    setIsSaving(true);
    try {
      const selectedProjectObj = dbProjects.find((p: any) => p.project_code === selectedProject || p.id === selectedProject);
      const projectName = selectedProjectObj?.project_name || selectedProject;
      const finalStatus = (statusOverride === "Submitted" ? "Dispatched" : statusOverride) as any;

      // Construct complete dispatch record
      const dispatchId = `disp-${Date.now()}`;
      const payload: DispatchRecord = {
        id: dispatchId,
        dn: dcNo,
        dc_no: dcNo,
        date: dcDate,
        dc_date: dcDate,
        vehicle: vehicleNo || "MH-12-AX-4421",
        vehicle_reg: vehicleNo || "MH-12-AX-4421",
        driver: driverName || transporter || "Driver",
        driver_name: driverName || transporter || "Driver",
        project: projectName,
        project_id: selectedProjectObj?.id || undefined,
        project_code: selectedProject,
        project_name: projectName,
        elements: elements.length,
        elements_count: elements.length,
        status: finalStatus,
        billing_entity: billing,
        work_order_ref: workOrderNo,
        transporter,
        trip_type: tripType,
        min_weight: Number(minWeight) || 0,
        weighment_weight: Number(weighmentWeight) || 0,
        net_weight: Number(netWeight) || totalYardWeight || 0,
        rate_per_mt: Number(rate) || 0,
        trip_total: tripTotal,
        distance: Number(distance) || 0,
        eway_bill_no: eWayBillNo,
        eway_bill_date: eWayBillDate,
        eway_valid_upto: eWayValidUpto,
        ack_no: ackNo,
        ack_date: ackDate,
        irn_no: irnNo,
        items: elements,
        attachment_url: attachmentName ? `/attachments/${attachmentName}` : undefined,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      // Save directly to Supabase Database (both dispatches and delivery_challans)
      await saveDispatchToDatabase(payload);

      // 3. If approved or submitted or dispatched, update elements status in yard
      if (finalStatus === "Dispatched" || finalStatus === "Approved" || finalStatus === "Submitted" || finalStatus === "Loaded") {
        const yardElementIds = elements.filter(el => el.source === "YARD").map(el => el.id);
        if (yardElementIds.length > 0) {
          try {
            await supabase
              .from("project_elements" as any)
              .update({ status: "Dispatched" })
              .in("id", yardElementIds);
          } catch (elErr) {
            console.warn("Could not update element status in supabase:", elErr);
          }
        }
      }

      // Invalidate queries so that /dispatch updates immediately
      queryClient.invalidateQueries({ queryKey: ["dispatches_list"] });
      queryClient.invalidateQueries({ queryKey: ["project_elements_dispatch_create"] });
      queryClient.invalidateQueries({ queryKey: ["project_elements_yard"] });

      toast.success(`Dispatch ${dcNo} saved successfully as ${finalStatus}!`);
      setTimeout(() => {
        navigate({ to: "/dispatch" });
      }, 600);
    } catch (err: any) {
      toast.error("Failed to save dispatch challan: " + err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const dispatchTotals = useMemo(() => {
    const totals = {
      qty: 0,
      weight: 0
    };
    elements.forEach(el => {
      totals.qty += el.qty;
      totals.weight += el.weight * el.qty;
    });
    return totals;
  }, [elements]);

  return (
    <div className="pb-24 bg-background min-h-screen">
      <PageHeader
        title="New Dispatch Entry"
        actions={
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 h-9"
            onClick={() => navigate({ to: "/dispatch" })}
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Dispatch
          </Button>
        }
      />
      
      <div className="max-w-6xl mx-auto mt-6 px-4 space-y-6">
        
        {/* SECTION 1: BASIC INFORMATION */}
        <div className="bg-card border border-border rounded-lg shadow-sm p-6">
          <h3 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2.5">
            <span className="w-5 h-5 rounded bg-primary/10 text-primary flex items-center justify-center text-xs font-bold">01</span>
            Basic Information
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Billing Entity</label>
              <Select value={billing} onValueChange={setBilling}>
                <SelectTrigger className="h-9"><SelectValue placeholder="Select Billing" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Client">Client</SelectItem>
                  <SelectItem value="Internal">Internal</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">DC Number (Auto) <span className="text-red-500 dark:text-red-400">*</span></label>
              <Input
                readOnly
                className="h-9 font-mono font-bold bg-muted/40 text-foreground cursor-not-allowed border-border/80 select-none"
                value={dcNo}
                placeholder="Auto-generated"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">DC Date <span className="text-red-500 dark:text-red-400">*</span></label>
              <Input type="date" className="h-9" value={dcDate} onChange={e => setDcDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Status Override</label>
              <Select value={dcStatus} onValueChange={setDcStatus}>
                <SelectTrigger className="h-9"><SelectValue placeholder="Select Status" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Draft">Draft</SelectItem>
                  <SelectItem value="Submitted">Submitted</SelectItem>
                  <SelectItem value="Approved">Approved</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Project <span className="text-red-500 dark:text-red-400">*</span></label>
              <Select value={selectedProject} onValueChange={setSelectedProject}>
                <SelectTrigger className="h-9"><SelectValue placeholder="Select Project" /></SelectTrigger>
                <SelectContent>
                  {dbProjects.map((p: any) => (
                    <SelectItem key={p.id} value={p.project_code}>{p.project_name} ({p.project_code})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Work Order Ref</label>
              <Input className="h-9" value={workOrderNo} onChange={e => setWorkOrderNo(e.target.value)} placeholder="e.g. WO-5509" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Transporter <span className="text-red-500 dark:text-red-400">*</span></label>
              <Select value={transporter} onValueChange={setTransporter}>
                <SelectTrigger className="h-9"><SelectValue placeholder="Select Transporter" /></SelectTrigger>
                <SelectContent>
                  {transporters.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Vehicle Registration</label>
              <Input className="h-9 uppercase" value={vehicleNo} onChange={e => setVehicleNo(e.target.value)} placeholder="e.g. MH-12-CD-7782" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Driver Name</label>
              <Input className="h-9" value={driverName} onChange={e => setDriverName(e.target.value)} placeholder="e.g. Ramesh Kale" />
            </div>
          </div>
        </div>

        {/* SECTION 2: LOGISTICS & TRIP */}
        <div className="bg-card border border-border rounded-lg shadow-sm p-6 space-y-4">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2.5">
            <span className="w-5 h-5 rounded bg-primary/10 text-primary flex items-center justify-center text-xs font-bold">02</span>
            Logistics & Trip
          </h3>

          {totalYardWeight > 0 && Number(netWeight) !== totalYardWeight && (
            <div className="bg-primary/10 border border-primary/20 text-primary p-4 rounded-md text-xs flex justify-between items-center">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-primary" />
                <span>Selected yard elements total <strong>{totalYardWeight.toFixed(2)} MT</strong>. Would you like to use this as the Net Weight?</span>
              </div>
              <Button 
                type="button" 
                size="sm" 
                onClick={() => setNetWeight(totalYardWeight)}
                className="h-7 text-xs px-3"
              >
                Use as Net Weight
              </Button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-5 gap-6">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Trip Configuration</label>
              <Select value={tripType} onValueChange={setTripType}>
                <SelectTrigger className="h-9"><SelectValue placeholder="Select Trip Type" /></SelectTrigger>
                <SelectContent>
                  {tripTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Min Weight (MT)</label>
              <Input type="number" min="0" step="0.01" className="h-9" value={minWeight} onChange={e => setMinWeight(e.target.value === "" ? "" : Number(e.target.value))} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Weighment Weight (MT)</label>
              <Input type="number" min="0" step="0.01" className="h-9" value={weighmentWeight} onChange={e => setWeighmentWeight(e.target.value === "" ? "" : Number(e.target.value))} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Net Weight (MT)</label>
              <Input type="number" min="0" step="0.01" className="h-9" value={netWeight} onChange={e => setNetWeight(e.target.value === "" ? "" : Number(e.target.value))} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Rate per MT (₹)</label>
              <Input type="number" min="0" step="0.01" className="h-9" value={rate} onChange={e => setRate(e.target.value === "" ? "" : Number(e.target.value))} />
            </div>
            
            <div className="md:col-span-5 flex justify-end">
              <div className="flex items-center gap-4 bg-muted/20 px-5 py-3 rounded border border-border shadow-sm">
                <span className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">Calculated Trip Total:</span>
                <span className="text-lg font-bold text-foreground">₹ {tripTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 3: COMPLIANCE & E-INVOICE */}
        <div className="bg-card border border-border rounded-lg shadow-sm p-6">
          <h3 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2.5">
            <span className="w-5 h-5 rounded bg-primary/10 text-primary flex items-center justify-center text-xs font-bold">03</span>
            Compliance & E-Invoice
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 items-start">
            <div className="space-y-6 md:col-span-3 grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Distance (kms)</label>
                <Input type="number" min="0" className="h-9" value={distance} onChange={e => setDistance(e.target.value === "" ? "" : Number(e.target.value))} />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">E-Way Bill Number</label>
                <Input className="h-9" value={eWayBillNo} onChange={e => setEWayBillNo(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">E-Way Bill Date</label>
                <Input type="date" className="h-9" value={eWayBillDate} onChange={e => setEWayBillDate(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Validity Upto Date</label>
                <Input type="date" className="h-9" value={eWayValidUpto} onChange={e => setEWayValidUpto(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">IRN Number</label>
                <Input className="h-9" value={irnNo} onChange={e => setIrnNo(e.target.value)} placeholder="64-character hex key" />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Ack Number</label>
                <Input className="h-9" value={ackNo} onChange={e => setAckNo(e.target.value)} />
              </div>
              <div className="space-y-1.5 md:col-span-3">
                <label className="text-xs font-medium text-muted-foreground">Ack Date</label>
                <Input type="date" className="h-9 md:w-[32%]" value={ackDate} onChange={e => setAckDate(e.target.value)} />
              </div>
            </div>

            {/* Document upload block */}
            <div className="space-y-2 w-full">
              <label className="text-xs font-medium text-muted-foreground">Supporting Document</label>
              <div className="border-2 border-dashed border-border rounded-lg bg-muted/10 p-5 text-center flex flex-col items-center justify-center min-h-[160px] relative overflow-hidden group hover:border-primary/50 transition-colors">
                <input type="file" ref={fileInputRef} className="hidden" accept=".pdf,.jpg,.jpeg,.png" onChange={handleFileChange} />
                {attachmentName ? (
                  <div className="space-y-2">
                    <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto" />
                    <p className="text-xs font-medium text-foreground truncate max-w-[200px]">{attachmentName}</p>
                    <div className="flex gap-2 justify-center">
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => fileInputRef.current?.click()}>Replace</Button>
                      <Button size="sm" variant="destructive" className="h-7 text-xs" onClick={() => { setAttachment(null); setAttachmentName(null); }}>Remove</Button>
                    </div>
                  </div>
                ) : (
                  <div className="cursor-pointer space-y-2" onClick={() => fileInputRef.current?.click()}>
                    <Plus className="h-6 w-6 text-muted-foreground mx-auto group-hover:text-primary transition-colors" />
                    <p className="text-xs font-bold text-foreground">Upload Challan PDF</p>
                    <p className="text-[10px] text-muted-foreground">PDF, JPG, PNG up to 10MB</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 4: DISPATCH ELEMENTS */}
        <div className="bg-card border border-border rounded-lg shadow-sm p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2.5">
              <span className="w-5 h-5 rounded bg-primary/10 text-primary flex items-center justify-center text-xs font-bold">04</span>
              Dispatch Elements
            </h3>

            {/* Toggle Sourcing Mode */}
            <div className="flex gap-1 p-1 bg-muted rounded-md text-xs font-medium">
              <button 
                type="button" 
                onClick={() => setSourcingMode("YARD")} 
                className={`px-3 py-1 rounded-sm transition-colors ${sourcingMode === "YARD" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
              >
                Yard Stock
              </button>
              <button 
                type="button" 
                onClick={() => setSourcingMode("MANUAL")} 
                className={`px-3 py-1 rounded-sm transition-colors ${sourcingMode === "MANUAL" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
              >
                Manual Entry
              </button>
            </div>
          </div>

          {/* Sourcing Views */}
          {sourcingMode === "YARD" ? (
            <div className="p-4 bg-muted/10 border border-dashed border-border rounded-lg text-center py-8">
              <Layers3 className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-30" />
              <h4 className="text-sm font-bold text-foreground mb-1">Select from Yard Stock</h4>
              <p className="text-xs text-muted-foreground max-w-md mx-auto mb-4">
                Pull precast elements directly from the live yard stock inventory. Sourced elements bring their own weights.
              </p>
              <Button onClick={() => setIsModalOpen(true)} className="h-9 px-4">
                <Search className="h-4 w-4 mr-2" /> Select from Yard Management
              </Button>
            </div>
          ) : (
            <div className="bg-muted/10 border border-dashed border-border rounded-lg p-5">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-1 h-3.5 bg-primary rounded-full" />
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Add Custom Element</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                <div className="space-y-1.5 md:col-span-3">
                  <label className="text-[11px] font-medium text-muted-foreground">Category</label>
                  <Select value={manualType} onValueChange={setManualType}>
                    <SelectTrigger className="h-9 bg-background"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Column">Column</SelectItem>
                      <SelectItem value="Beam">Beam</SelectItem>
                      <SelectItem value="Slab">Slab</SelectItem>
                      <SelectItem value="Wall Panel">Wall Panel</SelectItem>
                      <SelectItem value="Staircase">Staircase</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5 md:col-span-6">
                  <label className="text-[11px] font-medium text-muted-foreground">Mark / Identifier</label>
                  <Input className="h-9" placeholder="e.g. COL-A1" value={manualElement} onChange={e => setManualElement(e.target.value)} />
                </div>
                <div className="space-y-1.5 md:col-span-3">
                  <label className="text-[11px] font-medium text-muted-foreground">Quantity</label>
                  <div className="flex gap-2">
                    <Input type="number" min="1" className="h-9 flex-1" placeholder="Qty" value={manualQty} onChange={e => setManualQty(e.target.value === "" ? "" : Number(e.target.value))} />
                    <Button onClick={handleAddManualElement} className="h-9 px-4 shrink-0 font-medium">Add</Button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Grid table showing selected elements */}
          <div className="border border-border rounded-lg overflow-hidden shadow-sm">
            <table className="w-full text-sm text-left">
              <thead className="bg-muted/30 border-b border-border">
                <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold">
                  <th className="px-4 py-3 w-12 text-center">#</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Identifier / Mark</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3 text-right">Weight (MT)</th>
                  <th className="px-4 py-3 text-right">Quantity</th>
                  <th className="px-4 py-3 w-16 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {elements.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center">
                      <div className="flex flex-col items-center text-muted-foreground">
                        <Layers3 className="h-8 w-8 mb-2 opacity-35" />
                        <p className="text-xs font-semibold">No elements selected for this dispatch challan</p>
                        <p className="text-[11px] mt-0.5 text-muted-foreground/80">Use Yard Stock modal or Manual entry to list elements.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  elements.map((el, index) => (
                    <tr key={el.id} className="hover:bg-accent/5 transition-colors">
                      <td className="px-4 py-3 text-center text-xs text-muted-foreground font-medium">{index + 1}</td>
                      <td className="px-4 py-3 text-xs font-medium text-foreground">{el.type}</td>
                      <td className="px-4 py-3 text-xs mono text-primary font-semibold">{el.element}</td>
                      <td className="px-4 py-3 text-[11px]">
                        <span className={`px-1.5 py-0.5 rounded-sm font-bold uppercase tracking-wider text-[9px] border ${el.source === "YARD" ? "bg-cyan-500/10 text-cyan-600 border-cyan-500/20" : "bg-orange-500/10 text-orange-600 border-orange-500/20"}`}>
                          {el.source}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{el.location || "—"}</td>
                      <td className="px-4 py-3 text-xs text-right tabular mono">{el.weight > 0 ? el.weight.toFixed(2) + " T" : "—"}</td>
                      <td className="px-4 py-3 text-xs text-right tabular mono font-semibold">{el.qty} Nos</td>
                      <td className="px-4 py-3 text-center">
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          onClick={() => handleRemoveElement(el.id)} 
                          className="h-7 w-7 text-red-500 dark:text-red-400 hover:bg-red-50 dark:bg-red-950/30 hover:text-red-600 dark:text-red-400"
                        >
                          <Trash2 className="h-4 w-4 text-red-600 dark:text-red-400" />
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {elements.length > 0 && (
                <tfoot className="bg-muted/50 border-t border-border text-foreground font-bold">
                  <tr className="text-xs">
                    <td colSpan={5} className="px-4 py-3 text-left">TOTALS</td>
                    <td className="px-4 py-3 text-right tabular mono">{dispatchTotals.weight.toFixed(2)} MT</td>
                    <td className="px-4 py-3 text-right tabular mono">{dispatchTotals.qty} Nos</td>
                    <td className="px-4 py-3" />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

      </div>

      {/* YARD STOCK SELECTION DIALOG MODAL */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="p-5 border-b border-border">
            <DialogTitle className="text-base font-bold text-foreground">Select Elements from Yard Stock</DialogTitle>
          </DialogHeader>
          
          {/* Filters Grid */}
          <div className="p-4 border-b border-border bg-muted/10 grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
            <div className="relative">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input 
                className="pl-9 h-9 text-xs" 
                placeholder="Search mark or type..." 
                value={modalSearch} 
                onChange={e => setModalSearch(e.target.value)} 
              />
            </div>
            <div className="flex flex-col gap-1">
              <Select value={modalProject} onValueChange={setModalProject}>
                <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="All Projects" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Projects</SelectItem>
                  {dbProjects.map((p: any) => (
                    <SelectItem key={p.id} value={p.project_code}>{p.project_name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Select value={modalCategory} onValueChange={setModalCategory}>
                <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="All Categories" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Categories</SelectItem>
                  <SelectItem value="Column">Column</SelectItem>
                  <SelectItem value="Beam">Beam</SelectItem>
                  <SelectItem value="Slab">Slab</SelectItem>
                  <SelectItem value="Wall Panel">Wall Panel</SelectItem>
                  <SelectItem value="Staircase">Staircase</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Select value={modalStatus} onValueChange={setModalStatus}>
                <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="All Status" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="READY">READY (Ready to load)</SelectItem>
                  <SelectItem value="QC_HOLD">QC_HOLD (Inspections pending/failed)</SelectItem>
                  <SelectItem value="RESERVED">RESERVED (Reserved elements)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Dialog elements table */}
          <div className="flex-1 overflow-y-auto min-h-[300px]">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/30 border-b border-border sticky top-0 z-10">
                <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-bold">
                  <th className="px-4 py-3 w-12 text-center">Select</th>
                  <th className="px-4 py-3">Mark No.</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Project</th>
                  <th className="px-4 py-3">Bay Location</th>
                  <th className="px-4 py-3 text-right">Weight (MT)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {isLoadingElements ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center text-muted-foreground italic">
                      Loading yard elements inventory...
                    </td>
                  </tr>
                ) : filteredYardInventory.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center text-muted-foreground italic">
                      No yard elements found matching selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredYardInventory.map((item) => {
                    const isSelectable = true;
                    const isChecked = modalSelectedIds.includes(item.id);

                    return (
                      <tr 
                        key={item.id} 
                        className={`hover:bg-accent/5 transition-colors`}
                      >
                        <td className="px-4 py-3 text-center">
                          <Checkbox 
                            checked={isChecked}
                            onCheckedChange={() => handleToggleSelectId(item.id)}
                          />
                        </td>
                        <td className="px-4 py-3 font-mono text-primary font-bold">{item.mark}</td>
                        <td className="px-4 py-3 font-medium text-foreground">{item.type}</td>
                        <td className="px-4 py-3 text-muted-foreground">{item.projectCode}</td>
                        <td className="px-4 py-3 font-mono">{item.zone}</td>
                        <td className="px-4 py-3 text-right tabular mono">{item.unitWeight > 0 ? item.unitWeight.toFixed(2) + " T" : "—"}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="p-4 border-t border-border flex justify-between items-center bg-muted/20">
            <span className="text-xs text-muted-foreground">
              {modalSelectedIds.length} element(s) selected
            </span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => { setIsModalOpen(false); setModalSelectedIds([]); }}>
                Cancel
              </Button>
              <Button 
                onClick={handleAddSelectedYard} 
                disabled={modalSelectedIds.length === 0}
                size="sm"
              >
                Add Selected to Dispatch
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* FIXED ACTION FOOTER */}
      <div className="fixed bottom-0 right-0 left-64 bg-card/85 backdrop-blur-md border-t border-border p-4 flex items-center justify-between shadow-[0_-5px_20px_rgba(0,0,0,0.05)] z-20">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate({ to: "/dispatch" })}>Cancel</Button>
          <Button variant="outline" size="sm" onClick={() => window.location.reload()}>Reset Form</Button>
        </div>
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" className="text-primary hover:bg-primary/5" onClick={() => handleSave("Draft")}>
            <Save className="h-4 w-4 mr-1.5" /> Save as Draft
          </Button>
          <Button variant="outline" size="sm" onClick={() => toast.info("Generating DC Report PDF...")}>
            <Printer className="h-4 w-4 mr-1.5" /> Print DC
          </Button>
          <Button onClick={() => handleSave("Submitted")} size="sm" className="font-semibold">
            Submit Dispatch Challan
          </Button>
        </div>
      </div>

    </div>
  );
}
