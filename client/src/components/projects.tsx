import { useCallback, useEffect, useState } from "react";
import { FolderKanban, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { AuthPanel, useSession } from "@/components/cloud-configs";
import { cn } from "@/lib/utils";

export type Project = { id: string; name: string; client: string; job_no: string; site: string; status: string; start_date: string | null; end_date: string | null; created_at: string };
const STATUSES = ["Active", "On hold", "Closed"];
const blank = { name: "", client: "", job_no: "", site: "", status: "Active", start_date: "", end_date: "" };

/** Projects for the signed-in user. `missing` = migration 0002 not applied yet, so the app keeps working without projects. */
export function useProjects() {
  const { session } = useSession();
  const [projects, setProjects] = useState<Project[]>([]);
  const [missing, setMissing] = useState(false);
  const reload = useCallback(async () => {
    if (!session) { setProjects([]); return; }
    const { data, error } = await (supabase as any).from("projects").select("*").order("created_at", { ascending: false });
    setMissing(!!error && /projects|schema cache|does not exist/i.test(error.message));
    setProjects((data as Project[]) ?? []);
  }, [session]);
  useEffect(() => { reload(); }, [reload]);
  return { projects, reload, missing, signedIn: !!session };
}
export const projectLabel = (p: Project) => [p.job_no, p.name].filter(Boolean).join(" · ");

export function ProjectsView({ projects, reload, missing, activeId, onActivate }: { projects: Project[]; reload: () => Promise<void>; missing: boolean; activeId: string | null; onActivate: (id: string | null) => void }) {
  const { session, ready } = useSession();
  const [form, setForm] = useState<typeof blank & { id?: string }>(blank);
  const [editing, setEditing] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!session || missing) return;
    (supabase as any).from("configurations").select("project_id").then(({ data }: any) => {
      const countsMap: Record<string, number> = {};
      (data || []).forEach((r: any) => {
        const k = r.project_id || "";
        countsMap[k] = (countsMap[k] || 0) + 1;
      });
      setCounts(countsMap);
    });
  }, [session, missing, projects]);

  if (!ready) return <div className="p-8 text-sm text-muted-foreground">Loading…</div>;
  if (!session) return <div className="p-8"><AuthPanel title="Sign in to manage projects" /></div>;
  if (missing) return <div className="mx-auto max-w-xl p-8"><div className="rounded-md border border-warning/40 bg-warning/10 p-5 text-sm"><b>Projects need a database update.</b><p className="mt-1 text-xs text-muted-foreground">Run <code className="font-mono">drizzle/migrations/0002_projects.sql</code> in Lovable, then reload.</p></div></div>;

  const save = async () => {
    setBusy(true); setErr(null);
    const row = { name: form.name.trim(), client: form.client.trim(), job_no: form.job_no.trim(), site: form.site.trim(), status: form.status, start_date: form.start_date || null, end_date: form.end_date || null };
    const { data, error } = form.id ? await (supabase as any).from("projects").update(row).eq("id", form.id).select("id").single() : await (supabase as any).from("projects").insert(row).select("id").single();
    setBusy(false);
    if (error) { setErr(/projects_owner_job_no/.test(error.message) ? `Job no. “${row.job_no}” is already used by another project.` : error.message); return; }
    setEditing(false); setForm(blank); await reload(); if (!form.id && data) onActivate(data.id);
  };
  const remove = async (p: Project) => {
    if (!confirm(`Delete project “${p.name}”? Its ${counts[p.id] ?? 0} configuration(s) are kept and become unassigned.`)) return;
    const { error } = await (supabase as any).from("projects").delete().eq("id", p.id);
    if (error) setErr(error.message); else { if (activeId === p.id) onActivate(null); await reload(); }
  };
  const input = "h-9 w-full rounded border border-input bg-background px-3 text-xs";
  const field = (key: keyof typeof blank, label: string, type = "text") => <label className="block"><span className="mb-1 block text-[10px] uppercase text-muted-foreground">{label}</span>
    {key === "status" ? <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))} className={input}>{STATUSES.map(s => <option key={s}>{s}</option>)}</select>
      : <input type={type} value={form[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} className={input} required={key === "name"} />}</label>;

  return <div className="mx-auto max-w-6xl p-4 md:p-8">
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-border pb-6">
      <div><span className="font-mono text-xs font-semibold text-primary">PROJECTS</span><h2 className="mt-2 text-2xl font-semibold md:text-3xl">Projects</h2><p className="mt-2 text-sm text-muted-foreground">Group configurations by client and job. The active project filters Saved Configurations, fills the title block and receives new saves.</p></div>
      {!editing && <Button onClick={() => { setForm(blank); setEditing(true); }}><Plus /> New project</Button>}
    </div>
    {err && <p className="mb-3 text-xs text-danger">{err}</p>}
    {editing && <form onSubmit={e => { e.preventDefault(); save(); }} className="mb-6 grid gap-3 rounded-md border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
      {field("name", "Project name *")}{field("client", "Client")}{field("job_no", "Job no.")}{field("site", "Site / plant")}
      {field("status", "Status")}{field("start_date", "Start date", "date")}{field("end_date", "End date", "date")}
      <div className="flex items-end gap-2"><Button type="submit" disabled={busy || !form.name.trim()}>{busy && <Loader2 className="animate-spin" />}{form.id ? "Save changes" : "Create project"}</Button><Button type="button" variant="outline" onClick={() => { setEditing(false); setForm(blank); }}>Cancel</Button></div>
    </form>}
    {projects.length === 0 ? <div className="rounded-md border border-dashed border-border p-10 text-center text-sm text-muted-foreground"><FolderKanban className="mx-auto mb-2 size-8" />No projects yet. Create one to group configurations by client and job.</div> :
      <div className="overflow-x-auto rounded-md border border-border bg-card"><table className="w-full min-w-[720px] text-left text-xs">
        <thead className="bg-muted/40 font-mono text-[10px] text-muted-foreground"><tr>{["Job no.", "Project", "Client", "Site", "Status", "Dates", "Configs", ""].map(h => <th key={h} className="px-4 py-3">{h}</th>)}</tr></thead>
        <tbody>{projects.map(p => <tr key={p.id} className={cn("border-t border-border", activeId === p.id && "bg-primary/5")}>
          <td className="px-4 py-3 font-mono font-semibold">{p.job_no || "—"}</td><td className="px-4 font-semibold">{p.name}</td><td className="px-4">{p.client || "—"}</td><td className="px-4">{p.site || "—"}</td>
          <td className="px-4"><span className={cn("rounded border px-2 py-0.5 font-mono text-[10px]", p.status === "Active" ? "border-success/40 text-success" : "border-border text-muted-foreground")}>{p.status}</span></td>
          <td className="px-4 font-mono text-[10px] text-muted-foreground">{p.start_date ?? "—"} → {p.end_date ?? "—"}</td>
          <td className="px-4 font-mono">{counts[p.id] ?? 0}</td>
          <td className="px-4 text-right"><div className="flex justify-end gap-1">
            <Button size="sm" variant={activeId === p.id ? "secondary" : "ghost"} onClick={() => onActivate(activeId === p.id ? null : p.id)}>{activeId === p.id ? "Active" : "Set active"}</Button>
            <Button size="icon" variant="ghost" aria-label={`Edit ${p.name}`} onClick={() => { setForm({ id: p.id, name: p.name, client: p.client, job_no: p.job_no, site: p.site, status: p.status, start_date: p.start_date ?? "", end_date: p.end_date ?? "" }); setEditing(true); }}><Pencil /></Button>
            <Button size="icon" variant="ghost" aria-label={`Delete ${p.name}`} onClick={() => remove(p)}><Trash2 /></Button>
          </div></td>
        </tr>)}</tbody>
      </table></div>}
    {(counts[""] ?? 0) > 0 && <p className="mt-3 text-xs text-muted-foreground">{counts[""]} configuration(s) are not assigned to a project. Assign them from Saved Configurations → configuration → Project.</p>}
  </div>;
}
