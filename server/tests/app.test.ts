import express from "express";
import { pino } from "pino";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { createApp } from "../app.js";
import { createPool, type Pool } from "../config/db.js";
import { loadEnv } from "../config/env.js";
import { AppError, errorHandler, notFoundHandler } from "../middleware/error.js";
import { createTestDatabase, type TestDatabase } from "./helpers/db.js";

const logger = pino({ level: "silent" });

describe("HTTP app", () => {
  let db: TestDatabase;
  let pool: Pool;
  let app: express.Express;

  beforeAll(async () => {
    db = await createTestDatabase("vme_app");
    const env = loadEnv({ DATABASE_URL: db.url, NODE_ENV: "test", CORS_ORIGINS: "http://erp.test" });
    pool = createPool(env);
    app = createApp({ env, pool, logger });
  });
  afterAll(async () => {
    await pool.end();
    await db.drop();
  });

  it("GET /health is 200 with the database up", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "ok", database: { status: "up" }, sync: { enabled: false } });
    expect(res.body.database.version).toMatch(/^17\./);
  });

  it("GET /api/health is the same endpoint", async () => {
    expect((await request(app).get("/api/health")).status).toBe(200);
  });

  it("unknown routes return the JSON error shape with a request id", async () => {
    const res = await request(app).get("/nope").set("X-Request-Id", "test-req-0001");
    expect(res.status).toBe(404);
    expect(res.headers["x-request-id"]).toBe("test-req-0001");
    expect(res.body).toEqual({
      error: { code: "NOT_FOUND", message: "No route for GET /nope", requestId: "test-req-0001" },
    });
  });

  it("invalid JSON is a 400, not a 500", async () => {
    const res = await request(app).post("/health").set("Content-Type", "application/json").send("{bad");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_JSON");
  });

  it("CORS allows only configured origins", async () => {
    const ok = await request(app).get("/health").set("Origin", "http://erp.test");
    expect(ok.headers["access-control-allow-origin"]).toBe("http://erp.test");
    expect(ok.headers["access-control-allow-credentials"]).toBe("true");
    const bad = await request(app).get("/health").set("Origin", "http://evil.test");
    expect(bad.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("sends security headers and hides Express", async () => {
    const res = await request(app).get("/health");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });
});

describe("health with the database down", () => {
  it("returns 503 so callers know it is an outage", async () => {
    // Nothing listens on port 1.
    const env = loadEnv({ DATABASE_URL: "postgres://x:y@127.0.0.1:1/none", NODE_ENV: "test" });
    const pool = createPool(env);
    try {
      const res = await request(createApp({ env, pool, logger })).get("/health");
      expect(res.status).toBe(503);
      expect(res.body).toMatchObject({ status: "degraded", database: { status: "down" } });
    } finally {
      await pool.end();
    }
  });
});

describe("error handler", () => {
  const app = express();
  app.get("/app-error", () => {
    throw AppError.forbidden();
  });
  app.get("/validation", () => {
    z.object({ qty: z.number() }).parse({ qty: "x" });
  });
  app.get("/db-down", () => {
    throw Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
  });
  app.get("/bug", () => {
    throw new Error("secret internal detail");
  });
  app.use(notFoundHandler);
  app.use(errorHandler);

  it("AppError keeps its status and code", async () => {
    const res = await request(app).get("/app-error");
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });

  it("validation errors are 400 with field details", async () => {
    const res = await request(app).get("/validation");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details[0].path).toBe("qty");
  });

  it("database outages are 503 + Retry-After (login shows 'server busy')", async () => {
    const res = await request(app).get("/db-down");
    expect(res.status).toBe(503);
    expect(res.headers["retry-after"]).toBe("30");
    expect(res.body.error.code).toBe("SERVICE_UNAVAILABLE");
  });

  it("unexpected errors are 500 and never leak internals", async () => {
    const res = await request(app).get("/bug");
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain("secret internal detail");
  });
});
