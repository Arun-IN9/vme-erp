/**
 * /api/db/rest/v1/… — the data API the screens call through supabase-js.
 * Each request is one transaction, run as the database role "authenticated" with the user's claims
 * and in UTC, so the access rules, defaults and triggers behave as they do on Supabase.
 */
import { timingSafeEqual } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { withTransaction, type Pool, type PoolClient } from "../config/db.js";
import type { Env } from "../config/env.js";
import { FUNCTIONS, IGNORED_FUNCTIONS, TABLES } from "../config/tables.js";
import { authOf, dbUserOf, requireAuth } from "../middleware/auth.js";
import { fromDbError, RestError } from "../services/rest/errors.js";
import { runRpc } from "../services/rest/rpc.js";
import { runTableRequest, type Answer, type TableRequest } from "../services/rest/table.js";
import { legacyFileUrls } from "../services/storage.js";
import type { SessionService } from "../services/sessions.js";

function isService(req: Request, key: string | undefined): boolean {
  if (!key || !/^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(req.socket.remoteAddress ?? "")) return false;
  const given = Buffer.from(req.headers.authorization ?? "");
  const wanted = Buffer.from(`Bearer ${key}`);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

export function dataRoutes({ pool, env, sessions }: { pool: Pool; env: Env; sessions: SessionService }): Router {
  const router = Router();
  // The app's server routes, with the service key: as on Supabase, the access rules do not apply to them.
  const service = new WeakSet<Request>();
  const loggedIn = requireAuth(pool, sessions);
  router.use((req, res, next) => {
    if (isService(req, env.SERVICE_KEY)) {
      service.add(req);
      return next();
    }
    return loggedIn(req, res, next);
  });

  async function answer(req: Request, res: Response, run: (db: PoolClient) => Promise<Answer>) {
    const links = legacyFileUrls(`${req.protocol}://${req.get("host")}${req.baseUrl.replace(/\/rest\/v1$/, "")}`);
    let result: Answer;
    try {
      const user = service.has(req) ? null : dbUserOf(authOf(req).identity);
      result = await withTransaction(pool, user, async (db) => {
        await db.query(user ? "SET LOCAL ROLE authenticated; SET LOCAL TIME ZONE 'UTC'" : "SET LOCAL TIME ZONE 'UTC'");
        return run(db);
      });
    } catch (err) {
      const rest = err instanceof RestError ? err : fromDbError(err);
      if (!rest || rest.status === 503) throw err; // outages keep the server's "busy" answer
      req.log?.warn({ code: rest.code, status: rest.status }, rest.message);
      res.status(rest.status).json(rest.body());
      return;
    }
    if (result.contentRange) res.setHeader("Content-Range", result.contentRange);
    res.status(result.status);
    if (result.body === null) res.end();
    else res.type("application/json").send(links.toLocal(result.body));
  }

  router.post("/rpc/:fn", (req, res) =>
    answer(req, res, (db) => {
      const fn = String(req.params.fn);
      if (IGNORED_FUNCTIONS.has(fn)) return Promise.resolve({ status: 200, body: JSON.stringify(IGNORED_FUNCTIONS.get(fn)) });
      if (!FUNCTIONS.has(fn)) throw new RestError(404, "PGRST202", `The function "${fn}" is not on the new server yet`);
      return runRpc(db, fn, req.body ?? {});
    }),
  );

  router.all("/:table", (req, res) =>
    answer(req, res, (db) => {
      const table = String(req.params.table);
      const method = req.method as TableRequest["method"];
      if (!["GET", "HEAD", "POST", "PATCH", "DELETE"].includes(method)) throw new RestError(405, "PGRST105", "Method not allowed");
      const access = TABLES.get(table);
      if (!access) throw new RestError(404, "PGRST205", `The table "${table}" is not on the new server yet`);
      if (access === "read" && method !== "GET" && method !== "HEAD") throw new RestError(403, "42501", `"${table}" cannot be changed here`);
      const links = legacyFileUrls(`${req.protocol}://${req.get("host")}${req.baseUrl.replace(/\/rest\/v1$/, "")}`);
      return runTableRequest(
        db,
        {
          method,
          table,
          query: new URL(req.originalUrl, "http://local").searchParams,
          body: req.body === undefined ? undefined : JSON.parse(links.toStored(JSON.stringify(req.body))),
          prefer: new Set((req.get("prefer") ?? "").split(",").map((s) => s.trim())),
          single: (req.get("accept") ?? "").includes("application/vnd.pgrst.object+json"),
        },
        env.DB_MAX_ROWS,
      );
    }),
  );

  return router;
}
