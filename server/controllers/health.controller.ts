import type { RequestHandler } from "express";
import type { Pool } from "../config/db.js";

const HEALTH_DB_TIMEOUT_MS = 3000;

/**
 * GET /health: liveness + database reachability.
 * 200 when PostgreSQL answers, 503 when it does not (load balancers and the
 * login screen both rely on that distinction).
 * Cheap by design: one `SELECT` with a short timeout, no table scans
 * (AGENTS.md: never poll big tables).
 */
export function healthController(pool: Pool, opts: { syncEnabled: boolean }): RequestHandler {
  return async (_req, res) => {
    const startedAt = Date.now();
    let db: { status: "up" | "down"; latencyMs?: number; version?: string; error?: string };
    let timer: NodeJS.Timeout | undefined;
    try {
      const result = await Promise.race([
        pool.query<{ version: string }>("SELECT current_setting('server_version') AS version"),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("database health check timed out")), HEALTH_DB_TIMEOUT_MS);
        }),
      ]);
      db = { status: "up", latencyMs: Date.now() - startedAt, version: result.rows[0]?.version };
    } catch {
      db = { status: "down", error: "database unreachable" };
    } finally {
      clearTimeout(timer);
    }

    const ok = db.status === "up";
    res.status(ok ? 200 : 503).json({
      status: ok ? "ok" : "degraded",
      uptimeSeconds: Math.round(process.uptime()),
      database: db,
      sync: { enabled: opts.syncEnabled },
    });
  };
}
