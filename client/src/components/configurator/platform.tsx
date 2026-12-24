import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, Check, Loader2, MessageSquare, Plus, Send, ShieldCheck, Trash2, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { AuthPanel, ROLES, StatusChip, useSession, type Role } from "@/components/cloud-configs";
import { cn } from "@/lib/utils";
import { RATE_SET, ruleSetLabel, type Inputs, type ProductModule, type RateSet, type RuleSet } from "@/lib/engine";
import { modules } from "@/lib/products";

// Tables from migration 0003 are not in the generated Supabase types yet; Lovable regenerates them after the migration runs.
const db = supabase as unknown as { from: (t: string) => any; rpc: (f: string, a?: object) => Promise<{ data: unknown; error: { message: string } | null }> };
const isMissing = (e: { message?: string } | null) => !!e && /does not exist|schema cache|relation|Could not find/i.test(e.message ?? "");
const when = (d: string) => new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
const Missing = ({ what }: { what: string }) => <div className="mx-auto max-w-xl p-8"><div className="rounded-md border border-warning/40 bg-warning/10 p-5 text-sm"><b>{what} need a database update.</b><p className="mt-1 text-xs text-muted-foreground">Run <code className="font-mono">drizzle/migrations/0003_platform.sql</code> in Lovable (after 0002), then reload.</p></div></div>;

export type Org = { id: string; name: string; role: Role };

/** Organisations I belong to, the active one (remembered per browser) and my role in it. No organisation → Admin of my own work. */
export function usePlatform() {
  const { session } = useSession();
  const [orgs, setOrgs] = useState<Org[]>([]), [missing, setMissing] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [invites, setInvites] = useState<{ id: string; org_id: string; role: Role; organisations?: { name: string } }[]>([]);
  useEffect(() => { try { setActiveId(localStorage.getItem("precast:org")); } catch { /* ignore */ } }, []);
  const reload = useCallback(async () => {
    if (!session) { setOrgs([]); setInvites([]); return; }
    const { data, error } = await db.from("org_members").select("role, organisations(id, name)").eq("user_id", session.user.id);
    setMissing(isMissing(error));
    setOrgs(((data ?? []) as { role: Role; organisations: { id: string; name: string } }[]).filter(r => r.organisations).map(r => ({ id: r.organisations.id, name: r.organisations.name, role: r.role })));
    const inv = await db.from("org_invites").select("id, org_id, role, organisations(name)").is("accepted_at", null).ilike("email", session.user.email ?? "");
    setInvites(inv.data ?? []);
  }, [session]);
  useEffect(() => { reload(); }, [reload]);
  const active = orgs.find(o => o.id === activeId) ?? orgs[0] ?? null;
  const setActive = (id: string | null) => { setActiveId(id); try { if (id) localStorage.setItem("precast:org", id); else localStorage.removeItem("precast:org"); } catch { /* ignore */ } };
  const role: Role = active?.role ?? "Admin";
  return { session, orgs, active, setActive, role, invites, reload, missing };
}

export function InviteBanner({ count, onAccept }: { count: number; onAccept: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  if (!count) return null;
  return <div className="flex items-center gap-3 border-b border-primary/30 bg-primary/5 px-4 py-2 text-xs"><Users className="size-4 text-primary" /><span className="flex-1">You have {count} team invitation{count > 1 ? "s" : ""}.</span><Button size="sm" disabled={busy} onClick={async () => { setBusy(true); await db.rpc("accept_invites"); await onAccept(); setBusy(false); }}>{busy && <Loader2 className="animate-spin" />}Accept</Button></div>;
}

export function TeamView({ platform }: { platform: ReturnType<typeof usePlatform> }) {
  const { session, orgs, active, setActive, reload, missing } = platform;
  const [name, setName] = useState(""), [members, setMembers] = useState<{ user_id: string; email: string; role: Role }[]>([]);
  const [open, setOpen] = useState<{ id: string; email: string; role: Role; created_at: string }[]>([]);
  const [email, setEmail] = useState(""), [inviteRole, setInviteRole] = useState<Role>("Detailer"), [err, setErr] = useState<string | null>(null);
  const admin = active?.role === "Admin";
  const load = useCallback(async () => {
    if (!active) return;
    const [m, i] = await Promise.all([db.from("org_members").select("user_id, email, role").eq("org_id", active.id).order("added_at"), db.from("org_invites").select("id, email, role, created_at").eq("org_id", active.id).is("accepted_at", null)]);
    setMembers(m.data ?? []); setOpen(i.data ?? []);
  }, [active]);
  useEffect(() => { load(); }, [load]);
  if (!session) return <div className="p-8"><AuthPanel title="Sign in to manage your team" /></div>;
  if (missing) return <Missing what="Teams" />;
  const act = async (fn: () => Promise<{ error: { message: string } | null }>) => { setErr(null); const { error } = await fn(); if (error) setErr(error.message); await reload(); await load(); };
  const input = "h-9 rounded border border-input bg-background px-3 text-xs";
  return <div className="mx-auto max-w-5xl p-4 md:p-8">
    <div className="mb-6 border-b border-border pb-6"><span className="font-mono text-xs font-semibold text-primary">ORGANISATION</span><h2 className="mt-2 text-2xl font-semibold md:text-3xl">Team</h2><p className="mt-2 text-sm text-muted-foreground">Members see the organisation's projects and configurations. Their role decides what they can change; approvals and issues are checked by the database.</p></div>
    {err && <p className="mb-3 text-xs text-danger">{err}</p>}
    <div className="mb-6 flex flex-wrap items-end gap-2">
      {orgs.length > 0 && <label className="text-xs"><span className="mb-1 block text-[10px] uppercase text-muted-foreground">Active organisation</span><select value={active?.id ?? ""} onChange={e => setActive(e.target.value)} className={input}>{orgs.map(o => <option key={o.id} value={o.id}>{o.name} · {o.role}</option>)}</select></label>}
      <form className="flex gap-2" onSubmit={e => { e.preventDefault(); if (name.trim()) act(() => db.from("organisations").insert({ name: name.trim() })).then(() => setName("")); }}>
        <input value={name} onChange={e => setName(e.target.value)} placeholder="New organisation name" className={input} /><Button type="submit" size="sm" disabled={!name.trim()}><Plus /> Create</Button>
      </form>
    </div>
    {!active ? <p className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No organisation yet. Until you create or join one you work alone, as Admin of your own configurations.</p> : <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <section className="overflow-hidden rounded-md border border-border bg-card"><div className="border-b border-border p-4 text-sm font-semibold">{active.name} · {members.length} member{members.length === 1 ? "" : "s"}</div>
        <table className="w-full text-left text-xs"><tbody>{members.map(m => <tr key={m.user_id} className="border-t border-border first:border-0"><td className="px-4 py-2.5">{m.email || m.user_id.slice(0, 8)}{m.user_id === session.user.id && <span className="ml-2 text-[10px] text-muted-foreground">(you)</span>}</td>
          <td className="px-4"><select disabled={!admin || m.user_id === session.user.id} value={m.role} onChange={e => act(() => db.from("org_members").update({ role: e.target.value }).eq("org_id", active.id).eq("user_id", m.user_id))} className="h-8 rounded border border-input bg-background px-2 text-xs disabled:opacity-60">{ROLES.map(r => <option key={r}>{r}</option>)}</select></td>
          <td className="px-4 text-right">{admin && m.user_id !== session.user.id && <Button size="icon" variant="ghost" aria-label={`Remove ${m.email}`} onClick={() => confirm(`Remove ${m.email}?`) && act(() => db.from("org_members").delete().eq("org_id", active.id).eq("user_id", m.user_id))}><Trash2 /></Button>}</td></tr>)}</tbody></table>
      </section>
      <section className="h-fit rounded-md border border-border bg-card p-4"><h3 className="text-sm font-semibold">Invite by email</h3>
        {admin ? <form className="mt-3 space-y-2" onSubmit={e => { e.preventDefault(); act(() => db.from("org_invites").insert({ org_id: active.id, email: email.trim().toLowerCase(), role: inviteRole })).then(() => setEmail("")); }}>
          <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="colleague@company.com" className={cn(input, "w-full")} />
          <select value={inviteRole} onChange={e => setInviteRole(e.target.value as Role)} className={cn(input, "w-full")}>{ROLES.map(r => <option key={r}>{r}</option>)}</select>
          <Button type="submit" size="sm" className="w-full"><Send /> Invite</Button>
          <p className="text-[10px] text-muted-foreground">They accept after signing in with this email. No email is sent yet — tell them to sign in.</p>
        </form> : <p className="mt-2 text-xs text-muted-foreground">Only an Admin can invite.</p>}
        {open.length > 0 && <div className="mt-4 space-y-1 text-xs"><div className="font-mono text-[9px] text-muted-foreground">PENDING</div>{open.map(i => <div key={i.id} className="flex items-center justify-between gap-2"><span className="truncate">{i.email} · {i.role}</span>{admin && <button className="text-danger" onClick={() => act(() => db.from("org_invites").delete().eq("id", i.id))}>cancel</button>}</div>)}</div>}
      </section>
    </div>}
  </div>;
}

export function NotificationsBell({ onOpenConfig }: { onOpenConfig?: (id: string) => void }) {
  const { session } = useSession();
  const [items, setItems] = useState<{ id: string; text: string; configuration_id: string | null; read_at: string | null; created_at: string }[]>([]), [open, setOpen] = useState(false);
  const load = useCallback(async () => { if (!session) return; const { data } = await db.from("notifications").select("*").order("created_at", { ascending: false }).limit(30); setItems(data ?? []); }, [session]);
  useEffect(() => { load(); }, [load]);
  if (!session) return null;
  const unread = items.filter(i => !i.read_at).length;
  return <div className="relative">
    <Button variant="outline" size="icon" aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`} onClick={() => setOpen(o => !o)}><Bell />{unread > 0 && <span className="absolute -right-1 -top-1 grid size-4 place-items-center rounded-full bg-danger text-[9px] font-bold text-white">{unread}</span>}</Button>
    {open && <div className="absolute right-0 top-11 z-40 w-80 rounded-md border border-border bg-card p-2 shadow-lg">
      <div className="flex items-center justify-between px-2 py-1 text-xs font-semibold">Notifications{unread > 0 && <button className="text-[10px] text-primary" onClick={async () => { await db.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null); load(); }}>Mark all read</button>}</div>
      <div className="max-h-80 overflow-y-auto">{items.length === 0 ? <p className="p-4 text-center text-xs text-muted-foreground">Nothing yet.</p> : items.map(n => <button key={n.id} onClick={async () => { await db.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n.id); if (n.configuration_id) onOpenConfig?.(n.configuration_id); setOpen(false); load(); }} className={cn("block w-full rounded px-2 py-2 text-left text-xs hover:bg-accent", !n.read_at && "bg-primary/5 font-medium")}>{n.text}<span className="mt-0.5 block text-[10px] text-muted-foreground">{when(n.created_at)}</span></button>)}</div>
    </div>}
  </div>;
}

export function Comments({ configId }: { configId: string }) {
  const [rows, setRows] = useState<{ id: string; body: string; author_email: string; created_at: string }[] | null>(null), [body, setBody] = useState(""), [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => { const { data, error } = await db.from("config_comments").select("*").eq("configuration_id", configId).order("created_at"); setErr(isMissing(error) ? "Comments need migration 0003." : error?.message ?? null); setRows(data ?? []); }, [configId]);
  useEffect(() => { load(); }, [load]);
  return <div className="rounded-md border border-border bg-card"><div className="flex items-center gap-2 border-b border-border p-4 text-sm font-semibold"><MessageSquare className="size-4" /> Review comments</div>
    <div className="space-y-3 p-4">{err ? <p className="text-xs text-muted-foreground">{err}</p> : rows?.length === 0 ? <p className="text-xs text-muted-foreground">No comments yet.</p> : rows?.map(c => <div key={c.id} className="text-xs"><div className="font-semibold">{c.author_email} <span className="font-normal text-muted-foreground">· {when(c.created_at)}</span></div><p className="mt-0.5 whitespace-pre-wrap">{c.body}</p></div>)}
      {!err && <form className="flex gap-2" onSubmit={async e => { e.preventDefault(); if (!body.trim()) return; const { error } = await db.from("config_comments").insert({ configuration_id: configId, body: body.trim() }); if (error) setErr(error.message); else { setBody(""); load(); } }}>
        <textarea value={body} onChange={e => setBody(e.target.value)} rows={2} placeholder="Comment for the reviewer / owner" aria-label="New comment" className="min-w-0 flex-1 rounded border border-input bg-background px-2 py-1 text-xs" /><Button type="submit" size="sm" disabled={!body.trim()}><Send /></Button></form>}
    </div></div>;
}

/** Export history (scope §7): every export is recorded server-side and shows in the audit log. */
export async function logExport(e: { configurationId?: string | undefined; file: string; format: string; stamp: string | null; version?: number | undefined }) {
  await db.from("export_jobs").insert({ configuration_id: e.configurationId ?? null, file: e.file, format: e.format, stamp: e.stamp, version_no: e.version ?? null });
}

export function AuditView() {
  const { session } = useSession();
  const [rows, setRows] = useState<{ id: string; at: string; entity: string; action: string; detail: string | null; actor_email: string | null }[] | null>(null), [missing, setMissing] = useState(false), [q, setQ] = useState("");
  useEffect(() => { if (!session) return; db.from("audit_log").select("*").order("at", { ascending: false }).limit(500).then(({ data, error }: { data: typeof rows; error: { message: string } | null }) => { setMissing(isMissing(error)); setRows(data ?? []); }); }, [session]);
  if (!session) return <div className="p-8"><AuthPanel title="Sign in to see the audit log" /></div>;
  if (missing) return <Missing what="The audit log and export history" />;
  const shown = (rows ?? []).filter(r => !q || `${r.entity} ${r.action} ${r.detail} ${r.actor_email}`.toLowerCase().includes(q.toLowerCase()));
  return <div className="mx-auto max-w-6xl p-4 md:p-8">
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-border pb-6"><div><span className="font-mono text-xs font-semibold text-primary">GOVERNANCE</span><h2 className="mt-2 text-2xl font-semibold md:text-3xl">Audit log</h2><p className="mt-2 text-sm text-muted-foreground">Saves, status changes, approvals, rule / rate set changes, membership changes and exports — written by the database.</p></div>
      <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Filter" aria-label="Filter audit log" className="h-9 rounded border border-input bg-background px-3 text-xs" /></div>
    <div className="overflow-x-auto rounded-md border border-border bg-card"><table className="w-full min-w-[720px] text-left text-xs"><thead className="bg-muted/40 font-mono text-[10px] text-muted-foreground"><tr>{["When", "Who", "What", "Action", "Detail"].map(h => <th key={h} className="px-4 py-2">{h}</th>)}</tr></thead>
      <tbody>{shown.map(r => <tr key={r.id} className="border-t border-border"><td className="px-4 py-2 text-muted-foreground">{when(r.at)}</td><td className="px-4">{r.actor_email}</td><td className="px-4 font-mono text-[10px]">{r.entity.replace("configuration_events", "configuration").replace("export_jobs", "export").replace("_", " ")}</td><td className="px-4 font-semibold">{r.action}</td><td className="px-4 font-mono text-[10px]">{r.detail}</td></tr>)}</tbody></table>
      {rows && shown.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">No entries.</p>}</div>
  </div>;
}

// ---------- Rule sets / rate sets from the database ----------
type LibRow = { id: string; code: string; version: number; status: string; data: unknown; org_id: string | null; approved_by_email: string | null; approved_at: string | null; created_at: string; note: string | null };
/** Latest approved rule set per module code and the latest approved rate set; null when not in the database (built-in ones apply). */
export function useLibrary() {
  const { session } = useSession();
  const [rules, setRules] = useState<LibRow[]>([]), [rates, setRates] = useState<LibRow[]>([]), [missing, setMissing] = useState(false);
  const reload = useCallback(async () => {
    if (!session) return;
    const [a, b] = await Promise.all([db.from("rule_sets").select("*").order("version", { ascending: false }), db.from("rate_sets").select("*").order("version", { ascending: false })]);
    setMissing(isMissing(a.error)); setRules(a.data ?? []); setRates(b.data ?? []);
  }, [session]);
  useEffect(() => { reload(); }, [reload]);
  const approvedRuleSet = useCallback((m: ProductModule): (RuleSet & { dbId: string }) | null => {
    const r = rules.find(x => x.code === m.ruleSet.id && x.status === "Approved");
    return r ? { ...m.ruleSet, dbId: r.id, version: r.version, status: "Approved", approvedBy: r.approved_by_email ?? "", approvedAt: r.approved_at ? new Date(r.approved_at).toLocaleDateString("en-IN") : "", table: r.data as RuleSet["table"] } : null;
  }, [rules]);
  const ruleSetById = useCallback((m: ProductModule, id: string): RuleSet | null => { const r = rules.find(x => x.id === id); return r ? { ...m.ruleSet, version: r.version, status: r.status === "Draft" ? "Draft" : "Approved", approvedBy: r.approved_by_email ?? "", approvedAt: r.approved_at ?? "", table: r.data as RuleSet["table"] } : null; }, [rules]);
  const approvedRates = useMemo(() => { const r = rates.find(x => x.status === "Approved"); return r ? { rates: { ...RATE_SET, ...(r.data as object), id: `${r.code} v${r.version}` } as RateSet, dbId: r.id } : null; }, [rates]);
  return { rules, rates, reload, missing, approvedRuleSet, ruleSetById, approvedRates };
}

export function RuleSetsDb({ library, role, orgId }: { library: ReturnType<typeof useLibrary>; role: Role; orgId: string | null }) {
  const { session } = useSession();
  const [err, setErr] = useState<string | null>(null), [editing, setEditing] = useState<Record<string, Record<string, string | number>[]>>({});
  if (!session) return null;
  if (library.missing) return <p className="rounded-md border border-dashed border-border p-4 text-xs text-muted-foreground">Versioned rule sets with approval need migration 0003. Built-in tables below are used until then.</p>;
  const canApprove = role === "Admin" || role === "Design Engineer / Consultant";
  const act = async (p: Promise<{ error: { message: string } | null }>) => { setErr(null); const { error } = await p; if (error) setErr(error.message); await library.reload(); };
  return <div className="space-y-4">
    {err && <p className="text-xs text-danger">{err}</p>}
    {modules.map(m => {
      const versions = library.rules.filter(r => r.code === m.ruleSet.id), latest = versions[0], draft = versions.find(v => v.status === "Draft");
      const base = (library.approvedRuleSet(m)?.table ?? m.ruleSet.table) as Record<string, string | number>[];
      const rows = draft ? (editing[draft.id] ?? (draft.data as Record<string, string | number>[])) : null, cols = Object.keys((rows ?? base)[0] ?? {});
      return <section key={m.key} className="rounded-md border border-border bg-card">
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-3 text-sm"><b className="flex-1">{m.name} · <span className="font-mono">{m.ruleSet.id}</span></b>
          {versions.map(v => <span key={v.id} className="font-mono text-[10px]"><StatusChip s={v.status} /> v{v.version}{v.approved_by_email ? ` · ${v.approved_by_email}` : ""}</span>)}
          {!draft && <Button size="sm" variant="outline" disabled={!canApprove && role !== "Detailer"} onClick={() => act(db.from("rule_sets").insert({ product: m.key, code: m.ruleSet.id, data: base, org_id: orgId, note: latest ? `From v${latest.version}` : "From built-in table" }))}><Plus /> New draft version</Button>}
        </div>
        {draft && rows && <div className="p-3">
          <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-xs"><thead className="font-mono text-[10px] text-muted-foreground"><tr>{cols.map(c => <th key={c} className="px-1 py-1">{c}</th>)}</tr></thead>
            <tbody>{rows.map((row, k) => <tr key={k}>{cols.map(c => <td key={c} className="px-1 py-0.5"><input value={String(row[c] ?? "")} aria-label={`${c} row ${k + 1}`} onChange={e => { const v = e.target.value, n = rows.map((r, j) => (j === k ? { ...r, [c]: typeof row[c] === "number" && v !== "" && !Number.isNaN(Number(v)) ? Number(v) : v } : r)); setEditing(s => ({ ...s, [draft.id]: n })); }} className="h-7 w-full min-w-16 rounded border border-input bg-background px-1 font-mono text-[11px]" /></td>)}</tr>)}</tbody></table></div>
          <div className="mt-2 flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={!editing[draft.id]} onClick={() => act(db.from("rule_sets").update({ data: rows }).eq("id", draft.id)).then(() => setEditing(s => { const n = { ...s }; delete n[draft.id]; return n; }))}>Save draft v{draft.version}</Button>
            <Button size="sm" disabled={!canApprove || !!editing[draft.id]} onClick={() => confirm(`Approve ${m.ruleSet.id} v${draft.version}? It becomes read-only and is used for new work.`) && act(db.from("rule_sets").update({ status: "Approved" }).eq("id", draft.id))}><ShieldCheck /> Approve</Button>
            {!canApprove && <span className="self-center text-[10px] text-muted-foreground">Only a Design Engineer or Admin approves.</span>}</div>
        </div>}
      </section>;
    })}
  </div>;
}

export function RateSetsDb({ library, role, orgId }: { library: ReturnType<typeof useLibrary>; role: Role; orgId: string | null }) {
  const { session } = useSession();
  const [err, setErr] = useState<string | null>(null), [edit, setEdit] = useState<Record<string, number> | null>(null);
  if (!session) return null;
  if (library.missing) return <p className="rounded-md border border-dashed border-border p-4 text-xs text-muted-foreground">Versioned rate sets with approval need migration 0003. The built-in rate set is used until then.</p>;
  const canApprove = role === "Admin" || role === "Estimator", draft = library.rates.find(r => r.status === "Draft");
  const current = (library.approvedRates?.rates ?? RATE_SET) as RateSet;
  const flat = (rs: RateSet) => ({ steel: rs.steel, steelLabour: rs.steelLabour, consumable: rs.consumable, plant: rs.plant, overheads: rs.overheads, ...Object.fromEntries(Object.entries(rs.cementKg).map(([g, v]) => [`cement ${g} (kg/m³)`, v])), ...Object.fromEntries(Object.entries(rs.mix).map(([k, v]) => [`mix ${k}`, v])) });
  const unflat = (f: Record<string, number>): Partial<RateSet> => ({ steel: f["steel"]!, steelLabour: f["steelLabour"]!, consumable: f["consumable"]!, plant: f["plant"]!, overheads: f["overheads"]!,
    cementKg: Object.fromEntries(Object.entries(f).filter(([k]) => k.startsWith("cement ")).map(([k, v]) => [k.split(" ")[1]!, v])), mix: Object.fromEntries(Object.entries(f).filter(([k]) => k.startsWith("mix ")).map(([k, v]) => [k.slice(4), v])) as RateSet["mix"] });
  const act = async (p: Promise<{ error: { message: string } | null }>) => { setErr(null); const { error } = await p; if (error) setErr(error.message); await library.reload(); };
  const values = edit ?? (draft ? flat({ ...RATE_SET, ...(draft.data as object) } as RateSet) : null);
  return <section className="rounded-md border border-border bg-card p-4">
    <div className="flex flex-wrap items-center gap-2 text-sm"><b className="flex-1">Rate set versions</b>{library.rates.map(v => <span key={v.id} className="font-mono text-[10px]"><StatusChip s={v.status} /> {v.code} v{v.version}{v.approved_by_email ? ` · ${v.approved_by_email}` : ""}</span>)}
      {!draft && <Button size="sm" variant="outline" onClick={() => act(db.from("rate_sets").insert({ code: RATE_SET.id.split(" ")[0], data: unflat(flat(current)), org_id: orgId, effective_from: new Date().toISOString().slice(0, 10) }))}><Plus /> New draft version</Button>}</div>
    {err && <p className="mt-2 text-xs text-danger">{err}</p>}
    {draft && values && <><div className="mt-3 grid gap-2 sm:grid-cols-3">{Object.entries(values).map(([k, v]) => <label key={k} className="text-[10px] uppercase text-muted-foreground">{k}<input type="number" step="any" value={v} onChange={e => setEdit({ ...values, [k]: Number(e.target.value) })} className="mt-0.5 h-8 w-full rounded border border-input bg-background px-2 font-mono text-xs text-foreground" /></label>)}</div>
      <div className="mt-3 flex gap-2"><Button size="sm" variant="outline" disabled={!edit} onClick={() => act(db.from("rate_sets").update({ data: unflat(values) }).eq("id", draft.id)).then(() => setEdit(null))}>Save draft v{draft.version}</Button>
        <Button size="sm" disabled={!canApprove || !!edit} onClick={() => confirm(`Approve rate set v${draft.version}?`) && act(db.from("rate_sets").update({ status: "Approved" }).eq("id", draft.id))}><Check /> Approve</Button>
        {!canApprove && <span className="self-center text-[10px] text-muted-foreground">Only an Estimator or Admin approves.</span>}</div></>}
  </section>;
}

// ---------- Published presets ----------
export function usePresets(product: string) {
  const { session } = useSession();
  const [rows, setRows] = useState<{ id: string; name: string; inputs: Inputs; published: boolean }[]>([]);
  const reload = useCallback(async () => { if (!session) return; const { data } = await db.from("presets").select("id, name, inputs, published").eq("product", product).order("name"); setRows(data ?? []); }, [session, product]);
  useEffect(() => { reload(); }, [reload]);
  const save = async (name: string, inputs: Inputs, orgId: string | null, published: boolean) => { const { error } = await db.from("presets").insert({ product, name, inputs, org_id: orgId, published }); await reload(); return error?.message ?? null; };
  return { presets: rows, save, reload, signedIn: !!session };
}
export { ruleSetLabel };
