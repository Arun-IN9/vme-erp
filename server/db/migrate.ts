/**
 * SQL migration runner.
 *
 *   npm run migrate             apply every pending file in db/migrations (name order)
 *   npm run migrate:status      list applied / pending files, apply nothing
 *   npm run migrate -- --dry-run
 *   npm run migrate -- --dir <folder>   (use another migrations folder, e.g. a rehearsal)
 *
 * Rules:
 *  - Each file runs in its own transaction (unless its first line is
 *    `-- migrate:no-transaction`) and is recorded in
 *    erp_support.schema_migrations with a SHA-256 checksum.
 *  - An applied file must never change: a checksum mismatch stops the run.
 *  - A PostgreSQL advisory lock stops two runs from overlapping.
 *  - Session settings a file changes (pg_dump sets search_path to '') are
 *    reset after every file.
 */
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

export const DEFAULT_MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "migrations");
const LOCK_KEY = 7_142_001; // arbitrary constant, unique to this app
const NO_TX_MARKER = /^--\s*migrate:no-transaction\s*$/m;

export interface MigrationFile {
  name: string;
  checksum: string;
  sql: string;
}

export interface MigrationStatus {
  name: string;
  state: "applied" | "pending" | "changed";
  appliedAt?: string;
}

export interface RunOptions {
  connectionString: string;
  dir?: string;
  dryRun?: boolean;
  log?: (msg: string) => void;
}

export async function readMigrations(dir = DEFAULT_MIGRATIONS_DIR): Promise<MigrationFile[]> {
  const names = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  const files: MigrationFile[] = [];
  for (const name of names) {
    const sql = await readFile(path.join(dir, name), "utf8");
    if (/^\\/m.test(sql)) {
      throw new Error(
        `${name} contains psql meta-commands (lines starting with "\\"). ` +
          `Run it through scripts/prepare-schema-dump.ts first.`,
      );
    }
    files.push({ name, sql, checksum: createHash("sha256").update(sql).digest("hex") });
  }
  return files;
}

async function ensureLedger(client: pg.PoolClient | pg.Client) {
  await client.query(`
    CREATE SCHEMA IF NOT EXISTS erp_support;
    CREATE TABLE IF NOT EXISTS erp_support.schema_migrations (
      filename    text PRIMARY KEY,
      checksum    text NOT NULL,
      applied_at  timestamptz NOT NULL DEFAULT now(),
      duration_ms integer NOT NULL
    );`);
}

export async function migrationStatus(opts: RunOptions): Promise<MigrationStatus[]> {
  const files = await readMigrations(opts.dir);
  const client = new pg.Client({ connectionString: opts.connectionString });
  await client.connect();
  try {
    await ensureLedger(client);
    const { rows } = await client.query<{ filename: string; checksum: string; applied_at: Date }>(
      "SELECT filename, checksum, applied_at FROM erp_support.schema_migrations",
    );
    const applied = new Map(rows.map((r) => [r.filename, r]));
    return files.map((f) => {
      const a = applied.get(f.name);
      if (!a) return { name: f.name, state: "pending" as const };
      return {
        name: f.name,
        state: a.checksum === f.checksum ? ("applied" as const) : ("changed" as const),
        appliedAt: new Date(a.applied_at).toISOString(),
      };
    });
  } finally {
    await client.end();
  }
}

/** Apply pending migrations. Returns the names applied (or that would be, with dryRun). */
export async function runMigrations(opts: RunOptions): Promise<string[]> {
  const log = opts.log ?? (() => {});
  const files = await readMigrations(opts.dir);
  const client = new pg.Client({ connectionString: opts.connectionString, application_name: "vme-erp-migrate" });
  await client.connect();
  const appliedNow: string[] = [];
  try {
    await client.query("SELECT pg_advisory_lock($1)", [LOCK_KEY]);
    await ensureLedger(client);

    const { rows } = await client.query<{ filename: string; checksum: string }>(
      "SELECT filename, checksum FROM erp_support.schema_migrations ORDER BY filename",
    );
    const applied = new Map(rows.map((r) => [r.filename, r.checksum]));

    const changed = files.filter((f) => applied.has(f.name) && applied.get(f.name) !== f.checksum);
    if (changed.length > 0) {
      throw new Error(
        `Applied migration(s) were edited after being applied: ${changed.map((f) => f.name).join(", ")}. ` +
          `Never edit an applied migration; add a new file instead.`,
      );
    }

    const lastApplied = rows.length ? rows[rows.length - 1]!.filename : undefined;
    for (const file of files) {
      if (applied.has(file.name)) continue;
      if (lastApplied && file.name < lastApplied) {
        log(`warning: ${file.name} is older than already-applied ${lastApplied}; applying it out of order`);
      }
      if (opts.dryRun) {
        log(`would apply ${file.name}`);
        appliedNow.push(file.name);
        continue;
      }

      const useTx = !NO_TX_MARKER.test(file.sql.split("\n", 1)[0] ?? "");
      const started = Date.now();
      try {
        if (useTx) await client.query("BEGIN");
        await client.query(file.sql);
        await client.query(
          "INSERT INTO erp_support.schema_migrations (filename, checksum, duration_ms) VALUES ($1, $2, $3)",
          [file.name, file.checksum, Date.now() - started],
        );
        if (useTx) await client.query("COMMIT");
      } catch (err) {
        if (useTx) await client.query("ROLLBACK").catch(() => {});
        const e = err as { message?: string; position?: string };
        const where = e.position ? ` (near character ${e.position})` : "";
        throw new Error(`Migration ${file.name} failed${where}: ${e.message}`, { cause: err });
      } finally {
        // pg_dump output changes session settings (search_path = ''); never
        // let one file's settings leak into the next.
        await client.query("RESET ALL").catch(() => {});
      }
      log(`applied ${file.name} (${Date.now() - started} ms)`);
      appliedNow.push(file.name);
    }
    if (appliedNow.length === 0) log("database is up to date");
    return appliedNow;
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [LOCK_KEY]).catch(() => {});
    await client.end();
  }
}

// --- CLI ---------------------------------------------------------------------
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await import("dotenv/config");
  const argv = process.argv.slice(2);
  const args = new Set(argv);
  const dirIdx = argv.indexOf("--dir");
  const dir = dirIdx >= 0 ? path.resolve(argv[dirIdx + 1] ?? "") : undefined;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("DATABASE_URL is not set (see server/.env.example).");
    process.exit(1);
  }
  try {
    if (args.has("--status")) {
      const status = await migrationStatus({ connectionString, dir });
      for (const s of status) {
        console.log(`${s.state.padEnd(8)} ${s.name}${s.appliedAt ? `  (${s.appliedAt})` : ""}`);
      }
      process.exit(status.some((s) => s.state === "changed") ? 1 : 0);
    }
    await runMigrations({ connectionString, dir, dryRun: args.has("--dry-run"), log: (m) => console.log(m) });
  } catch (err) {
    console.error((err as Error).message);
    process.exit(1);
  }
}
