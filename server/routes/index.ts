import { Router } from "express";
import type { Pool } from "../config/db.js";
import type { Env } from "../config/env.js";
import { healthController } from "../controllers/health.controller.js";
import { SessionService } from "../services/sessions.js";
import { adminUserRoutes } from "./admin-users.js";
import { authRoutes } from "./auth.js";
import { dataRoutes } from "./data.js";
import { eventRoutes } from "./events.js";
import { fileRoutes } from "./files.js";
import { productLibraryRoutes } from "./product-library.js";

export interface RouteDeps {
  pool: Pool;
  env: Env;
}

/** All HTTP routes. Each phase adds its module router here. */
export function createRouter({ pool, env }: RouteDeps): Router {
  const router = Router();
  const health = healthController(pool, { syncEnabled: env.SYNC_ENABLED });

  router.get("/health", health);
  router.get("/api/health", health);

  const sessions = new SessionService(pool, env);
  router.use("/api/auth", authRoutes({ pool, env, sessions }));
  router.use("/api/admin", adminUserRoutes({ pool, sessions }));

  router.use("/api/db/rest/v1", dataRoutes({ pool, env, sessions }));
  router.use("/api/db", eventRoutes({ pool, sessions }));
  router.use("/api/db", fileRoutes({ pool, env, sessions }));

  router.use("/api/product-library", productLibraryRoutes({ pool, maxRows: env.DB_MAX_ROWS }));

  return router;
}
