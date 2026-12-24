import { useCallback, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { ArrowLeft, GitCompare, History, LogOut, RotateCcw, Save, FolderOpen, Loader2, Trash2, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getModule, modules } from "@/lib/products";
import type { Inputs } from "@/lib/engine";

export type Config = { id: string; name: string; product: string; status: string; current_version: number; inputs: any; updated_at: string; project_id?: string | null };
type ProjectRef = { id: string; name: string; job_no: string };
const projectName = (p?: ProjectRef) => (p ? [p.job_no, p.name].filter(Boolean).join(" · ") : "Unassigned");
type Version = { id: string; version_no: number; inputs: any; metrics: any; note: string | null; created_at: string };
type Event = { id: string; action: string; detail: string | null; created_at: string };
export type Draft = { product: string; name: string; inputs: Inputs; titleBlock?: Record<string, string> };

const when = (d: string) => new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
const ver = (n: number) => `V${String(n).padStart(2, "0")}`;
const CONFIG_COLS = "*"; // includes project_id once migration 0002 is applied

// Roles and status flow (scope §3, §5.3). ponytail: role comes from the header switcher, not the backend — add a roles table + RLS when real accounts need it.
export const ROLES = ["Admin", "Design Engineer / Consultant", "Detailer", "Estimator", "Sales", "Viewer"] as const;
export type Role = (typeof ROLES)[number];
const DETAILER_UP: Role[] = ["Admin", "Design Engineer / Consultant", "Detailer"];
const REVIEWERS: Role[] = ["Admin", "Design Engineer / Consultant"];
export const can = {
  configure: (r: Role) => r !== "Sales" && r !== "Viewer", // Sales picks presets only
  save: (r: Role) => r !== "Viewer",
  quote: (r: Role) => r === "Admin" || r === "Estimator",
};
export const STATUSES = ["Draft", "In review", "Approved", "Rejected", "Issued", "Superseded"];
export const normStatus = (s: string) => (s === "For review" ? "In review" : s);
const FLOW: Record<string, [to: string, label: string, who: Role[]][]> = {
  Draft: [["In review", "Submit for review", [...DETAILER_UP, "Estimator", "Sales"]]],
  "In review": [["Approved", "Approve", REVIEWERS], ["Rejected", "Reject", REVIEWERS]],
  Rejected: [["Draft", "Back to draft", DETAILER_UP]],
  Approved: [["Issued", "Issue (locks)", DETAILER_UP], ["Superseded", "Supersede", DETAILER_UP]],
  Issued: [["Draft", "New revision", DETAILER_UP], ["Superseded", "Supersede", DETAILER_UP]],
};
export const transitions = (status: string, role: Role) => (FLOW[normStatus(status)] ?? []).filter(([, , who]) => who.includes(role));

export async function setConfigStatus(id: string, status: string) {
  const { error } = await (supabase as any).from("configurations").update({ status }).eq("id", id);
  if (error) throw error;
}

export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    return () => data.subscription.unsubscribe();
  }, []);
  return { session, ready };
}

/** Each save is a new immutable version (C1). Saving over a reviewed / approved config sends it back to Draft. */
export async function saveVersion(opts: { configId?: string | undefined; status?: string; name: string; product: string; inputs: any; metrics: any; note: string; projectId?: string | null }) {
  let id = opts.configId;
  if (!id) {
    const { count } = await (supabase as any).from("configurations").select("id", { count: "exact", head: true }).eq("name", opts.name);
    if (count) throw new Error(`“${opts.name}” already exists — pick another name.`);
    const { data, error } = await (supabase as any).from("configurations").insert({ name: opts.name, product: opts.product, inputs: opts.inputs, ...(opts.projectId ? { project_id: opts.projectId } : {}) }).select("id").single();
    if (error) throw error;
    id = data.id;
  }
  const configId = id!;
  const { data: v, error } = await (supabase as any).from("configuration_versions").insert({ configuration_id: configId, inputs: opts.inputs, metrics: opts.metrics, note: opts.note || null }).select("version_no").single();
  if (error) throw error;
  if (opts.status && ["In review", "Approved", "Rejected", "For review"].includes(opts.status)) await setConfigStatus(configId, "Draft");
  return { id: configId, version: v.version_no, status: opts.status && opts.status !== "Issued" && opts.status !== "Superseded" ? "Draft" : (opts.status ?? "Draft") };
}

export async function latestVersion(id: string) {
  const { data } = await (supabase as any).from("configuration_versions").select("metrics").eq("configuration_id", id).order("version_no", { ascending: false }).limit(1).maybeSingle();
  return data?.metrics as any;
}

/** Revision schedule for the title block (C9), filled from issue history. */
export function useIssueHistory(id?: string) {
  const [rows, setRows] = useState<{ rev: string; date: string; description: string }[]>([]);
  useEffect(() => {
    if (!id) { setRows([]); return; }
    (supabase as any).from("configuration_events").select("detail,created_at").eq("configuration_id", id).eq("action", "Status changed").like("detail", "%→ Issued").order("created_at")
      .then(({ data }: any) => setRows((data ?? []).map((e: any, k: number) => ({ rev: `C${String(k + 1).padStart(2, "0")}`, date: new Date(e.created_at).toLocaleDateString("en-IN"), description: k ? "Revised and re-issued" : "Issued for construction" }))));
  }, [id]);
  return rows;
}

/** Dashboard counts (scope §6.7). */
export function useDashboard(projectId: string | null = null) {
  const { session } = useSession();
  const [stats, setStats] = useState<{ total: number; review: number; issued: number } | null>(null);
  useEffect(() => {
    if (!session) { setStats(null); return; }
    (supabase as any).from("configurations").select("*").then(({ data }: any) => {
      const rows = (data ?? []).filter((r: any) => !projectId || (r as Config).project_id === projectId), month = new Date().toISOString().slice(0, 7);
      setStats({ total: rows.length, review: rows.filter((r: any) => normStatus(r.status) === "In review").length, issued: rows.filter((r: any) => r.status === "Issued" && r.updated_at?.startsWith(month)).length });
    });
  }, [session, projectId]);
  return stats;
}

export function AuthPanel({ title = "Sign in to save configurations" }: { title?: string }) {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [msg, setMsg] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    const res = mode === "in"
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } });
    setBusy(false);
    if (res.error) setMsg(res.error.message);
    else if (mode === "up" && !res.data.session) setMsg("Check your email to confirm your account.");
  };
  return <div className="mx-auto max-w-sm rounded-md border border-border bg-card p-5">
    <h3 className="text-sm font-semibold">{title}</h3>
    <p className="mt-1 text-xs text-muted-foreground">Configurations and their version history are stored in your account.</p>
    <Button variant="outline" className="mt-4 w-full" onClick={() => lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin })}>Continue with Google</Button>
    <form onSubmit={submit} className="mt-3 space-y-2">
      <input type="email" required placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} className="h-9 w-full rounded border border-input bg-background px-3 text-xs" />
      <input type="password" required minLength={6} placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} className="h-9 w-full rounded border border-input bg-background px-3 text-xs" />
      <Button type="submit" className="w-full" disabled={busy}>{busy && <Loader2 className="animate-spin" />}{mode === "in" ? "Sign in" : "Create account"}</Button>
    </form>
    {msg && <p className="mt-2 text-xs text-warning">{msg}</p>}
    <button className="mt-3 text-xs text-primary underline" onClick={() => setMode(m => m === "in" ? "up" : "in")}>{mode === "in" ? "Need an account? Sign up" : "Have an account? Sign in"}</button>
  </div>;
}

export type Saved = { id?: string; name: string; version: number; status: string };
export function SaveVersionBar({ config, product, projectId, inputs, metrics, onSaved }: { config: Saved; product: string; projectId: string | null; inputs: any; metrics: any; onSaved: (c: Saved & { id: string }) => void }) {
  const { session } = useSession();
  const [open, setOpen] = useState(false), [asNew, setAsNew] = useState(!config.id);
  const [name, setName] = useState(config.name); const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setName(config.id ? `${config.name} (copy)` : config.name); setAsNew(!config.id); }, [config.id, config.name]);
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const target = asNew ? undefined : config.id;
      const r = await saveVersion({ configId: target, status: target ? config.status : "Draft", name: asNew ? name.trim() : config.name, product, inputs, metrics, note, projectId });
      onSaved({ id: r.id || "", name: asNew ? name.trim() : config.name, version: r.version, status: r.status }); setOpen(false); setNote("");
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return <div className="relative">
    <Button variant="outline" size="sm" onClick={() => setOpen(o => !o)}><Save /> Save version</Button>
    {open && <div className="absolute right-0 top-10 z-30 w-80 rounded-md border border-border bg-card p-4 shadow-lg">
      {!session ? <AuthPanel /> : <div className="space-y-2">
        {config.id && <div className="grid grid-cols-2 gap-1 rounded border border-border p-1 text-xs">{[false, true].map(v => <button key={String(v)} onClick={() => setAsNew(v)} className={cn("rounded px-2 py-1.5", asNew === v && "bg-secondary font-semibold")}>{v ? "Save as new" : `New ${ver(config.version + 1)}`}</button>)}</div>}
        <div className="font-mono text-[10px] text-muted-foreground">{asNew ? "NEW CLOUD CONFIGURATION" : `NEW SNAPSHOT OF ${config.name}`}</div>
        {asNew && <input value={name} onChange={e => setName(e.target.value)} placeholder="Configuration name" className="h-9 w-full rounded border border-input bg-background px-3 text-xs" />}
        <input value={note} onChange={e => setNote(e.target.value)} placeholder="Change note (optional)" className="h-9 w-full rounded border border-input bg-background px-3 text-xs" />
        {!asNew && ["In review", "Approved", "For review"].includes(config.status) && <p className="text-[11px] text-warning">Saving returns this configuration from {normStatus(config.status)} to Draft.</p>}
        {err && <p className="text-xs text-danger">{err}</p>}
        <Button size="sm" className="w-full" disabled={busy || !name.trim()} onClick={save}>{busy && <Loader2 className="animate-spin" />}Save snapshot</Button>
      </div>}
    </div>}
  </div>;
}

export function SavedConfigurations({ role, projects, projectId, onOpen, onImport }: { role: Role; projects: ProjectRef[]; projectId: string | null; onOpen: (c: Config) => void; onImport: (d: Draft) => void }) {
  const { session, ready } = useSession();
  const [configs, setConfigs] = useState<Config[] | null>(null);
  const [selected, setSelected] = useState<Config | null>(null);
  const [q, setQ] = useState(""), [product, setProduct] = useState(""), [status, setStatus] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await (supabase as any).from("configurations").select(CONFIG_COLS).order("updated_at", { ascending: false });
    if (error) setErr(error.message);
    setConfigs((data as Config[]) ?? []);
  }, []);
  useEffect(() => { if (session) load(); }, [session, load]);
  const shown = useMemo(() => (configs ?? []).filter(c => {
    const label = getModule(c.product).label(c.inputs);
    return (!projectId || c.project_id === projectId) && (!q || `${c.name} ${label}`.toLowerCase().includes(q.toLowerCase())) && (!product || c.product === product) && (!status || normStatus(c.status) === status);
  }), [configs, q, product, status, projectId]);
  const importFile = async (file: File) => {
    try {
      const d = JSON.parse(await file.text());
      if (!d || typeof d.product !== "string" || typeof d.inputs !== "object" || !modules.some(m => m.key === d.product)) throw new Error("Not a configuration export");
      onImport({ product: d.product, name: String(d.name ?? "Imported configuration"), inputs: d.inputs, titleBlock: d.titleBlock });
    } catch (e: any) { setErr(`Import failed: ${e.message}`); }
  };

  const importButton = <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-input bg-background px-3 text-xs font-medium hover:bg-accent"><Upload className="size-4" /> Import JSON<input type="file" accept="application/json,.json" className="sr-only" onChange={e => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ""; }} /></label>;
  if (!ready) return <div className="p-8 text-sm text-muted-foreground">Loading…</div>;
  if (!session) return <div className="space-y-4 p-8"><AuthPanel /><div className="text-center">{importButton}</div>{err && <p className="text-center text-xs text-danger">{err}</p>}</div>;
  if (selected) return <ConfigDetail role={role} projects={projects} config={selected} onBack={() => { setSelected(null); load(); }} onOpen={onOpen} onChanged={c => setSelected(c)} />;

  const select = "h-8 rounded-md border border-input bg-background px-2 text-xs";
  return <div className="mx-auto max-w-[1500px] p-4 md:p-6 lg:p-8">
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-border pb-6">
      <div><span className="font-mono text-xs font-semibold text-primary">CLOUD STORAGE</span><h2 className="mt-2 text-2xl font-semibold">Saved Configurations</h2><p className="mt-1 text-sm text-muted-foreground">{projectId ? `Project ${projectName(projects.find(p => p.id === projectId))}` : "All projects"} · signed in as {session.user.email}</p></div>
      <div className="flex gap-2">{importButton}<Button variant="outline" size="sm" onClick={() => supabase.auth.signOut()}><LogOut /> Sign out</Button></div>
    </div>
    <div className="mb-3 flex flex-wrap gap-2">
      <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search name or size" aria-label="Search configurations" className="h-8 min-w-56 flex-1 rounded-md border border-input bg-background px-3 text-xs md:flex-none" />
      <select aria-label="Filter by product" value={product} onChange={e => setProduct(e.target.value)} className={select}><option value="">All products</option>{modules.map(m => <option key={m.key} value={m.key}>{m.name}</option>)}</select>
      <select aria-label="Filter by status" value={status} onChange={e => setStatus(e.target.value)} className={select}><option value="">All statuses</option>{STATUSES.map(s => <option key={s}>{s}</option>)}</select>
      <span className="self-center font-mono text-[10px] text-muted-foreground">{shown.length} / {configs?.length ?? 0}</span>
    </div>
    {err && <p className="mb-3 text-xs text-danger">{err}</p>}
    {configs === null ? <p className="text-sm text-muted-foreground">Loading…</p> : configs.length === 0 ? <div className="rounded-md border border-dashed border-border p-10 text-center text-sm text-muted-foreground">No saved configurations yet. Open a product and use “Save version”.</div> :
      <div className="overflow-x-auto rounded-md border border-border bg-card"><table className="w-full min-w-[720px] text-left text-xs">
        <thead className="bg-muted/40 font-mono text-[10px] text-muted-foreground"><tr>{["Name", "Project", "Product", "Size", "Version", "Status", "Updated", ""].map(h => <th key={h} className="px-4 py-3">{h}</th>)}</tr></thead>
        <tbody>{shown.map(c => { const m = getModule(c.product); return <tr key={c.id} className="cursor-pointer border-t border-border hover:bg-accent/50" onClick={() => setSelected(c)}>
          <td className="px-4 py-3 font-semibold">{c.name}</td><td className="px-4 text-muted-foreground">{projectName(projects.find(p => p.id === c.project_id))}</td><td className="px-4">{m.name}</td>
          <td className="px-4 font-mono">{m.label(c.inputs)}</td>
          <td className="px-4 font-mono">{ver(c.current_version)}</td>
          <td className="px-4"><StatusChip s={c.status} /></td>
          <td className="px-4 text-muted-foreground">{when(c.updated_at)}</td>
          <td className="px-4 text-right"><Button size="sm" variant="ghost" onClick={e => { e.stopPropagation(); onOpen(c); }}><FolderOpen /> Open</Button></td>
        </tr>; })}</tbody>
      </table></div>}
  </div>;
}

export function StatusChip({ s }: { s: string }) {
  const n = normStatus(s);
  return <span className={cn("rounded border px-2 py-1 font-mono text-[10px] font-semibold uppercase", n === "Issued" || n === "Approved" ? "border-success/40 bg-success/10 text-success" : n === "In review" ? "border-primary/40 bg-primary/10 text-primary" : n === "Rejected" ? "border-danger/40 bg-danger/10 text-danger" : n === "Superseded" ? "border-border bg-muted text-muted-foreground" : "border-warning/40 bg-warning/10 text-warning")}>{n}</span>;
}

function ConfigDetail({ role, projects, config, onBack, onOpen, onChanged }: { role: Role; projects: ProjectRef[]; config: Config; onBack: () => void; onOpen: (c: Config) => void; onChanged: (c: Config) => void }) {
  const [versions, setVersions] = useState<Version[]>([]); const [events, setEvents] = useState<Event[]>([]);
  const [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null), [pick, setPick] = useState<number[]>([]);
  const m = getModule(config.product), issued = config.status === "Issued";
  const load = useCallback(async () => {
    const [v, e, c] = await Promise.all([
      (supabase as any).from("configuration_versions").select("id,version_no,inputs,metrics,note,created_at").eq("configuration_id", config.id).order("version_no", { ascending: false }),
      (supabase as any).from("configuration_events").select("id,action,detail,created_at").eq("configuration_id", config.id).order("created_at", { ascending: false }),
      (supabase as any).from("configurations").select(CONFIG_COLS).eq("id", config.id).single(),
    ]);
    setErr(v.error?.message ?? e.error?.message ?? c.error?.message ?? null);
    setVersions((v.data as Version[]) ?? []); setEvents((e.data as Event[]) ?? []); if (c.data) onChanged(c.data as Config);
  }, [config.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const act = async (fn: () => Promise<unknown>) => { setBusy(true); setErr(null); try { await fn(); await load(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } };
  const restore = (v: Version) => act(() => saveVersion({ configId: config.id, status: config.status, name: config.name, product: config.product, inputs: v.inputs, metrics: v.metrics, note: `Restored from ${ver(v.version_no)}` }));
  const remove = async () => {
    if (!confirm(`Delete “${config.name}” and all its versions?`)) return;
    const { error } = await (supabase as any).from("configurations").delete().eq("id", config.id);
    if (error) setErr(error.message); else onBack();
  };
  const togglePick = (n: number) => setPick(p => (p.includes(n) ? p.filter(x => x !== n) : [...p, n].slice(-2)));
  const compared = pick.length === 2 ? versions.filter(v => pick.includes(v.version_no)).sort((a, b) => a.version_no - b.version_no) : null;

  return <div className="mx-auto max-w-[1500px] p-4 md:p-6 lg:p-8">
    <Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft /> All configurations</Button>
    <div className="mt-3 mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-border pb-6">
      <div><span className="font-mono text-xs text-primary">{m.name.toUpperCase()} · {ver(config.current_version)}</span><h2 className="mt-1 flex items-center gap-3 text-2xl font-semibold">{config.name} <StatusChip s={config.status} /></h2>{issued && <p className="mt-1 text-xs text-muted-foreground">Issued versions are read-only. Start a new revision to change it.</p>}</div>
      <div className="flex flex-wrap gap-2">
        {projects.length > 0 && <select aria-label="Project" value={config.project_id ?? ""} disabled={busy || role === "Viewer"} onChange={e => act(async () => { const { error } = await (supabase as any).from("configurations").update({ project_id: e.target.value || null }).eq("id", config.id); if (error) throw error; })} className="h-8 max-w-56 rounded-md border border-input bg-background px-2 text-xs"><option value="">Unassigned</option>{projects.map(p => <option key={p.id} value={p.id}>{projectName(p)}</option>)}</select>}
        {transitions(config.status, role).map(([to, label]) => <Button key={to + label} size="sm" variant={to === "Rejected" || to === "Superseded" ? "outline" : "secondary"} disabled={busy} onClick={() => act(() => setConfigStatus(config.id, to))}>{label}</Button>)}
        <Button size="sm" onClick={() => onOpen(config)}><FolderOpen /> Open latest</Button>
        {!issued && role !== "Viewer" && <Button size="sm" variant="outline" onClick={remove} aria-label="Delete"><Trash2 /></Button>}
      </div>
    </div>
    {err && <p className="mb-3 text-xs text-danger">{err}</p>}
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-4">
        <div className="overflow-x-auto rounded-md border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border p-4 text-sm font-semibold">Version snapshots<span className="flex items-center gap-1 font-mono text-[10px] font-normal text-muted-foreground"><GitCompare className="size-3" /> tick two to compare</span></div>
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="bg-muted/40 font-mono text-[10px] text-muted-foreground"><tr>{["", "Ver", "Size", "Grade", m.key === "tank" ? "Capacity" : "Cost", "Stamp", "Note", "Saved", ""].map((h, k) => <th key={k} className="px-3 py-2">{h}</th>)}</tr></thead>
            <tbody>{versions.map(v => <tr key={v.id} className="border-t border-border">
              <td className="px-3"><input type="checkbox" aria-label={`Compare ${ver(v.version_no)}`} checked={pick.includes(v.version_no)} onChange={() => togglePick(v.version_no)} className="size-4 accent-primary" /></td>
              <td className="px-3 py-2.5 font-mono font-semibold">{ver(v.version_no)}</td>
              <td className="px-3 font-mono">{m.label(v.inputs)}</td><td className="px-3 font-mono">{v.inputs.grade}</td>
              <td className="px-3 font-mono">{m.key === "tank" ? (v.metrics?.summary?.[1]?.[1] ?? (v.metrics?.effective ? `${Math.round(v.metrics.effective).toLocaleString("en-IN")} L` : "–")) : v.metrics?.cost ? `₹${Math.round(v.metrics.cost).toLocaleString("en-IN")}` : "–"}</td>
              <td className="px-3 font-mono text-[10px]">{v.metrics?.stamp ?? (v.metrics?.ruleSet ? "—" : "legacy")}</td>
              <td className="px-3 text-muted-foreground">{v.note ?? "—"}</td>
              <td className="px-3 text-muted-foreground">{when(v.created_at)}</td>
              <td className="px-3 text-right">{v.version_no !== config.current_version && !issued && role !== "Viewer" && <Button size="sm" variant="ghost" disabled={busy} onClick={() => restore(v)}><RotateCcw /> Restore as draft</Button>}</td>
            </tr>)}</tbody>
          </table>
        </div>
        {compared && <Compare a={compared[0]!} b={compared[1]!} />}
      </div>
      <div className="rounded-md border border-border bg-card">
        <div className="flex items-center gap-2 border-b border-border p-4 text-sm font-semibold"><History className="size-4" /> Change history</div>
        <ol className="space-y-3 p-4">{events.map(e => <li key={e.id} className="border-l-2 border-primary/50 pl-3">
          <div className="text-xs font-semibold">{e.action}</div>
          {e.detail && <div className="mt-0.5 break-words font-mono text-[10px] text-muted-foreground">{e.detail}</div>}
          <div className="mt-0.5 text-[10px] text-muted-foreground">{when(e.created_at)}</div>
        </li>)}</ol>
      </div>
    </div>
  </div>;
}

/** Side-by-side version compare (C5): inputs, pinned rule / rate sets, quantities, cost, checks. */
function Compare({ a, b }: { a: Version; b: Version }) {
  const money = (n: unknown) => (typeof n === "number" ? `₹${Math.round(n).toLocaleString("en-IN")}` : "–");
  const num = (n: unknown, d = 2) => (typeof n === "number" ? n.toFixed(d) : "–");
  const checks = (v: Version) => Object.fromEntries((v.metrics?.checks ?? []) as [string, string][]);
  const ca = checks(a), cb = checks(b);
  const rows: [string, unknown, unknown][] = [
    ...[...new Set([...Object.keys(a.inputs), ...Object.keys(b.inputs)])].map(k => [k, a.inputs[k], b.inputs[k]] as [string, unknown, unknown]),
    ["Rule set", a.metrics?.ruleSet, b.metrics?.ruleSet], ["Rate set", a.metrics?.rateSet, b.metrics?.rateSet], ["Design band", a.metrics?.band, b.metrics?.band],
    ...((a.metrics?.summary ?? []) as [string, string][]).map(([k, v], i) => [k, v, b.metrics?.summary?.[i]?.[1]] as [string, unknown, unknown]),
    ["Concrete (m³)", num(a.metrics?.concrete), num(b.metrics?.concrete)], ["Steel (kg)", num(a.metrics?.steel, 1), num(b.metrics?.steel, 1)],
    ["Production cost", money(a.metrics?.cost), money(b.metrics?.cost)], ["Production rate", num(a.metrics?.rate), num(b.metrics?.rate)],
    ["Stamp", a.metrics?.stamp ?? "—", b.metrics?.stamp ?? "—"],
    ...[...new Set([...Object.keys(ca), ...Object.keys(cb)])].map(k => [`Check · ${k}`, ca[k], cb[k]] as [string, unknown, unknown]),
  ];
  return <div className="overflow-x-auto rounded-md border border-border bg-card">
    <div className="border-b border-border p-4 text-sm font-semibold">Compare {ver(a.version_no)} → {ver(b.version_no)}</div>
    <table className="w-full min-w-[520px] text-left text-xs">
      <thead className="bg-muted/40 font-mono text-[10px] text-muted-foreground"><tr><th className="px-3 py-2">Item</th><th className="px-3">{ver(a.version_no)}</th><th className="px-3">{ver(b.version_no)}</th></tr></thead>
      <tbody>{rows.map(([k, x, y]) => { const diff = String(x ?? "–") !== String(y ?? "–"); return <tr key={k} className={cn("border-t border-border", diff && "bg-warning/10")}><td className="px-3 py-2 font-medium">{k}</td><td className="px-3 font-mono">{String(x ?? "–")}</td><td className={cn("px-3 font-mono", diff && "font-semibold")}>{String(y ?? "–")}</td></tr>; })}</tbody>
    </table>
  </div>;
}
