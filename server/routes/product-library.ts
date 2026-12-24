/**
 * The app's own /api/product-library route, against this server's database: in new-server mode vite.config.ts
 * forwards that address here. As there, no login is asked for and the database's rules for logged-out apply.
 */
import express, { Router, type Request, type Response } from "express";
import { withTransaction, type Pool } from "../config/db.js";
import { fromDbError, RestError } from "../services/rest/errors.js";
import { runTableRequest, type TableRequest } from "../services/rest/table.js";

export function productLibraryRoutes({ pool, maxRows }: { pool: Pool; maxRows: number }): Router {
  const router = Router();
  router.use(express.json({ limit: "25mb" }));

  const run = (request: Omit<TableRequest, "table" | "single">) =>
    withTransaction(pool, null, async (db) => {
      await db.query("SET LOCAL ROLE anon; SET LOCAL TIME ZONE 'UTC'");
      return runTableRequest(db, { ...request, table: "standard_product_library", single: false }, maxRows);
    });
  const failed = (req: Request, res: Response, err: unknown) => {
    const rest = err instanceof RestError ? err : fromDbError(err);
    if (!rest) throw err;
    req.log?.warn({ code: rest.code }, rest.message);
    res.status(500).json({ error: rest.message });
  };

  router.get("/", async (req, res) => {
    const answer = await run({ method: "GET", query: new URLSearchParams("select=*&order=created_at.desc"), body: undefined, prefer: new Set() }).catch(
      (err) => (req.log?.warn({ err }, "product library not read"), null),
    );
    res.type("application/json").send(answer?.body ?? "[]");
  });

  router.post("/", async (req, res) => {
    const item = Array.isArray(req.body) ? req.body[0] : req.body;
    if (!item?.id) return void res.status(400).json({ error: "Invalid product data" });
    try {
      const prefer = new Set(["return=representation", "resolution=merge-duplicates"]);
      const answer = await run({ method: "POST", query: new URLSearchParams("on_conflict=id&select=*"), body: [item], prefer });
      res.json((JSON.parse(answer.body ?? "[]") as unknown[])[0] ?? item);
    } catch (err) {
      failed(req, res, err);
    }
  });

  router.delete("/", async (req, res) => {
    const id = typeof req.query.id === "string" ? req.query.id : "";
    if (!id) return void res.status(400).json({ error: "Product ID is required" });
    try {
      await run({ method: "DELETE", query: new URLSearchParams({ id: `eq.${id}` }), body: undefined, prefer: new Set() });
      res.json({ success: true, id });
    } catch (err) {
      failed(req, res, err);
    }
  });
  return router;
}
