import "dotenv/config";
import { createApp } from "./app.js";
import { createPool } from "./config/db.js";
import { ConfigError, loadEnv } from "./config/env.js";
import { createLogger } from "./config/logger.js";
import { SessionService } from "./services/sessions.js";

let env;
try {
  env = loadEnv();
} catch (err) {
  // Fail fast with every config problem listed; nothing else can start without config.
  console.error(err instanceof ConfigError ? err.message : err);
  process.exit(1);
}

const logger = createLogger(env);
const pool = createPool(env);
pool.on("error", (err) => logger.error({ err }, "idle PostgreSQL client error"));

const app = createApp({ env, pool, logger });
const server = app.listen(env.PORT, env.HOST, () => {
  logger.info({ host: env.HOST, port: env.PORT, syncEnabled: env.SYNC_ENABLED }, "VME ERP API listening");
});

// Old refresh tokens and login attempts are removed at start and once a day.
const sessions = new SessionService(pool, env);
const cleanUp = () => sessions.cleanUp().catch((err) => logger.warn({ err }, "login clean-up failed"));
void cleanUp();
setInterval(cleanUp, 24 * 60 * 60 * 1000).unref();

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "shutting down");
  const force = setTimeout(() => {
    logger.error("forced exit after 10s");
    process.exit(1);
  }, 10_000);
  force.unref();
  server.close(async () => {
    await pool.end().catch((err) => logger.error({ err }, "error closing PostgreSQL pool"));
    process.exit(0);
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("unhandledRejection", (reason) => logger.error({ err: reason }, "unhandled promise rejection"));
