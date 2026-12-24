import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "../config/db.js";
import { hashPassword } from "../services/passwords.js";
import { addLabourLogin, addStaff, addUser, bearer, signIn, startAuthApp } from "./helpers/auth.js";

let app: Express;
let pool: Pool;
let stop: () => Promise<void>;
let admin: { Authorization: string };
let adminId: string;

beforeAll(async () => {
  ({ app, pool, stop } = await startAuthApp("vme_admin"));
  adminId = await addUser(pool, "boss@example.com", "boss-pass", "Admin");
  await addUser(pool, "hr@example.com", "hr-pass", "HR Admin");
  await addUser(pool, "manager@example.com", "manager-pass", "Management");
  await addLabourLogin(pool, 1, "Wall Panel", "wall-pass");
  await addStaff(pool, "00012", await hashPassword("emp-pass"));
  admin = bearer(await signIn(app, "boss@example.com", "boss-pass"));
});
afterAll(async () => stop());

type Method = "get" | "post" | "put" | "delete";
const call = (method: Method, path: string, auth = admin) => request(app)[method](`/api/admin${path}`).set(auth);
const lastEvent = async () =>
  (await pool.query("SELECT action, target, actor_id, details FROM erp_support.auth_events ORDER BY id DESC LIMIT 1")).rows[0];

const ID = "00000000-0000-4000-8000-000000000001";
const ENDPOINTS: [Method, string][] = [
  ["get", "/users"], ["post", "/users"], ["put", `/users/${ID}/role`], ["post", `/users/${ID}/password`], ["delete", `/users/${ID}`],
  ["get", "/employee-logins"], ["post", "/employees/00012/password"], ["delete", "/employees/00012/login"],
  ["get", "/labour-logins"], ["post", "/labour-logins"], ["post", "/labour-logins/1/password"], ["delete", "/labour-logins/1"],
  ["get", "/permissions"], ["put", "/permissions"],
];

describe("access", () => {
  it("every endpoint is 401 without a login and 403 for anyone who is not Admin", async () => {
    const others = [
      await signIn(app, "hr@example.com", "hr-pass"),
      await signIn(app, "manager@example.com", "manager-pass"),
      await signIn(app, "12", "emp-pass"),
      await signIn(app, "Wall Panel", "wall-pass"),
    ].map(bearer);
    for (const [method, path] of ENDPOINTS) {
      expect((await request(app)[method](`/api/admin${path}`)).status, `${method} ${path}`).toBe(401);
      for (const auth of others) expect((await call(method, path, auth)).status, `${method} ${path}`).toBe(403);
    }
  });

  it("losing the Admin role works at once, without a new login", async () => {
    const id = await addUser(pool, "second@example.com", "second-pass", "Admin");
    const second = bearer(await signIn(app, "second@example.com", "second-pass"));
    expect((await call("get", "/users", second)).status).toBe(200);
    expect((await call("put", `/users/${id}/role`).send({ role: "Sales" })).status).toBe(204);
    expect((await call("get", "/users", second)).status).toBe(403);
  });
});

describe("portal users", () => {
  it("create, list, sign in, reset password, delete; each one logged without the password", async () => {
    const created = await call("post", "/users").send({ login: "Kumar", name: "Kumar S", password: "kumar-pass", role: "Store Team" });
    expect(created.status).toBe(201);
    expect(await lastEvent()).toMatchObject({ action: "create_user", target: "kumar@portal.precast.erp", actor_id: adminId });

    const list = (await call("get", "/users")).body.users;
    expect(list.find((u: { id: string }) => u.id === created.body.id)).toMatchObject({ username: "Kumar S", roles: ["Store Team"], blocked: false });
    expect(JSON.stringify(list)).not.toMatch(/\$2[ab]\$/);

    const session = await signIn(app, "kumar", "kumar-pass");
    expect(session.body.user.role).toBe("Store Team");
    expect((await call("post", `/users/${created.body.id}/password`).send({ newPassword: "fresh-pass" })).status).toBe(204);
    expect((await request(app).get("/api/auth/me").set(bearer(session))).status).toBe(401);
    expect((await signIn(app, "kumar", "fresh-pass")).status).toBe(200);

    expect((await call("delete", `/users/${created.body.id}`)).status).toBe(204);
    expect((await signIn(app, "kumar", "fresh-pass")).status).toBe(401);
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM erp_support.auth_events e WHERE e::text ~ 'kumar-pass|fresh-pass|[$]2[ab][$]'");
    expect(rows).toEqual([{ n: 0 }]);
  });

  it("refuses duplicates, demo names, reserved domains, unknown roles and short passwords", async () => {
    const ok = { login: "x", name: "X", password: "long-enough", role: "Sales" };
    const status = async (change: object) => (await call("post", "/users").send({ ...ok, ...change })).status;
    expect(await status({ login: "BOSS@example.com" })).toBe(409);
    expect(await status({ login: "admin@precast.erp" })).toBe(400);
    expect(await status({ login: "5@employee.precast.erp" })).toBe(400);
    expect(await status({ login: "two words" })).toBe(400);
    expect(await status({ role: "Root" })).toBe(400);
    expect(await status({ password: "abc" })).toBe(400);
  });

  it("an Admin cannot delete the own account or change the own role", async () => {
    expect((await call("delete", `/users/${adminId}`)).status).toBe(400);
    expect((await call("put", `/users/${adminId}/role`).send({ role: "Sales" })).status).toBe(400);
  });

  it("a login that saved records point to is kept, with a clear message", async () => {
    const id = await addUser(pool, "books@example.com", "books-pass", "Accounts");
    await pool.query(
      "INSERT INTO public.hr_missing_punch_requests (employee_id, request_date, reason, approved_by) VALUES ('00012', '2026-04-01', 'x', $1)",
      [id],
    );
    const res = await call("delete", `/users/${id}`);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/saved records/);
    expect((await signIn(app, "books@example.com", "books-pass")).status).toBe(200);
  });

  it("unknown and malformed ids", async () => {
    expect((await call("delete", `/users/${ID}`)).status).toBe(404);
    expect((await call("delete", "/users/abc")).status).toBe(400);
  });
});

describe("employees", () => {
  it("lists HR records without passwords", async () => {
    const { body } = await call("get", "/employee-logins");
    expect(body.employees.find((e: { emp_code: string }) => e.emp_code === "00012")).toMatchObject({ has_password: true, source_table: "vme_staff" });
    expect(JSON.stringify(body)).not.toMatch(/\$2[ab]\$/);
  });

  it("reset, then delete the login; the HR record stays and open sessions end", async () => {
    await addStaff(pool, "00060", await hashPassword("sixty-pass"));
    expect((await call("post", "/employees/60/password").send({ newPassword: "sixty-new" })).status).toBe(204);
    const session = await signIn(app, "60", "sixty-new");
    expect(session.status).toBe(200);
    expect((await call("delete", "/employees/60/login")).status).toBe(204);
    expect((await request(app).get("/api/auth/me").set(bearer(session))).status).toBe(401);
    expect((await signIn(app, "60", "sixty-new")).status).toBe(401);
    expect((await pool.query("SELECT password FROM public.vme_staff WHERE emp_id = '00060'")).rows).toEqual([{ password: null }]);
    expect((await call("post", "/employees/99999/password").send({ newPassword: "whatever" })).status).toBe(404);
  });
});

describe("labour billing logins", () => {
  it("create, reset, delete", async () => {
    expect((await call("post", "/labour-logins").send({ username: "wall-panel", password: "abcdef" })).status).toBe(409);
    const made = await call("post", "/labour-logins").send({ username: "Store", password: "store-pass" });
    expect(made.status).toBe(201);
    const session = await signIn(app, "store", "store-pass");
    expect(session.body.user.labour.department).toBe("Store");
    expect((await call("post", `/labour-logins/${made.body.s_no}/password`).send({ newPassword: "store-new" })).status).toBe(204);
    expect((await request(app).get("/api/auth/me").set(bearer(session))).status).toBe(401);
    expect((await signIn(app, "store", "store-new")).status).toBe(200);
    expect((await call("delete", `/labour-logins/${made.body.s_no}`)).status).toBe(204);
    expect((await signIn(app, "store", "store-new")).status).toBe(401);
  });
});

describe("roles and module permissions", () => {
  it("personal module list: set, used by the login, reset by a role change", async () => {
    await addStaff(pool, "00070", await hashPassword("seventy-pass"));
    const session = await signIn(app, "70", "seventy-pass");
    const id = session.body.user.id;
    const modules = async () => (await request(app).get("/api/auth/me").set(bearer(session))).body.user.modules;
    expect(await modules()).toBeNull();

    // Another employee's code sent along is ignored: the login decides.
    expect((await call("put", "/permissions").send({ userId: id, empCode: "00012", modules: ["qc", "dispatch", "qc"] })).status).toBe(204);
    expect(await modules()).toEqual(["dispatch", "qc"]);
    expect((await pool.query("SELECT DISTINCT emp_code FROM public.user_module_permissions")).rows).toEqual([{ emp_code: "00070" }]);
    expect((await call("put", "/permissions").send({ userId: id, modules: ["qc", "yard"] })).status).toBe(204);
    expect(await lastEvent()).toMatchObject({ action: "set_module_permissions", details: { added: ["yard"], removed: ["dispatch"] } });

    expect((await call("put", `/users/${id}/role`).send({ role: "QC Team" })).status).toBe(204);
    expect(await modules()).toBeNull();
    expect(await lastEvent()).toMatchObject({ action: "change_role", details: { from: ["Employee"], to: "QC Team", modulePermissionsCleared: 2 } });
  });

  it("null clears the list; bad input is refused", async () => {
    const id = await addUser(pool, "perm@example.com", "perm-pass", "Sales");
    await call("put", "/permissions").send({ userId: id, empCode: "perm", modules: ["qc"] });
    expect((await signIn(app, "perm@example.com", "perm-pass")).body.user.modules).toEqual(["qc"]);
    expect((await call("put", "/permissions").send({ userId: id, modules: null })).status).toBe(204);
    expect((await signIn(app, "perm@example.com", "perm-pass")).body.user.modules).toBeNull();
    expect((await call("put", "/permissions").send({ modules: ["qc"] })).status).toBe(400);
    expect((await call("put", "/permissions").send({ userId: id, modules: ["a b;"] })).status).toBe(400);
  });
});
