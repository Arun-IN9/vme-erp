import { randomUUID } from "node:crypto";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import type { Pool } from "./config/db.js";
import type { Env } from "./config/env.js";
import type { Logger } from "./config/logger.js";
import { errorHandler, notFoundHandler } from "./middleware/error.js";
import { createRouter } from "./routes/index.js";

export interface AppDeps {
  env: Env;
  pool: Pool;
  logger: Logger;
}

export function createApp({ env, pool, logger }: AppDeps): Express {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1); // behind nginx on the Ubuntu server

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const incoming = req.headers["x-request-id"];
        const id = typeof incoming === "string" && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
        res.setHeader("X-Request-Id", id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url === "/health" || req.url === "/api/health" },
    }),
  );

  app.use(helmet());
  app.use(
    cors({
      // Only the configured front-end origins; never "*" (requests carry credentials).
      origin: (origin, cb) => cb(null, !origin || env.CORS_ORIGINS.includes(origin)),
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      // The last five are sent by supabase-js with data requests.
      allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id", "Prefer", "apikey", "x-client-info", "accept-profile", "content-profile", "x-upsert", "Range", "x-retry-count"],
      exposedHeaders: ["X-Request-Id", "Retry-After", "Content-Range"],
    }),
  );
  app.use(express.json({ limit: env.JSON_BODY_LIMIT }));

  app.use(createRouter({ pool, env }));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
