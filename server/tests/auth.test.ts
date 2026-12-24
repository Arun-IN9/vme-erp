import type { Express } from "express";
import { pino } from "pino";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { createPool, type Pool } from "../config/db.js";
import { loadEnv } from "../config/env.js";
import { hashPassword } from "../services/passwords.js";
import { addLabourLogin, addStaff, addUser, bearer, cookieOf, newIp, signIn, startAuthApp } from "./helpers/auth.js";

let app: Express;
let pool: Pool;
let stop: () => Promise<void>;
let reactivationCase = 0;

beforeAll(async () => {
  ({ app, pool, stop } = await startAuthApp("vme_auth"));
  await addUser(pool, "Boss@Example.com", "boss-pass", "Admin", { username: "Boss" });
  await addUser(pool, "ravi@portal.precast.erp", "ravi-pass", "Accounts");
  await addUser(pool, "norole@example.com", "norole-pass", undefined, { role: "Admin" });
  await addUser(pool, "admin@precast.erp", "Precast@2026", "Admin");
  await addLabourLogin(pool, 1, "Wall Panel", "wall-pass");
  await addStaff(pool, "00012", await hashPassword("emp-pass"));
  await addUser(pool, "00012@employee.precast.erp", "00012#SecureEmployee2026!", "Employee");
});
afterAll(async () => stop());

describe("login kinds", () => {
  it("email, in any letter case", async () => {
    const res = await signIn(app, "BOSS@example.com", "boss-pass");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ kind: "email", user: { role: "Admin", employeeCode: null, labour: null, modules: null } });
    expect(JSON.stringify(res.body)).not.toMatch(/\$2[aby]\$|password/i);
  });

  it("username", async () => {
    const res = await signIn(app, "Ravi", "ravi-pass");
    expect(res.body).toMatchObject({ kind: "portal", user: { role: "Accounts" } });
  });

  it("labour billing department", async () => {
    const res = await signIn(app, " wall panel ", "wall-pass");
    expect(res.body).toMatchObject({ kind: "labour", user: { role: null, labour: { sNo: 1, department: "Wall Panel" } } });
    const again = await signIn(app, "Wall Panel", "wall-pass");
    expect(again.body.user.id).toBe(res.body.user.id);
  });

  it.each(["00012", "12", "012", "12@anything.com", "00012@employee.precast.erp"])("employee code typed as %s", async (typed) => {
    const res = await signIn(app, typed, "emp-pass");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ kind: "employee", employeeKind: "staff", user: { role: "Employee", employeeCode: "00012" } });
  });

  it("an employee's first login creates the account with the Employee role", async () => {
    await addStaff(pool, "00077", await hashPassword("new-pass"));
    const res = await signIn(app, "77", "new-pass");
    expect(res.body.user).toMatchObject({ email: "00077@employee.precast.erp", role: "Employee" });
    const { rows } = await pool.query("SELECT encrypted_password FROM auth.users WHERE id = $1", [res.body.user.id]);
    expect(rows).toEqual([{ encrypted_password: null }]);
  });
});

describe("refused logins", () => {
  it.each([
    ["wrong password", "boss@example.com", "nope"],
    ["unknown name", "nobody", "nope"],
    ["unknown code", "99999", "nope"],
    ["demo login by email", "admin@precast.erp", "Precast@2026"],
    ["demo login by name", "admin", "Precast@2026"],
    ["password worked out from the employee code", "00012@employee.precast.erp", "00012#SecureEmployee2026!"],
    ["password worked out from the department", "wall_panel@labour.precast.erp", "wall_panel#LabourBilling2026!"],
    ["SQL in the name", "' OR 1=1 --", "x"],
  ])("%s gives the same 401", async (_name, login, password) => {
    const res = await signIn(app, login, password);
    expect(res.status).toBe(401);
    expect(res.body.error).toMatchObject({ code: "INVALID_CREDENTIALS", message: "Invalid username, employee code or password." });
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("empty fields give 400", async () => {
    expect((await signIn(app, "", "")).status).toBe(400);
  });

  it("a role written only in user metadata is not trusted", async () => {
    const res = await signIn(app, "norole@example.com", "norole-pass");
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("NO_ROLE");
  });

  it("inactive employees are refused, but only after the right password", async () => {
    await addStaff(pool, "00020", await hashPassword("gone-pass"), "Inactive");
    expect((await signIn(app, "20", "wrong")).status).toBe(401);
    const res = await signIn(app, "20", "gone-pass");
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("EMPLOYEE_INACTIVE");
  });

  it.each([
    ["Inactive", "approved", 12, null, 200],
    ["Active", "rejected", 12, null, 403],
    ["Active", "pending", 12, null, 403],
    ["Active", "pending", 4, null, 200],
    ["Active", "pending", 4, "Manually deactivated", 403],
  ])("HR status %s with a reactivation request %s (%s days, note %s) gives %s", async (hrStatus, status, days, notes, expected) => {
    const code = String(200 + ++reactivationCase);
    await addStaff(pool, code, await hashPassword("back-pass"), hrStatus);
    await pool.query(
      `INSERT INTO public.hr_reactivation_requests (emp_code, emp_name, days_inactive, rejoined_punch_time, status, notes)
       VALUES ($1, 'x', $2, now(), $3, $4)`,
      [code, days, status, notes],
    );
    expect((await signIn(app, code, "back-pass")).status).toBe(expected);
  });

  it("a database outage is 503, not 'wrong password'", async () => {
    const env = loadEnv({ DATABASE_URL: "postgres://x:y@127.0.0.1:1/none", NODE_ENV: "test" });
    const down = createPool(env);
    try {
      const res = await signIn(createApp({ env, pool: down, logger: pino({ level: "silent" }) }), "boss@example.com", "boss-pass");
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe("SERVICE_UNAVAILABLE");
    } finally {
      await down.end();
    }
  });
});

describe("attempt limit", () => {
  it("stops after 8 failures, for every way to type the code, even when sent at once", async () => {
    await addStaff(pool, "00030", await hashPassword("right-pass"));
    const ip = newIp();
    const tries = await Promise.all(Array.from({ length: 14 }, (_, i) => signIn(app, i % 2 ? "30" : "00030", "bad", ip)));
    const count = (s: number) => tries.filter((r) => r.status === s).length;
    expect(count(401)).toBeLessThanOrEqual(8);
    expect(count(401) + count(429)).toBe(14);
    // Some of the 14 were stopped before their password was checked; use up what is left.
    let guesses = count(401);
    while ((await signIn(app, "30", "bad", ip)).status === 401) guesses++;
    expect(guesses).toBe(8);
    const blocked = await signIn(app, "030", "right-pass", ip);
    expect(blocked.status).toBe(429);
    expect(blocked.headers["retry-after"]).toBe("900");
    expect((await signIn(app, "30", "right-pass")).status).toBe(200); // another computer still works
    await pool.query("UPDATE erp_support.login_attempts SET attempted_at = now() - interval '16 minutes' WHERE identifier = '30'");
    expect((await signIn(app, "30", "right-pass", ip)).status).toBe(200);
  });

  it("a good login resets the count, and no password is stored", async () => {
    const ip = newIp();
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 7; i++) expect((await signIn(app, "ravi", "guess-me", ip)).status).toBe(401);
      expect((await signIn(app, "ravi", "ravi-pass", ip)).status).toBe(200);
    }
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM erp_support.login_attempts a WHERE a::text LIKE '%guess-me%'");
    expect(rows).toEqual([{ n: 0 }]);
  });
});

describe("sessions", () => {
  const refresh = (cookie: string) => request(app).post("/api/auth/refresh").set("Cookie", cookie);
  const me = (res: request.Response) => request(app).get("/api/auth/me").set(bearer(res));

  it("sets a protected cookie and stores only a hash of it", async () => {
    const res = await signIn(app, "ravi", "ravi-pass");
    expect(res.headers["set-cookie"]![0]).toMatch(/HttpOnly.*SameSite=Strict/i);
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM erp_support.auth_refresh_tokens WHERE token_hash = $1", [
      cookieOf(res).split("=")[1],
    ]);
    expect(rows).toEqual([{ n: 0 }]);
    expect((await me(res)).body.user.email).toBe("ravi@portal.precast.erp");
  });

  it("no token, a broken token and a token signed elsewhere are 401", async () => {
    expect((await request(app).get("/api/auth/me")).status).toBe(401);
    const res = await signIn(app, "ravi", "ravi-pass");
    const [h, , s] = res.body.accessToken.split(".");
    const forged = Buffer.from(JSON.stringify({ sub: res.body.user.id, sid: "x", iss: "vme-erp-api", exp: 9e9 })).toString("base64url");
    for (const t of ["abc", `${h}.${forged}.${s}`, `${Buffer.from('{"alg":"none"}').toString("base64url")}.${forged}.`]) {
      expect((await request(app).get("/api/auth/me").set("Authorization", `Bearer ${t}`)).status).toBe(401);
    }
  });

  it("refresh gives a new token; a stolen old one ends the whole session", async () => {
    const first = await signIn(app, "ravi", "ravi-pass");
    const second = await refresh(cookieOf(first));
    expect(second.status).toBe(200);
    expect(cookieOf(second)).not.toBe(cookieOf(first));
    await pool.query("UPDATE erp_support.auth_refresh_tokens SET revoked_at = now() - interval '1 minute' WHERE revoked_at IS NOT NULL");
    expect((await refresh(cookieOf(first))).status).toBe(401);
    expect((await refresh(cookieOf(second))).status).toBe(401);
    expect((await me(second)).status).toBe(401);
  });

  it("two tabs refreshing at the same moment both stay signed in", async () => {
    const first = await signIn(app, "ravi", "ravi-pass");
    const both = await Promise.all([refresh(cookieOf(first)), refresh(cookieOf(first))]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    for (const r of both) expect((await refresh(cookieOf(r))).status).toBe(200);
  });

  it("logout works at once, also for the token still in use and right after a refresh", async () => {
    const first = await signIn(app, "ravi", "ravi-pass");
    const second = await refresh(cookieOf(first));
    expect((await request(app).post("/api/auth/logout").set("Cookie", cookieOf(second))).status).toBe(204);
    expect((await me(second)).status).toBe(401);
    expect((await refresh(cookieOf(first))).status).toBe(401); // inside the grace time
  });

  it("an employee made inactive loses the session at the next refresh", async () => {
    await addStaff(pool, "00040", await hashPassword("forty-pass"));
    const res = await signIn(app, "40", "forty-pass");
    await pool.query("UPDATE public.vme_staff SET status = 'Inactive' WHERE emp_id = '00040'");
    const after = await refresh(cookieOf(res));
    expect(after.status).toBe(401);
    expect(after.headers["set-cookie"]![0]).toMatch(/vme_refresh=;/);
  });

  it("a deleted labour billing login ends its session", async () => {
    await addLabourLogin(pool, 9, "Temp Dept", "temp-pass");
    const res = await signIn(app, "Temp Dept", "temp-pass");
    await pool.query("DELETE FROM public.labour_billing_login WHERE s_no = 9");
    expect((await me(res)).status).toBe(401);
  });
});

describe("passwords", () => {
  const change = (res: request.Response, currentPassword: string, newPassword: string) =>
    request(app).post("/api/auth/change-password").set(bearer(res)).send({ currentPassword, newPassword });
  const stored = async (code: string) => (await pool.query("SELECT password FROM public.vme_staff WHERE emp_id = $1", [code])).rows[0].password as string;

  it("old plain text becomes bcrypt at login and keeps working", async () => {
    await addStaff(pool, "00050", "00050");
    expect((await signIn(app, "50", "50")).status).toBe(401);
    expect(await stored("00050")).toBe("00050");
    const res = await signIn(app, "50", "00050");
    expect(res.status).toBe(200);
    expect(await stored("00050")).toMatch(/^\$2[ab]\$10\$/);
    expect((await signIn(app, "50", "00050")).status).toBe(200);
    expect((await request(app).get("/api/auth/password-status").set(bearer(res))).body).toEqual({ isDefault: true });
  });

  it("$2b$ hashes written by the browser work", async () => {
    await addStaff(pool, "00051", (await hashPassword("b-pass")).replace(/^\$2.\$/, "$2b$"));
    expect((await signIn(app, "51", "b-pass")).status).toBe(200);
  });

  it("an employee changes the HR password; other sessions end, this one stays", async () => {
    await addStaff(pool, "00052", await hashPassword("first-pass"));
    const other = await signIn(app, "52", "first-pass");
    const mine = await signIn(app, "52", "first-pass");
    expect((await change(mine, "wrong", "second-pass")).body.error.code).toBe("WRONG_CURRENT_PASSWORD");
    expect((await change(mine, "first-pass", "abc")).status).toBe(400);
    expect((await change(mine, "first-pass", "second-pass")).status).toBe(204);
    expect((await request(app).get("/api/auth/me").set(bearer(mine))).status).toBe(200);
    expect((await request(app).get("/api/auth/me").set(bearer(other))).status).toBe(401);
    expect((await signIn(app, "52", "first-pass")).status).toBe(401);
    expect((await signIn(app, "52", "second-pass")).status).toBe(200);
  });

  it("a portal user changes the login password", async () => {
    await addUser(pool, "meena@example.com", "old-pass", "Sales");
    const res = await signIn(app, "meena@example.com", "old-pass");
    expect((await change(res, "old-pass", "new-pass")).status).toBe(204);
    expect((await signIn(app, "meena@example.com", "new-pass")).status).toBe(200);
  });

  it("labour billing logins cannot change their shared password", async () => {
    expect((await change(await signIn(app, "Wall Panel", "wall-pass"), "wall-pass", "other-pass")).status).toBe(403);
  });
});
