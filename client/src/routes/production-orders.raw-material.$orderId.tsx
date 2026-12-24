import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/PageHeader";
import { useState, useMemo } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError } from "@/lib/db-errors";
import { sanitizeElementSteelMatValues, getSteelMatValueInMT } from "@/lib/inventory-service";
import { ArrowLeft } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { StatusBadge } from "@/components/StatusBadge";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { MOULD_MATERIAL_REQUIREMENTS, STEEL_MATERIAL_REQUIREMENTS } from "./element-drawings";
import { calculateElementActiveMargin } from "@/utils/marginSnapshot";
import { fetchDynamicRates } from "@/utils/costingCalculator";

export const Route = createFileRoute("/production-orders/raw-material/$orderId")({
  head: () => ({ meta: [{ title: "Raw Material Consumption · Precast ERP" }] }),
  component: () => {
    const { orderId } = Route.useParams();
    return <RawMaterialPage orderId={orderId} />;
  },
});

export function RawMaterialPage({ orderId }: { orderId: string }) {

  const [rmMaterial, setRmMaterial] = useState("");
  const [rmProject, setRmProject] = useState("");
  const [rmSubType, setRmSubType] = useState("");
  const [rmType, setRmType] = useState("");
  const [hasBuilt, setHasBuilt] = useState(false);
  const [actualValues, setActualValues] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const queryClient = useQueryClient();

  const { data: dbRates } = useQuery({
    queryKey: ["costing_rates_raw_material"],
    queryFn: fetchDynamicRates,
  });

  const { data: projectRateRevisionsList = [] } = useQuery({
    queryKey: ["project_rate_revisions_all_rm"],
    queryFn: async () => {
      const { data } = await supabase.from("project_rate_revisions" as any).select("*");
      return data || [];
    }
  });

  const { data: projectRateAnalysisList = [] } = useQuery({
    queryKey: ["project_rate_analysis_all_rm"],
    queryFn: async () => {
      const { data } = await supabase.from("project_rate_analysis" as any).select("*");
      return data || [];
    }
  });

  const { data: projectRawRatesList = [] } = useQuery({
    queryKey: ["project_raw_material_rates_all_rm"],
    queryFn: async () => {
      const { data } = await supabase.from("project_raw_material_rates" as any).select("*");
      return data || [];
    }
  });

  const { data: projectDesignMixList = [] } = useQuery({
    queryKey: ["project_design_mix_proportions_all_rm"],
    queryFn: async () => {
      const { data } = await supabase.from("project_design_mix_proportions" as any).select("*");
      return data || [];
    }
  });

  // Fetch all projects
  const { data: projects = [] } = useQuery({
    queryKey: ["project_master"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("project_master").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return (data as any[]) || [];
    }
  });

  // Fetch PO details
  const { data: order } = useQuery({
    queryKey: ["production_order", orderId],
    queryFn: async () => {
      const isUuid = (val?: string) => !!val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
      const isIdUuid = isUuid(orderId);
      let query = supabase
        .from("production_orders" as any)
        .select(`
          *,
          production_order_elements (
            id,
            element_id,
            production_order_id,
            project_elements (
              id,
              mark,
              name,
              type,
              sub_type,
              status,
              mould_data,
              steel_data,
              project_code,
              casted_date
            )
          )
        `);

      if (isIdUuid) {
        query = query.eq("id", orderId);
      } else {
        query = query.eq("po_no", orderId);
      }

      const { data, error } = await query.maybeSingle();
      if (error) reportLoadError("elements of this production order", error);
      if (!error && data) return data as any;

      let fb = supabase.from("production_orders" as any).select("*");
      if (isIdUuid) fb = fb.eq("id", orderId);
      else fb = fb.eq("po_no", orderId);
      const { data: fbData } = await fb.maybeSingle();
      return (fbData || null) as any;
    }
  });

  // Fetch approved DPRs to verify subcontractor activities
  const { data: dprs = [] } = useQuery({
    queryKey: ["daily_progress_reports_for_raw_material", orderId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("daily_progress_reports" as any)
        .select("*")
        .eq("status", "Approved");
      if (error) return [];
      return data || [];
    }
  });

  // Fetch elements based ONLY on this Production Order
  const { data: poElements = [] } = useQuery({
    queryKey: ["po_raw_material_elements", orderId, order?.id, order?.po_no, order?.project],
    enabled: !!order,
    queryFn: async () => {
      // 1. Direct from loaded order nested relation
      if (Array.isArray(order?.production_order_elements) && order.production_order_elements.length > 0) {
        const nestedElements = order.production_order_elements
          .map((pe: any) => pe.project_elements)
          .filter((el: any) => el && el.mark !== "__LAYOUT_3D__");

        if (nestedElements.length > 0) {
          const seen = new Set<string>();
          return nestedElements.filter((el: any) => {
            const key = el.id || `${el.project_code}_${el.mark}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });
        }
      }

      const isUuid = (val?: string) => !!val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
      const searchUuids = [order?.id, orderId].filter(id => isUuid(id)) as string[];
      let rawList: any[] = [];

      if (searchUuids.length > 0) {
        try {
          const { data, error } = await supabase
            .from("production_order_elements" as any)
            .select(`
              project_elements (
                id,
                mark,
                type,
                sub_type,
                project_code,
                status,
                mould_data,
                steel_data
              )
            `)
            .in("production_order_id", searchUuids);

          if (!error && data && data.length > 0) {
            rawList = data.map((d: any) => d.project_elements).filter(Boolean);
          }
        } catch (e) {
          console.warn("Raw material PO elements query notice:", e);
        }
      }

      // Fallback: If no junction rows found, load from project_elements by project code
      if (rawList.length === 0 && order) {
        try {
          const projectCodes = order.project
            ? String(order.project).split(",").map((s: string) => s.trim()).filter(Boolean)
            : (order.project_code ? [order.project_code] : []);

          if (projectCodes.length > 0) {
            const { data: projEls, error: pErr } = await supabase
              .from("project_elements" as any)
              .select("*")
              .in("project_code", projectCodes);

            if (!pErr && projEls && projEls.length > 0) {
              const matched = projEls.filter((el: any) => {
                if (el.mark === "__LAYOUT_3D__") return false;
                const mData = typeof el.mould_data === "string" ? JSON.parse(el.mould_data || "{}") : (el.mould_data || {});
                const cr = mData.costing_rates;
                return cr && (cr.po_id === orderId || (order.po_no && cr.po_no === order.po_no));
              });

              if (matched.length > 0) {
                rawList = matched;
              } else if (Number(order.elements) > 0) {
                const inProd = projEls.filter((el: any) => el.mark !== "__LAYOUT_3D__" && (el.status === "In Production" || el.status === "Casted"));
                if (inProd.length > 0) {
                  rawList = inProd.slice(0, Number(order.elements));
                }
              }
            }
          }
        } catch (healErr) {
          console.warn("Raw material elements fallback notice:", healErr);
        }
      }

      const seen = new Set<string>();
      return rawList.filter((el: any) => {
        const key = el.id || `${el.project_code}_${el.mark}`;
        if (seen.has(key) || el.mark === "__LAYOUT_3D__") return false;
        seen.add(key);
        return true;
      });
    }
  });

  // Extract unique projects from PO elements
  const poProjectCodes = useMemo(() => {
    const projs = new Set<string>();
    poElements.forEach((el: any) => {
      if (el.project_code) projs.add(el.project_code);
    });
    return Array.from(projs).sort();
  }, [poElements]);

  const filteredProjects = useMemo(() => {
    return projects.filter((p: any) => poProjectCodes.includes(p.project_code));
  }, [projects, poProjectCodes]);

  // Extract unique element sub types and types for the selected project WITHIN this PO
  const uniqueSubTypes = useMemo(() => {
    const types = new Set<string>();
    const elementsToConsider = rmProject ? poElements.filter((el: any) => el.project_code === rmProject) : poElements;
    elementsToConsider.forEach((el: any) => {
      if (el.sub_type) types.add(el.sub_type);
    });
    return Array.from(types).sort();
  }, [poElements, rmProject]);

  const uniqueTypes = useMemo(() => {
    const types = new Set<string>();
    let elementsToConsider = rmProject ? poElements.filter((el: any) => el.project_code === rmProject) : poElements;
    if (rmSubType) {
      elementsToConsider = elementsToConsider.filter((el: any) => el.sub_type === rmSubType);
    }
    elementsToConsider.forEach((el: any) => {
      if (el.type) types.add(el.type);
    });
    return Array.from(types).sort();
  }, [poElements, rmProject, rmSubType]);

  const dynamicColumns = useMemo(() => {
    if (!rmMaterial) return [];
    const mouldCols = MOULD_MATERIAL_REQUIREMENTS.filter(r => r.type === rmMaterial);
    const steelCols = STEEL_MATERIAL_REQUIREMENTS.filter(r => r.type === rmMaterial);
    return [...mouldCols, ...steelCols];
  }, [rmMaterial]);

  const handleBuild = () => {
    if (!rmProject) {
      toast.error("Please select a project first");
      return;
    }
    setHasBuilt(true);
    setActualValues({});
  };

  const handleSave = async () => {
    if (!rmMaterial || displayedElements.length === 0) return;

    setIsSaving(true);
    let errorCount = 0;

    for (const el of displayedElements) {
      try {
        const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data) : (el.mould_data || {});
        const steelData = typeof el.steel_data === 'string' ? JSON.parse(el.steel_data) : (el.steel_data || {});
        const matValues = { ...(mouldData?.matValues || {}), ...(steelData?.matValues || {}) };

        let theoSum = 0;
        if (rmMaterial === "Concrete") {
          theoSum = el.volume !== undefined && el.volume !== null ? Number(el.volume) : Number(mouldData?.paramValues?.volume || 0);
        } else {
          const cleanMv = sanitizeElementSteelMatValues(matValues, steelData, el);
          dynamicColumns.forEach(col => {
            theoSum += getSteelMatValueInMT(col.id, cleanMv[col.id]);
          });
        }

        const rawVal = actualValues[el.id] !== undefined 
          ? Number(actualValues[el.id]) 
          : (theoSum > 0 ? theoSum : 0);

        // Round saved values: Concrete to 3 decimals, MT values to 4 decimals
        const actualValToSave = rmMaterial === "Concrete"
          ? Number(rawVal.toFixed(3))
          : Number(rawVal.toFixed(4));

        // Initialise before assigning
        mouldData.actuals = mouldData.actuals || {};
        mouldData.actuals[rmMaterial] = actualValToSave;

        // Stamp active PO rates and margin snapshot based on actual entered consumption
        const updatedMouldData = calculateElementActiveMargin(
          el,
          projectRateRevisionsList,
          projectRateAnalysisList,
          projectRawRatesList,
          projectDesignMixList,
          projects,
          dbRates,
          mouldData
        );

        // Pass object directly (no JSON.stringify) and chain .select("id") to verify row update
        const updatePayload: any = { mould_data: updatedMouldData };

        // Check if subcontractors who did mould, steel, and concrete are present
        const hasMouldSub = dprs.some((d: any) => (d.element_id === el.mark || d.element_id === el.id) && d.activity_type === "Mould_Prep" && d.subcontractor_id);
        const hasSteelSub = dprs.some((d: any) => (d.element_id === el.mark || d.element_id === el.id) && d.activity_type === "Steel_Tied" && d.subcontractor_id);
        const hasConcSub = dprs.some((d: any) => (d.element_id === el.mark || d.element_id === el.id) && d.activity_type === "Casted" && d.subcontractor_id);
        const hasConcreteConsumption = Number(mouldData.actuals?.Concrete || (rmMaterial === "Concrete" ? actualValToSave : 0)) > 0;

        if ((hasMouldSub && hasSteelSub && hasConcSub && hasConcreteConsumption) || (rmMaterial === "Concrete" && actualValToSave > 0 && hasConcSub)) {
          updatePayload.status = "Casted";
          updatePayload.casted_date = el.casted_date || new Date().toISOString().split('T')[0];
        }

        const { data, error } = await supabase
          .from("project_elements" as any)
          .update(updatePayload)
          .eq("id", el.id)
          .select("id");

        if (error || !data || data.length === 0) {
          console.error("Save consumption error:", error || "Zero rows updated");
          errorCount++;
        }
      } catch (e) {
        console.error(e);
        errorCount++;
      }
    }

    // Auto-update Production Order status to Casted if all elements are Casted
    try {
      const { data: poElementRows } = await supabase
        .from("production_order_elements" as any)
        .select("project_elements ( id, status )")
        .eq("production_order_id", orderId);

      const allEls = (poElementRows || []).map((r: any) => r.project_elements).filter(Boolean);
      if (allEls.length > 0 && allEls.every((e: any) => e.status === "Casted")) {
        await supabase
          .from("production_orders" as any)
          .update({ status: "Casted" })
          .eq("id", orderId);
        toast.success("All elements Casted! Production Order status updated to Casted.");
      }
    } catch (poErr) {
      console.warn("PO status check error:", poErr);
    }

    setIsSaving(false);
    if (errorCount > 0) {
      toast.error(`Failed to save: ${errorCount} of ${displayedElements.length} elements could not be updated.`);
    } else {
      toast.success(`${rmMaterial} consumption saved successfully for all ${displayedElements.length} elements!`);
      queryClient.invalidateQueries({ queryKey: ["po_raw_material_elements"] });
      queryClient.invalidateQueries({ queryKey: ["po_elements"] });
      queryClient.invalidateQueries({ queryKey: ["production_order", orderId] });
      queryClient.invalidateQueries({ queryKey: ["production_orders"] });
    }
  };

  const displayedElements = useMemo(() => {
    if (!hasBuilt) return [];
    let els = poElements;
    if (rmProject) els = els.filter((el: any) => el.project_code === rmProject);
    if (rmSubType) els = els.filter((el: any) => el.sub_type === rmSubType);
    if (rmType) els = els.filter((el: any) => el.type === rmType);
    return els;
  }, [hasBuilt, poElements, rmProject, rmSubType, rmType]);

  return (
    <div>
      <div className="pt-2">
        <div className="bg-card border border-border p-6 rounded-sm shadow-sm w-full">
          <div className="flex flex-wrap items-end gap-4">
            <div className="flex-1 min-w-[200px]">
              <label className="text-xs text-muted-foreground mb-2 block">Select the raw material</label>
              <Select value={rmMaterial} onValueChange={setRmMaterial}>
                <SelectTrigger className="w-full bg-background"><SelectValue placeholder="Select raw material" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Concrete">Concrete</SelectItem>
                  <SelectItem value="Reinforcement">Reinforcement</SelectItem>
                  <SelectItem value="Strands">Strands</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex-1 min-w-[200px]">
              <label className="text-xs text-muted-foreground mb-2 block">Select the project</label>
              <Select value={rmProject} onValueChange={(val) => {
                setRmProject(val);
                setRmSubType("");
                setRmType("");
                setHasBuilt(false);
              }}>
                <SelectTrigger className="w-full bg-background"><SelectValue placeholder="Select project" /></SelectTrigger>
                <SelectContent>
                  {filteredProjects.map((p: any) => (
                    <SelectItem key={p.id} value={p.project_code}>{p.project_name} ({p.project_code})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex-1 min-w-[200px]">
              <label className="text-xs text-muted-foreground mb-2 block">Select the element sub type</label>
              <Select value={rmSubType} onValueChange={(val) => {
                setRmSubType(val);
                setRmType("");
                setHasBuilt(false);
              }} disabled={!rmProject || uniqueSubTypes.length === 0}>
                <SelectTrigger className="w-full bg-background"><SelectValue placeholder={uniqueSubTypes.length === 0 && rmProject ? "No sub types" : "Select sub type"} /></SelectTrigger>
                <SelectContent>
                  {uniqueSubTypes.map(st => (
                    <SelectItem key={st} value={st}>{st}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex-1 min-w-[200px]">
              <label className="text-xs text-muted-foreground mb-2 block">Select the element type</label>
              <Select value={rmType} onValueChange={(v) => { setRmType(v); setHasBuilt(false); }} disabled={!rmProject || uniqueTypes.length === 0}>
                <SelectTrigger className="w-full bg-background"><SelectValue placeholder={uniqueTypes.length === 0 && rmProject ? "No types" : "Select element type"} /></SelectTrigger>
                <SelectContent>
                  {uniqueTypes.map(t => (
                    <SelectItem key={t} value={t}>{t}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex-none">
              <Button onClick={handleBuild} className="min-w-[80px]">Build</Button>
            </div>
          </div>

          {hasBuilt && (
            <div className="mt-8 border border-border rounded-sm overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-muted/30 border-b border-border">
                  <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                    <th className="px-4 py-2.5">ID</th>
                    {rmMaterial === "Concrete" ? (
                      <>
                        <th className="px-4 py-2.5 text-center font-bold text-muted-foreground">Volume (m³)</th>
                        <th className="px-4 py-2.5 text-center font-bold text-primary">Actual (m³)</th>
                      </>
                    ) : (
                      <>
                        {dynamicColumns.map(col => (
                          <th key={col.id} className="px-4 py-2.5 text-center">{col.name.split(' (')[0]}</th>
                        ))}
                        {dynamicColumns.length > 0 && <th className="px-4 py-2.5 text-center font-bold text-muted-foreground">Theo</th>}
                        {dynamicColumns.length > 0 && <th className="px-4 py-2.5 text-center font-bold text-primary">Actual</th>}
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {displayedElements.map((el: any) => {
                    const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data) : (el.mould_data || {});
                    const steelData = typeof el.steel_data === 'string' ? JSON.parse(el.steel_data) : (el.steel_data || {});
                    const matValues = { ...(mouldData?.matValues || {}), ...(steelData?.matValues || {}) };

                    const cleanMv = sanitizeElementSteelMatValues(matValues, steelData, el);
                    let theoSum = 0;
                    if (rmMaterial === "Concrete") {
                      theoSum = el.volume !== undefined && el.volume !== null ? Number(el.volume) : Number(mouldData?.paramValues?.volume || 0);
                    } else {
                      dynamicColumns.forEach(col => {
                        theoSum += getSteelMatValueInMT(col.id, cleanMv[col.id]);
                      });
                    }

                    const colValues = rmMaterial === "Concrete" ? [] : dynamicColumns.map(col => {
                      const val = cleanMv[col.id];
                      const num = Number(val);
                      if (!isNaN(num) && num > 0) {
                        return num.toString();
                      }
                      return "0";
                    });

                    return (
                      <tr key={el.id} className="border-b border-border/60 hover:bg-accent/5">
                        <td className="px-4 py-3 mono font-medium">{el.mark}</td>
                        {rmMaterial === "Concrete" ? (
                          <>
                            <td className="px-2 py-3">
                              <Input readOnly value={theoSum > 0 ? theoSum.toFixed(4) : "0"} className="h-8 w-24 text-xs text-center mx-auto bg-muted/50 font-medium text-foreground" />
                            </td>
                            <td className="px-2 py-3">
                              <Input
                                value={actualValues[el.id] !== undefined ? actualValues[el.id] : (theoSum > 0 ? theoSum.toFixed(4) : "0")}
                                onChange={(e) => setActualValues(prev => ({ ...prev, [el.id]: e.target.value }))}
                                className="h-8 w-24 text-xs text-center mx-auto bg-primary/10 font-medium text-primary border-primary/20 transition-colors focus:bg-background focus:border-primary"
                              />
                            </td>
                          </>
                        ) : (
                          <>
                            {colValues.map((val, idx) => (
                              <td key={idx} className="px-2 py-3">
                                <Input readOnly value={val} className="h-8 w-24 text-xs text-center mx-auto bg-transparent border-border" />
                              </td>
                            ))}
                            {dynamicColumns.length > 0 && (
                              <td className="px-2 py-3">
                                <Input readOnly value={theoSum > 0 ? theoSum.toFixed(4) : "0"} className="h-8 w-24 text-xs text-center mx-auto bg-muted/50 font-medium text-foreground" />
                              </td>
                            )}
                            {dynamicColumns.length > 0 && (
                              <td className="px-2 py-3">
                                <Input
                                  value={actualValues[el.id] !== undefined ? actualValues[el.id] : (theoSum > 0 ? theoSum.toFixed(4) : "0")}
                                  onChange={(e) => setActualValues(prev => ({ ...prev, [el.id]: e.target.value }))}
                                  className="h-8 w-24 text-xs text-center mx-auto bg-primary/10 font-medium text-primary border-primary/20 transition-colors focus:bg-background focus:border-primary"
                                />
                              </td>
                            )}
                          </>
                        )}
                      </tr>
                    );
                  })}
                  {displayedElements.length === 0 && (
                    <tr>
                      <td colSpan={rmMaterial === "Concrete" ? 3 : dynamicColumns.length + 3} className="px-4 py-6 text-center text-muted-foreground">No elements found matching criteria.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex justify-center gap-3 pt-8">
            <Button onClick={handleSave} disabled={isSaving} className="min-w-[100px]">
              {isSaving ? "Saving..." : "Save"}
            </Button>
            <Link to="/production-orders">
              <Button variant="outline" className="min-w-[100px]">Close</Button>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
