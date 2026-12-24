import pg from "pg";
import type { Env } from "./env.js";

const { Pool } = pg;
export type { Pool, PoolClient, QueryResultRow } from "pg";

// Return DATE / TIMESTAMP values as strings, exactly as PostgREST/Supabase did,
// so the React code keeps receiving the same shapes. (1082 date, 1114 timestamp,
// 1184 timestamptz.) NUMERIC (1700) and BIGINT (20) already come back as strings,
// which also matches PostgREST.
for (const oid of [1082, 1114, 1184]) {
  pg.types.setTypeParser(oid, (v: string) => v);
}

export function createPool(env: Pick<Env, "DATABASE_URL" | "DB_POOL_MAX" | "DB_STATEMENT_TIMEOUT_MS">): pg.Pool {
  return new Pool({
    connectionString: env.DATABASE_URL,
    max: env.DB_POOL_MAX,
    statement_timeout: env.DB_STATEMENT_TIMEOUT_MS,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    application_name: "vme-erp-api",
  });
}

/**
 * The signed-in user, as the database should see them.
 * Same claim names as a Supabase JWT, so auth.uid(), auth.jwt() and every
 * function, default and trigger that uses them keep working unchanged.
 */
export interface DbUser {
  id: string;
  email?: string | null;
  role?: string; // Postgres-side role claim; always "authenticated" for logged-in users
  user_metadata?: Record<string, unknown>;
  app_metadata?: Record<string, unknown>;
}

/**
 * Run fn inside one transaction on one pooled connection.
 * When a user is given, the Supabase-style JWT claims are set with
 * set_config(..., is_local = true): they vanish at COMMIT/ROLLBACK and can
 * never leak to the next request that reuses the connection.
 */
export async function withTransaction<T>(
  pool: pg.Pool,
  user: DbUser | null,
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  // Set when ROLLBACK itself fails: the connection is broken and must be
  // destroyed instead of going back to the pool.
  let brokenConnection: Error | undefined;
  try {
    await client.query("BEGIN");
    if (user) {
      const claims = {
        sub: user.id,
        email: user.email ?? null,
        role: user.role ?? "authenticated",
        aud: "authenticated",
        user_metadata: user.user_metadata ?? {},
        app_metadata: user.app_metadata ?? {},
      };
      await client.query(
        `SELECT set_config('request.jwt.claims', $1, true),
                set_config('request.jwt.claim.sub', $2, true),
                set_config('request.jwt.claim.role', $3, true),
                set_config('request.jwt.claim.email', $4, true)`,
        [JSON.stringify(claims), user.id, claims.role, user.email ?? ""],
      );
    }
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackErr) {
      brokenConnection = rollbackErr as Error;
    }
    throw err;
  } finally {
    client.release(brokenConnection);
  }
}

/**
 * Errors that mean "the database is unreachable or overloaded", as opposed to a
 * bad query. They map to HTTP 503 so the login screen can keep saying
 * "server busy" instead of "wrong password" (AGENTS.md).
 */
const UNAVAILABLE_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EHOSTUNREACH",
  "EAI_AGAIN",
  "57P01", // admin_shutdown
  "57P02", // crash_shutdown
  "57P03", // cannot_connect_now
  "53300", // too_many_connections
  "53400", // configuration_limit_exceeded
  "08000",
  "08001",
  "08003",
  "08004",
  "08006", // connection exceptions
  "57014", // query_canceled (statement_timeout)
]);

export function isDbUnavailableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: string; message?: string; errors?: unknown[] };
  if (e.code && UNAVAILABLE_CODES.has(e.code)) return true;
  // Node wraps multi-address connect failures in AggregateError.
  if (Array.isArray(e.errors) && e.errors.some(isDbUnavailableError)) return true;
  const msg = String(e.message ?? "");
  return /timeout exceeded when trying to connect|Connection terminated|connect ECONNREFUSED/i.test(msg);
}
