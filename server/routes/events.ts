/**
 * GET /api/db/events: a stream of "this table changed" messages for signed-in users (see migration 0006).
 * One database connection listens, only while someone is connected.
 */
import { Router, type Response } from "express";
import type { Pool, PoolClient } from "../config/db.js";
import { requireAuth } from "../middleware/auth.js";
import type { SessionService } from "../services/sessions.js";

export function eventRoutes({ pool, sessions }: { pool: Pool; sessions: SessionService }): Router {
  const router = Router();
  const streams = new Set<Response>();
  let listener: Promise<PoolClient> | null = null;

  const stopListening = () => {
    const current = listener;
    listener = null;
    void current?.then((client) => client.release(true)).catch(() => {});
  };
  const listen = () =>
    (listener ??= pool.connect().then(async (client) => {
      client.on("notification", (n) => streams.forEach((s) => s.write(`data: ${n.payload}\n\n`)));
      client.on("error", () => {
        listener = null;
        streams.forEach((s) => s.end()); // the browser connects again
      });
      await client.query("LISTEN erp_change");
      return client;
    }));

  router.get("/events", requireAuth(pool, sessions), async (req, res) => {
    await listen();
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", "X-Accel-Buffering": "no" });
    res.write(": connected\n\n");
    streams.add(res);
    // Ending the stream now and then makes the browser sign in again, so logout takes effect.
    const beat = setInterval(() => res.write(": beat\n\n"), 25_000);
    const limit = setTimeout(() => res.end(), 10 * 60_000);
    res.on("close", () => {
      clearInterval(beat);
      clearTimeout(limit);
      streams.delete(res);
      if (!streams.size) stopListening();
    });
    req.log?.info("event stream opened");
  });
  return router;
}
