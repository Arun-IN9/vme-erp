import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPool, isDbUnavailableError, withTransaction, type Pool } from "../config/db.js";
import { runMigrations } from "../db/migrate.js";
import { createTestDatabase, type TestDatabase } from "./helpers/db.js";

const USER = {
  id: "11111111-2222-3333-4444-555555555555",
  email: "00123@employee.precast.erp",
  user_metadata: { emp_code: "00123" },
};

describe("withTransaction + Supabase claims", () => {
  let db: TestDatabase;
  let pool: Pool;

  beforeAll(async () => {
    db = await createTestDatabase("vme_db");
    await runMigrations({ connectionString: db.url });
    // One connection: proves claims do not leak to the next transaction on it.
    pool = createPool({ DATABASE_URL: db.url, DB_POOL_MAX: 1, DB_STATEMENT_TIMEOUT_MS: 5000 });
    await pool.query("CREATE TABLE public.t (id int PRIMARY KEY, who uuid DEFAULT auth.uid())");
  });
  afterAll(async () => {
    await pool.end();
    await db.drop();
  });

  it("auth.uid(), auth.email(), auth.role() and auth.jwt() see the request user", async () => {
    const row = await withTransaction(pool, USER, async (c) =>
      (await c.query("SELECT auth.uid() AS uid, auth.email() AS email, auth.role() AS role, auth.jwt() ->> 'email' AS jwt_email, auth.jwt() -> 'user_metadata' ->> 'emp_code' AS emp")).rows[0],
    );
    expect(row).toEqual({
      uid: USER.id,
      email: USER.email,
      role: "authenticated",
      jwt_email: USER.email,
      emp: "00123",
    });
  });

  it("DEFAULT auth.uid() columns are stamped with the request user", async () => {
    await withTransaction(pool, USER, (c) => c.query("INSERT INTO public.t (id) VALUES (1)"));
    const { rows } = await pool.query("SELECT who FROM public.t WHERE id = 1");
    expect(rows[0].who).toBe(USER.id);
  });

  it("claims are gone after the transaction, on the same pooled connection", async () => {
    await withTransaction(pool, USER, async () => undefined);
    const { rows } = await pool.query("SELECT auth.uid() AS uid, auth.jwt() AS jwt");
    expect(rows[0]).toEqual({ uid: null, jwt: null });
  });

  it("rolls back on error and the connection stays usable", async () => {
    await expect(
      withTransaction(pool, USER, async (c) => {
        await c.query("INSERT INTO public.t (id) VALUES (2)");
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM public.t WHERE id = 2");
    expect(rows[0].n).toBe(0);
  });

  it("without a user, auth.uid() is NULL", async () => {
    const row = await withTransaction(pool, null, async (c) => (await c.query("SELECT auth.uid() AS uid")).rows[0]);
    expect(row.uid).toBeNull();
  });

  it("returns timestamps as strings, like PostgREST", async () => {
    const { rows } = await pool.query("SELECT '2026-12-22'::date AS d, '2026-12-22 10:00+05:30'::timestamptz AS ts");
    expect(typeof rows[0].d).toBe("string");
    expect(typeof rows[0].ts).toBe("string");
  });
});

describe("isDbUnavailableError", () => {
  it("classifies outages vs query errors", () => {
    expect(isDbUnavailableError({ code: "ECONNREFUSED" })).toBe(true);
    expect(isDbUnavailableError({ code: "57P03" })).toBe(true);
    expect(isDbUnavailableError({ code: "53300" })).toBe(true);
    expect(isDbUnavailableError({ errors: [{ code: "ECONNREFUSED" }] })).toBe(true);
    expect(isDbUnavailableError(new Error("timeout exceeded when trying to connect"))).toBe(true);
    expect(isDbUnavailableError({ code: "23505" })).toBe(false); // unique violation = user error
    expect(isDbUnavailableError({ code: "42P01" })).toBe(false); // undefined table = bug
    expect(isDbUnavailableError(null)).toBe(false);
  });
});
