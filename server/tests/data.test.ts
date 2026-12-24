/**
 * The data endpoint, driven by the same supabase-js the screens use (taken from client/node_modules),
 * on a throwaway database with made-up rows.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";
import { pino } from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { loadEnv } from "../config/env.js";
import { addUser, startAuthApp } from "./helpers/auth.js";

const { createClient } = createRequire(new URL("../../client/package.json", import.meta.url))("@supabase/supabase-js");
const PASSWORD = "Test-only-Passw0rd!";

let ctx: Awaited<ReturnType<typeof startAuthApp>>;
let server: Server;
let base: string;
let storage: string;
let admin: any;
let other: any;
let adminToken: string;
let otherToken: string;

async function signIn(email: string) {
  const res = await request(server).post("/api/auth/login").send({ login: email, password: PASSWORD });
  expect(res.status).toBe(200);
  return res.body.accessToken as string;
}
const clientFor = (token: string) =>
  createClient(`${base}/api/db`, "express", { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } });

beforeAll(async () => {
  ctx = await startAuthApp("vme_data");
  storage = mkdtempSync(path.join(tmpdir(), "vme-files-"));
  const url = ctx.pool.options.connectionString!;
  const env = loadEnv({ DATABASE_URL: url, NODE_ENV: "test", AUTH_JWT_SECRET: "test-secret-test-secret-test-secret", STORAGE_ROOT: storage, DB_MAX_ROWS: "5" });
  await addUser(ctx.pool, "boss@example.com", PASSWORD, "Admin");
  await addUser(ctx.pool, "clerk@example.com", PASSWORD, "Accounts");
  server = createApp({ env, pool: ctx.pool, logger: pino({ level: "silent" }) }).listen(0);
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  adminToken = await signIn("boss@example.com");
  otherToken = await signIn("clerk@example.com");
  admin = clientFor(adminToken);
  other = clientFor(otherToken);
});

afterAll(async () => {
  server?.close();
  await ctx?.stop();
  if (storage) rmSync(storage, { recursive: true, force: true });
});

describe("who and what", () => {
  it("needs a login", async () => {
    expect((await request(server).get("/api/db/rest/v1/areas")).status).toBe(401);
    expect((await request(server).post("/api/db/rest/v1/rpc/has_role").send({})).status).toBe(401);
  });

  it("refuses tables and functions that are not moved yet", async () => {
    for (const table of ["users", "configurations", "sync_outbox"]) {
      const { error } = await admin.from(table).select("*");
      expect(error?.code, table).toBe("PGRST205");
    }
    expect((await admin.rpc("admin_set_user_password", {})).error?.code).toBe("PGRST202"); // passwords go through /api/admin
  });

  it("gives a logged-out request nothing from any table", async () => {
    const tables = (await ctx.pool.query("SELECT relname AS n FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r','v','m','p')")).rows;
    expect(tables.length).toBeGreaterThan(150);
    const open: string[] = [];
    for (const { n } of tables) {
      for (const headers of [{}, { Authorization: "Bearer made.up.token" }]) {
        if ((await request(server).get(`/api/db/rest/v1/${n}?select=*`).set(headers)).status !== 401) open.push(n);
      }
    }
    expect(open).toEqual([]);
    expect((await request(server).get("/api/db/events")).status).toBe(401);
    expect((await request(server).post("/api/db/storage/v1/object/hr-documents/a.pdf")).status).toBe(401);
  });

  it("keeps the role tables read-only", async () => {
    expect((await admin.from("user_roles").select("role")).data).toHaveLength(2);
    const { error } = await other.from("user_roles").insert({ user_id: "00000000-0000-0000-0000-000000000001", role: "Admin" });
    expect(error?.code).toBe("42501");
  });
});

describe("queries", () => {
  beforeAll(async () => {
    const { error } = await admin.from("locations").insert(
      ["Alpha", "Beta", "Gamma", "Delta, East", "Epsilon", "Zeta", "Eta"].map((name, i) => ({ location_code: `L${i + 1}`, location_name: name })),
    );
    expect(error).toBeNull();
  });

  it("filters, orders and limits", async () => {
    const { data } = await admin.from("locations").select("location_code, location_name").in("location_code", ["L1", "L2", "L3"]).neq("location_name", "Beta").order("location_code", { ascending: false });
    expect(data).toEqual([{ location_code: "L3", location_name: "Gamma" }, { location_code: "L1", location_name: "Alpha" }]);
    expect((await admin.from("locations").select("location_code").ilike("location_name", "%ta").order("location_code").limit(2)).data).toEqual([{ location_code: "L2" }, { location_code: "L6" }]);
    expect((await admin.from("locations").select("location_code").or('location_code.eq.L1,and(location_name.eq."Delta, East",location_code.not.is.null)').order("location_code")).data).toEqual([{ location_code: "L1" }, { location_code: "L4" }]);
    expect((await admin.from("locations").select("title:location_name").match({ location_code: "L1" })).data).toEqual([{ title: "Alpha" }]);
    expect((await admin.from("locations").select("location_code").not("location_code", "in", "(L1,L2,L3,L4,L5,L6)")).data).toEqual([{ location_code: "L7" }]);
    expect((await admin.from("locations").select("location_code").in("location_code", [])).data).toEqual([]);
  });

  it("counts and pages, never returning more than the row limit", async () => {
    const all = await admin.from("locations").select("*", { count: "exact" });
    expect(all.data).toHaveLength(5);
    expect(all.count).toBe(7);
    const page = await admin.from("locations").select("location_code").order("location_code").range(5, 9);
    expect(page.data).toEqual([{ location_code: "L6" }, { location_code: "L7" }]);
    const head = await admin.from("locations").select("*", { count: "exact", head: true });
    expect(head.count).toBe(7);
  });

  it("answers single() and maybeSingle() like Supabase", async () => {
    expect((await admin.from("locations").select("location_name").eq("location_code", "L1").single()).data).toEqual({ location_name: "Alpha" });
    expect((await admin.from("locations").select("location_name").eq("location_code", "none").single()).error?.code).toBe("PGRST116");
    expect((await admin.from("locations").select("location_name").eq("location_code", "none").maybeSingle()).data).toBeNull();
  });

  it("treats values as values, and unknown names as errors", async () => {
    expect((await admin.from("locations").select("location_code").eq("location_name", "x' OR '1'='1")).data).toEqual([]);
    expect((await admin.from("locations").select('location_code"; drop table public.areas; --')).error).not.toBeNull();
    expect((await admin.from("locations").select("location_code").eq("no_such_column", 1)).error?.code).toBe("42703");
    expect((await admin.from("locations").insert({ location_code: "L9", name: "x", bogus: 1 })).error?.code).toBe("PGRST204");
  });
});

describe("changes", () => {
  it("inserts, updates, upserts and deletes, returning rows when asked", async () => {
    const made = await admin.from("item_master").insert({ item_no: "I1", item_name: "Cement", min_level: 410.5 }).select().single();
    expect(made.error).toBeNull();
    expect(made.data.min_level).toBe(410.5); // a number, as Supabase sends it
    expect(made.data.created_at).toMatch(/\+00:00$/); // UTC, as Supabase sends it

    const changed = await admin.from("item_master").update({ min_level: 420 }).eq("id", made.data.id).select("min_level");
    expect(changed.data).toEqual([{ min_level: 420 }]);

    const upsert = await admin.from("item_master").upsert({ id: made.data.id, item_no: "I1", item_name: "Cement OPC", min_level: 430 }).select("item_name, min_level");
    expect(upsert.data).toEqual([{ item_name: "Cement OPC", min_level: 430 }]);
    expect((await admin.from("item_master").select("id")).data).toHaveLength(1);

    expect((await admin.from("item_master").delete().eq("id", made.data.id)).error).toBeNull();
    expect((await admin.from("item_master").select("id")).data).toEqual([]);
  });

  it("never changes a whole table without a filter", async () => {
    expect((await admin.from("locations").delete()).error?.message).toContain("requires a WHERE clause");
    expect((await admin.from("locations").update({ location_name: "x" })).error?.message).toContain("requires a WHERE clause");
    expect((await admin.from("locations").select("*", { count: "exact", head: true })).count).toBe(7);
  });

  it("undoes a change when single() finds more than one row", async () => {
    const { error } = await admin.from("locations").update({ location_name: "Same" }).in("location_code", ["L1", "L2"]).select().single();
    expect(error?.code).toBe("PGRST116");
    expect((await admin.from("locations").select("location_name").eq("location_name", "Same")).data).toEqual([]);
  });

  it("applies the database's own access rules to each user", async () => {
    const row = { company_name: "Made-up Precast", is_primary: true };
    expect((await other.from("company_settings").insert(row)).error?.code).toBe("42501");
    expect((await admin.from("company_settings").insert(row)).error).toBeNull();
    expect((await other.from("company_settings").select("company_name")).data).toEqual([{ company_name: "Made-up Precast" }]);
    expect((await other.from("company_settings").update({ company_name: "Changed" }).eq("is_primary", true).select()).data).toEqual([]);
    expect((await admin.rpc("has_role", { _user_id: null, _role: "Admin" })).data).toBe(false);
  });
});

describe("related rows", () => {
  beforeAll(async () => {
    await ctx.pool.query(`
      INSERT INTO public.employee_code (emp_code) VALUES ('00001'), ('00002') ON CONFLICT DO NOTHING;
      INSERT INTO public.hr_leave_types (id, code, name) VALUES
        ('11111111-1111-1111-1111-111111111111', 'ZZ1', 'Made-up casual'), ('22222222-2222-2222-2222-222222222222', 'ZZ2', 'Made-up sick');
      INSERT INTO public.hr_leave_requests (employee_id, leave_type_id, start_date, end_date, days, status) VALUES
        ('00001', '11111111-1111-1111-1111-111111111111', '2026-01-05', '2026-01-05', 1, 'pending'),
        ('00002', '22222222-2222-2222-2222-222222222222', '2026-01-06', '2026-01-07', 2, 'pending')`);
  });

  it("returns the parent row under the given name", async () => {
    const { data, error } = await admin.from("hr_leave_requests").select("employee_id, type:hr_leave_types(code, name)").order("employee_id");
    expect(error).toBeNull();
    expect(data.map((r: any) => r.type?.code ?? null)).toEqual(["ZZ1", "ZZ2"]);
  });

  it("filters on it with !inner, in rows and in counts", async () => {
    const query = () => admin.from("hr_leave_requests").select("employee_id, hr_leave_types!inner(code)", { count: "exact" });
    const one = await query().eq("hr_leave_types.code", "ZZ2");
    expect(one.data).toEqual([{ employee_id: "00002", hr_leave_types: { code: "ZZ2" } }]);
    expect(one.count).toBe(1);
    expect((await query()).count).toBe(2);
  });

  it("returns it from a change, and refuses relations it does not know", async () => {
    const { data } = await admin.from("hr_leave_requests").update({ status: "approved" }).eq("employee_id", "00001").select("status, type:hr_leave_types(code)").single();
    expect(data).toEqual({ status: "approved", type: { code: "ZZ1" } });
    expect((await admin.from("hr_leave_requests").select("*, nothing:vme_staff(*)")).error?.code).toBe("PGRST200");
  });
});

describe("payroll and labour billing", () => {
  it("returns child rows as a list, empty when there are none", async () => {
    await ctx.pool.query(`
      INSERT INTO public.work_orders (id, wo_number, wo_type, valid_from, valid_to) VALUES
        ('33333333-3333-3333-3333-333333333333', 'ZZ-WO1', 'subcontractor', '2026-01-01', '2026-12-31'), ('44444444-4444-4444-4444-444444444444', 'ZZ-WO2', 'subcontractor', '2026-01-01', '2026-12-31');
      INSERT INTO public.work_order_lines (wo_id, work_type_name, rate) VALUES
        ('33333333-3333-3333-3333-333333333333', 'Made-up casting', 12.50)`);
    const { data, error } = await admin.from("work_orders").select("wo_number, lines:work_order_lines(work_type_name, rate)").order("wo_number");
    expect(error).toBeNull();
    expect(data).toEqual([
      { wo_number: "ZZ-WO1", lines: [{ work_type_name: "Made-up casting", rate: 12.5 }] },
      { wo_number: "ZZ-WO2", lines: [] },
    ]);
    const inner = await admin.from("work_orders").select("wo_number, work_order_lines!inner(rate)", { count: "exact" });
    expect([inner.count, inner.data.length]).toEqual([1, 1]);
  });

  it("names the changed bill by id only, so the screen can read it under its own rules", async () => {
    const stop = new AbortController();
    const res = await fetch(`${base}/api/db/events`, { headers: { Authorization: `Bearer ${otherToken}` }, signal: stop.signal });
    const reader = res.body!.getReader();
    const next = async () => new TextDecoder().decode((await reader.read()).value);
    expect(await next()).toContain("connected");
    const id = "55555555-5555-5555-5555-555555555555";
    await ctx.pool.query(
      `INSERT INTO public.labour_bills_overall (id, bill_no, bill_date, billing_period_start, billing_period_end, department)
       VALUES ($1, 'ZZ-B1', '2026-01-01', '2026-01-01', '2026-01-31', 'Made up')`, [id]);
    expect(await next()).toBe(`data: labour_bills_overall:INSERT:${id}\n\n`);
    stop.abort();
  });

  it("keeps login and role tables read-only", async () => {
    for (const table of ["user_roles", "user_module_permissions", "labour_billing_login"]) {
      const { error } = await admin.from(table).delete().neq("updated_at", "1900-01-01");
      expect(error?.code, table).toBe("42501");
    }
  });
});

describe("later modules", () => {
  it("nests related rows, and picks a key named after !", async () => {
    const { data, error } = await admin.from("work_orders").select("wo_number, lines:work_order_lines!wo_id(work_type_name, work_orders(wo_number))").eq("wo_number", "ZZ-WO1");
    expect(error).toBeNull();
    expect(data).toEqual([{ wo_number: "ZZ-WO1", lines: [{ work_type_name: "Made-up casting", work_orders: { wo_number: "ZZ-WO1" } }] }]);
  });

  it("finds a view's related table through the column it takes over", async () => {
    const { error } = await admin.from("view_site_daily_reports").select("*, site:site_master(name)");
    expect(error).toBeNull();
  });

  it("lets the service key skip the access rules, from this computer only and only when set", async () => {
    const url = `${base}/api/db/rest/v1/areas?select=*`;
    expect((await fetch(url, { headers: { Authorization: "Bearer " + "k".repeat(40) } })).status).toBe(401); // not configured here
    const env = loadEnv({ DATABASE_URL: ctx.pool.options.connectionString!, NODE_ENV: "test", AUTH_JWT_SECRET: "test-secret-test-secret-test-secret", SERVICE_KEY: "k".repeat(40) });
    const keyed = createApp({ env, pool: ctx.pool, logger: pino({ level: "silent" }) });
    const get = (key: string) => request(keyed).get("/api/db/rest/v1/audit_events?select=id&limit=1").set("Authorization", `Bearer ${key}`);
    expect((await get("k".repeat(40))).status).toBe(200);
    expect((await get("x".repeat(40))).status).toBe(401);
  });

  it("serves the product library route under the rules for logged-out, as the app's own route does", async () => {
    const list = await request(server).get("/api/product-library");
    expect(list.status).toBe(200);
    expect(Array.isArray(list.body)).toBe(true);
    expect((await request(server).post("/api/product-library").send({})).status).toBe(400);
  });

  it("gives a private file only through a link that expires", async () => {
    const bytes = Buffer.from("made-up model");
    expect((await admin.storage.from("ifc-models").upload("ZZ/model.xkt", bytes, { upsert: true })).error).toBeNull();
    expect((await request(server).get("/api/db/storage/v1/object/public/ifc-models/ZZ/model.xkt")).status).toBe(404);
    const { data } = await admin.storage.from("ifc-models").createSignedUrl("ZZ/model.xkt", 60);
    const link = new URL(data.signedUrl);
    expect((await request(server).get(link.pathname + link.search)).status).toBe(200);
    expect((await request(server).get(link.pathname + "?token=1.abc")).status).toBe(400);
    expect((await request(server).get(link.pathname)).status).toBe(400);
  });
});

describe("HR functions and live updates", () => {
  it("does not let the account function reset any password", async () => {
    const before = (await ctx.pool.query("SELECT id, encrypted_password FROM auth.users ORDER BY id")).rows;
    expect((await other.rpc("provision_missing_employee_auth_users")).error).toBeNull();
    expect((await ctx.pool.query("SELECT id, encrypted_password FROM auth.users ORDER BY id")).rows).toEqual(before);
  });

  it("runs the status functions under their own role checks", async () => {
    await ctx.pool.query("INSERT INTO public.vme_staff (emp_id, name, status) VALUES ('00001', 'Made Up', 'Active')");
    const status = async () => (await ctx.pool.query("SELECT status FROM public.vme_staff WHERE emp_id = '00001'")).rows[0].status;
    await other.rpc("sync_workforce_status_batch", { p_staff_inactive: ["00001"] });
    expect(await status()).toBe("Active"); // not HR: the function does nothing
    await admin.rpc("sync_workforce_status_batch", { p_staff_inactive: ["00001"] });
    expect(await status()).toBe("Inactive");
  });

  it("tells a signed-in listener which table changed", async () => {
    const stop = new AbortController();
    const res = await fetch(`${base}/api/db/events`, { headers: { Authorization: `Bearer ${otherToken}` }, signal: stop.signal });
    const reader = res.body!.getReader();
    const next = async () => new TextDecoder().decode((await reader.read()).value);
    expect(await next()).toContain("connected");
    // A change that touches no row says nothing; the next real change is the next message.
    await admin.from("hr_od_requests").update({ status: "pending" }).eq("employee_id", "nobody");
    await admin.from("hr_leave_requests").update({ status: "pending" }).eq("employee_id", "00001");
    expect(await next()).toBe("data: hr_leave_requests\n\n");
    stop.abort();
  });

  it("keeps HR documents under the same path, and never runs an uploaded page", async () => {
    const upload = await other.storage.from("hr-documents").upload("leave-attachments/00001 note.pdf", new File(["%PDF-1.4"], "n.pdf", { type: "application/pdf" }));
    expect(upload.error).toBeNull();
    const pdf = await fetch(other.storage.from("hr-documents").getPublicUrl("leave-attachments/00001 note.pdf").data.publicUrl);
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    await other.storage.from("hr-documents").upload("documents/x.html", new File(["<script>1</script>"], "x.html"));
    const html = await fetch(other.storage.from("hr-documents").getPublicUrl("documents/x.html").data.publicUrl);
    expect(html.headers.get("content-disposition")).toBe("attachment");
    expect(html.headers.get("content-type")).toBe("application/octet-stream");
  });
});

describe("files", () => {
  const png = Buffer.from("89504e470d0a1a0a", "hex");

  it("lets only an Admin upload, and serves the file publicly", async () => {
    const file = () => new File([png], "logo.png", { type: "image/png" });
    expect((await other.storage.from("company-assets").upload("logo/a.png", file())).error).not.toBeNull();
    expect((await admin.storage.from("company-assets").upload("logo/a.png", file(), { contentType: "image/png" })).error).toBeNull();
    const { data } = admin.storage.from("company-assets").getPublicUrl("logo/a.png");
    const got = await fetch(data.publicUrl);
    expect(got.status).toBe(200);
    expect(Buffer.from(await got.arrayBuffer())).toEqual(png);
    expect((await admin.storage.from("company-assets").upload("logo/a.png", file())).error).not.toBeNull(); // no silent overwrite
  });

  it("refuses other buckets, other types and paths that leave the folder", async () => {
    const send = (url: string) => request(server).post(url).set("Authorization", `Bearer ${adminToken}`).set("Content-Type", "image/png").send(png);
    expect((await send("/api/db/storage/v1/object/documents/a.png")).status).toBe(404); // no such bucket on Supabase either
    const asClerk = request(server).post("/api/db/storage/v1/object/element-drawings/a.png").set("Authorization", `Bearer ${otherToken}`).set("Content-Type", "image/png");
    expect((await asClerk.send(png)).status).toBe(403); // engineering roles only, as on Supabase
    expect((await send("/api/db/storage/v1/object/company-assets/a.html")).status).toBe(404);
    expect((await send("/api/db/storage/v1/object/company-assets/..%2F..%2Fa.png")).status).toBe(404);
    expect((await request(server).get("/api/db/storage/v1/object/public/company-assets/%2e%2e/x.png")).status).toBe(404);
  });

  it("never hands the browser a Supabase file link, and keeps the stored value", async () => {
    const stored = "https://abcdefgh.supabase.co/storage/v1/object/public/company-assets/logo/old.png";
    await ctx.pool.query("UPDATE public.company_settings SET logo_url = $1", [stored]);
    const shown = (await admin.from("company_settings").select("logo_url").single()).data.logo_url;
    expect(shown).toBe(`${base}/api/db/files/legacy/abcdefgh.supabase.co/company-assets/logo/old.png`);
    await admin.from("company_settings").update({ logo_url: shown }).eq("is_primary", true);
    expect((await ctx.pool.query("SELECT logo_url FROM public.company_settings")).rows[0].logo_url).toBe(stored);
  });
});
