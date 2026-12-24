import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useState, useMemo, useEffect } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Save, Trash2, Plus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/erection-data")({
  head: () => ({ meta: [{ title: "Erection Data - Precast ERP" }] }),
  component: Page,
});

const ELEMENT_TYPES = [
  "Column", "Beam", "Slab", "Wall Panel", "Truss", "Bracing", "Staircase", "Other"
];

function Page() {
  const qc = useQueryClient();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedProject, setSelectedProject] = useState<string>("");
  
  // Form State
  const [formData, setFormData] = useState({
    date: format(new Date(), "yyyy-MM-dd"),
    floor: "",
    element_type: "Column",
    elements_erected: 0,
  });

  const { data: elements = [] } = useQuery({
    queryKey: ["project_elements_all"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("project_elements")
        .select("id, project_code, floor, element_group, type_val, type");
      if (error) throw error;
      return data || [];
    },
  });

  const { data: projectMasters = [] } = useQuery({
    queryKey: ["project_master_all"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("project_master")
        .select("id, project_code, project_name");
      if (error && error.code !== '42P01') {
        throw error;
      }
      return data || [];
    },
  });

  // Extract unique projects
  const uniqueProjects = useMemo(() => {
    const projs = new Set<string>();
    elements.forEach((el: any) => {
      if (el.project_code) projs.add(el.project_code);
    });
    return Array.from(projs).sort();
  }, [elements]);

  // Set default project on load
  useEffect(() => {
    if (!selectedProject && uniqueProjects.length > 0) {
      setSelectedProject(uniqueProjects[0]);
    }
  }, [uniqueProjects, selectedProject]);

  const { data: entries = [], isLoading: isLoadingEntries } = useQuery({
    queryKey: ["erection_entries", selectedProject],
    queryFn: async () => {
      if (!selectedProject) return [];
      const { data, error } = await (supabase as any)
        .from("erection_entries")
        .select("*")
        .eq("project_code", selectedProject)
        .order("date", { ascending: false });
      if (error && error.code !== '42P01') {
        throw error;
      }
      return data || [];
    },
    enabled: !!selectedProject
  });

  const addEntry = useMutation({
    mutationFn: async (entry: any) => {
      const { error } = await (supabase as any).from("erection_entries").insert({
        ...entry,
        project_code: selectedProject
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Entry saved successfully!");
      qc.invalidateQueries({ queryKey: ["erection_entries"] });
      setFormData(prev => ({ ...prev, elements_erected: 0 }));
      setIsDialogOpen(false);
    },
    onError: (err: any) => toast.error(err.message)
  });

  const deleteEntry = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from("erection_entries").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Entry deleted");
      qc.invalidateQueries({ queryKey: ["erection_entries"] });
    }
  });

  const handleSave = () => {
    if (!formData.date || !formData.floor || !formData.element_type || formData.elements_erected <= 0) {
      toast.error("Please fill all required fields correctly.");
      return;
    }
    addEntry.mutate(formData);
  };

  // Derive unique floors for the selected project
  const projectElements = useMemo(() => {
    return elements.filter((el: any) => el.project_code === selectedProject);
  }, [elements, selectedProject]);

  const uniqueFloors = useMemo(() => {
    const floors = new Set<string>();
    projectElements.forEach((el: any) => {
      if (el.floor) floors.add(el.floor);
    });
    return Array.from(floors).sort();
  }, [projectElements]);

  // Set default floor if empty and uniqueFloors is populated
  useEffect(() => {
    if ((!formData.floor || !uniqueFloors.includes(formData.floor)) && uniqueFloors.length > 0) {
      setFormData(prev => ({ ...prev, floor: uniqueFloors[0] }));
    }
  }, [uniqueFloors, formData.floor]);

  const floorStats = useMemo(() => {
    const stats: Record<string, { floor: string, erected: number, planned: number, remaining: number }> = {};
    
    // Initialize from project_elements
    projectElements.forEach((el: any) => {
      const f = el.floor || "Unassigned";
      if (!stats[f]) stats[f] = { floor: f, erected: 0, planned: 0, remaining: 0 };
      stats[f].planned += 1;
    });

    // Add actuals
    entries.forEach((e: any) => {
      const f = e.floor || "Unassigned";
      if (!stats[f]) stats[f] = { floor: f, erected: 0, planned: 0, remaining: 0 };
      stats[f].erected += Number(e.elements_erected);
    });

    // Calculate final metrics
    let totalPlanned = 0;
    let totalErected = 0;
    
    const rows = Object.values(stats).map(s => {
      s.remaining = Math.max(0, s.planned - s.erected);
      totalPlanned += s.planned;
      totalErected += s.erected;
      return s;
    }).sort((a, b) => a.floor.localeCompare(b.floor));

    return {
      rows,
      totalPlanned,
      totalErected,
      totalRemaining: Math.max(0, totalPlanned - totalErected)
    };
  }, [entries, projectElements]);

  return (
    <div className="flex flex-col h-full bg-slate-50 dark:bg-slate-900/50 p-6 space-y-6 overflow-y-auto">
      <PageHeader 
        title="Erection Data" 
        subtitle="Log element erection and track pending quantities" 
        actions={
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 bg-white dark:bg-slate-950 px-3 py-1.5 rounded-md border shadow-sm">
              <span className="text-sm font-medium text-slate-500 dark:text-slate-400">Project:</span>
              <select 
                className="text-sm font-bold bg-transparent border-none outline-none focus:ring-0 min-w-[120px] cursor-pointer"
                value={selectedProject}
                onChange={(e) => setSelectedProject(e.target.value)}
              >
                {uniqueProjects.length === 0 && <option value="">No projects</option>}
                {uniqueProjects.map(p => {
                  const master = projectMasters.find((pm: any) => pm.project_code === p || pm.id === p);
                  const label = master && master.project_name ? `${master.project_name} (${p})` : p;
                  return <option key={p} value={p}>{label}</option>;
                })}
              </select>
            </div>
            <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
              <DialogTrigger asChild>
                <Button className="gap-2">
                  <Plus className="h-4 w-4" /> Add Entry
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[425px]">
                <DialogHeader>
                  <DialogTitle>Log Daily Erection</DialogTitle>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Date *</label>
                    <input type="date" className="w-full border rounded p-2 text-sm" value={formData.date} onChange={e => setFormData(p => ({ ...p, date: e.target.value }))} />
                  </div>
                  
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Floor/Level *</label>
                    <select className="w-full border rounded p-2 text-sm" value={formData.floor} onChange={e => setFormData(p => ({ ...p, floor: e.target.value }))}>
                      {uniqueFloors.length === 0 && <option value="">No floors found in project</option>}
                      {uniqueFloors.map(f => (
                        <option key={f} value={f}>{f}</option>
                      ))}
                      <option value="Unassigned">Unassigned</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Element Type *</label>
                    <select className="w-full border rounded p-2 text-sm" value={formData.element_type} onChange={e => setFormData(p => ({ ...p, element_type: e.target.value }))}>
                      {ELEMENT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                  
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Count Erected *</label>
                    <input type="number" min="1" className="w-full border rounded p-2 text-sm" value={formData.elements_erected || ''} onChange={e => setFormData(p => ({ ...p, elements_erected: Number(e.target.value) }))} />
                  </div>

                  <div className="mt-4 flex justify-end">
                    <Button onClick={handleSave} disabled={addEntry.isPending || !selectedProject} className="gap-2 w-full">
                      <Save className="h-4 w-4" /> Save Entry
                    </Button>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatCard label="Total Project Elements" value={floorStats.totalPlanned} accent="primary" />
        <StatCard label="Total Erected" value={floorStats.totalErected} accent="green" />
        <StatCard label="Total Pending" value={floorStats.totalRemaining} accent="accent" />
      </div>

      <div className="grid grid-cols-1 gap-6">
        <div className="bg-white dark:bg-slate-950 border rounded-lg shadow-sm p-5">
          <h3 className="text-sm font-semibold mb-4 border-b pb-2">Floor-wise Status ({selectedProject || 'Select a project'})</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-muted/50 border-b">
                <tr>
                  <th className="p-2">Floor</th>
                  <th className="p-2 text-right">Planned Elements</th>
                  <th className="p-2 text-right">Erected</th>
                  <th className="p-2 text-right">Pending</th>
                </tr>
              </thead>
              <tbody>
                {floorStats.rows.map(stat => (
                  <tr key={stat.floor} className="border-b">
                    <td className="p-2 font-medium">{stat.floor}</td>
                    <td className="p-2 text-right">{stat.planned || '-'}</td>
                    <td className="p-2 text-right text-green-600 dark:text-green-400 font-semibold">{stat.erected > 0 ? stat.erected : '-'}</td>
                    <td className="p-2 text-right text-orange-600 font-semibold">{stat.planned > 0 ? stat.remaining : '-'}</td>
                  </tr>
                ))}
                {floorStats.rows.length === 0 && (
                  <tr><td colSpan={4} className="p-4 text-center text-muted-foreground">No data available for this project</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-950 border rounded-lg shadow-sm p-5">
          <h3 className="text-sm font-semibold mb-4 border-b pb-2">Recent Logs ({selectedProject || 'Select a project'})</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-muted/50 border-b">
                <tr>
                  <th className="p-2">Date</th>
                  <th className="p-2">Floor</th>
                  <th className="p-2">Type</th>
                  <th className="p-2 text-center">Count</th>
                  <th className="p-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {entries.slice(0, 15).map((entry: any) => (
                  <tr key={entry.id} className="border-b hover:bg-muted/30">
                    <td className="p-2">{format(new Date(entry.date), "dd MMM yy")}</td>
                    <td className="p-2 font-medium">{entry.floor}</td>
                    <td className="p-2">{entry.element_type}</td>
                    <td className="p-2 font-bold text-slate-800 dark:text-slate-200 text-center">{entry.elements_erected}</td>
                    <td className="p-2 text-right">
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => { if(confirm("Delete this entry?")) deleteEntry.mutate(entry.id); }}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
                {entries.length === 0 && <tr><td colSpan={5} className="p-4 text-center text-muted-foreground">No entries logged yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

      </div>
    </div>
  );
}
