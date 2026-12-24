import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_MIGRATIONS_DIR, migrationStatus, runMigrations } from "../db/migrate.js";
import { createTestDatabase, type TestDatabase } from "./helpers/db.js";

async function q(url: string, sql: string) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    return (await c.query(sql)).rows;
  } finally {
    await c.end();
  }
}

describe("migration runner (scratch folder)", () => {
  let db: TestDatabase;
  let dir: string;

  beforeEach(async () => {
    db = await createTestDatabase("vme_mig");
    dir = await mkdtemp(path.join(tmpdir(), "vme-mig-"));
  });
  afterEach(async () => {
    await db.drop();
    await rm(dir, { recursive: true, force: true });
  });

  it("applies files in name order, once, and records checksums", async () => {
    await writeFile(path.join(dir, "0002_b.sql"), "INSERT INTO t VALUES (2);");
    await writeFile(path.join(dir, "0001_a.sql"), "CREATE TABLE t (n int); INSERT INTO t VALUES (1);");
    expect(await runMigrations({ connectionString: db.url, dir })).toEqual(["0001_a.sql", "0002_b.sql"]);
    expect(await runMigrations({ connectionString: db.url, dir })).toEqual([]);
    expect(await q(db.url, "SELECT n FROM t ORDER BY n")).toEqual([{ n: 1 }, { n: 2 }]);
    const ledger = await q(db.url, "SELECT filename, length(checksum) AS len FROM erp_support.schema_migrations ORDER BY 1");
    expect(ledger).toEqual([
      { filename: "0001_a.sql", len: 64 },
      { filename: "0002_b.sql", len: 64 },
    ]);
  });

  it("rolls back a failing file completely and does not record it", async () => {
    await writeFile(path.join(dir, "0001_ok.sql"), "CREATE TABLE ok (n int);");
    await writeFile(path.join(dir, "0002_bad.sql"), "CREATE TABLE half (n int); SELECT no_such_function();");
    await expect(runMigrations({ connectionString: db.url, dir })).rejects.toThrow(/0002_bad\.sql failed/);
    expect(await q(db.url, "SELECT to_regclass('public.half') AS t")).toEqual([{ t: null }]);
    const status = await migrationStatus({ connectionString: db.url, dir });
    expect(status.map((s) => [s.name, s.state])).toEqual([
      ["0001_ok.sql", "applied"],
      ["0002_bad.sql", "pending"],
    ]);
  });

  it("stops when an applied file was edited", async () => {
    await writeFile(path.join(dir, "0001_a.sql"), "CREATE TABLE a (n int);");
    await runMigrations({ connectionString: db.url, dir });
    await writeFile(path.join(dir, "0001_a.sql"), "CREATE TABLE a (n bigint);");
    await expect(runMigrations({ connectionString: db.url, dir })).rejects.toThrow(/edited after being applied/);
    const status = await migrationStatus({ connectionString: db.url, dir });
    expect(status[0]!.state).toBe("changed");
  });

  it("refuses psql meta-commands", async () => {
    await writeFile(path.join(dir, "0001_dump.sql"), "\\restrict x\nCREATE TABLE a (n int);\n");
    await expect(runMigrations({ connectionString: db.url, dir })).rejects.toThrow(/prepare-schema-dump/);
  });

  it("does not let one file's session settings leak into the next", async () => {
    // pg_dump output does exactly this:
    await writeFile(path.join(dir, "0001_a.sql"), "SELECT pg_catalog.set_config('search_path', '', false);");
    // Unqualified name: fails if search_path is still ''.
    await writeFile(path.join(dir, "0002_b.sql"), "CREATE TABLE unqualified (n int);");
    await expect(runMigrations({ connectionString: db.url, dir })).resolves.toEqual(["0001_a.sql", "0002_b.sql"]);
  });

  it("dry run applies nothing", async () => {
    await writeFile(path.join(dir, "0001_a.sql"), "CREATE TABLE a (n int);");
    expect(await runMigrations({ connectionString: db.url, dir, dryRun: true })).toEqual(["0001_a.sql"]);
    expect(await q(db.url, "SELECT to_regclass('public.a') AS t")).toEqual([{ t: null }]);
  });
});

describe("project migrations (db/migrations)", () => {
  let db: TestDatabase;
  beforeAll(async () => {
    db = await createTestDatabase("vme_mig_repo");
  });
  afterAll(async () => {
    await db.drop();
  });

  it("apply cleanly twice and create the compatibility layer", async () => {
    const first = await runMigrations({ connectionString: db.url, dir: DEFAULT_MIGRATIONS_DIR });
    expect(first).toContain("0000_supabase_compat.sql");
    expect(await runMigrations({ connectionString: db.url, dir: DEFAULT_MIGRATIONS_DIR })).toEqual([]);

    const roles = await q(db.url, "SELECT rolname, rolcanlogin FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') ORDER BY 1");
    expect(roles).toEqual([
      { rolname: "anon", rolcanlogin: false },
      { rolname: "authenticated", rolcanlogin: false },
      { rolname: "service_role", rolcanlogin: false },
    ]);
    const objects = await q(
      db.url,
      `SELECT to_regclass('auth.users')::text AS users, to_regclass('auth.identities')::text AS identities,
              to_regclass('erp_support.sync_outbox')::text AS outbox,
              to_regclass('erp_support.auth_refresh_tokens')::text AS tokens,
              (SELECT count(*)::int FROM pg_extension WHERE extname IN ('pgcrypto','uuid-ossp')
                 AND extnamespace = 'extensions'::regnamespace) AS ext,
              extensions.crypt('x', extensions.gen_salt('bf')) LIKE '$2a$%' AS bcrypt,
              (SELECT count(*)::int FROM pg_publication WHERE pubname = 'supabase_realtime') AS pub`,
    );
    expect(objects).toEqual([
      {
        users: "auth.users",
        identities: "auth.identities",
        outbox: "erp_support.sync_outbox",
        tokens: "erp_support.auth_refresh_tokens",
        ext: 2,
        bcrypt: true,
        pub: 1,
      },
    ]);
  });

  it("creates the public schema (0001) and the later additions", async () => {
    const rows = await q(
      db.url,
      `SELECT to_regclass('public.project_elements') IS NOT NULL AS live_table,
              to_regclass('public.post_production_expenses') IS NOT NULL AS section_c,
              to_regclass('erp_support.auth_events') IS NOT NULL AS auth_events`,
    );
    expect(rows).toEqual([{ live_table: true, section_c: true, auth_events: true }]);
  });
});
