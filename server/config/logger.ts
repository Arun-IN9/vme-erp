import { pino, type Logger } from "pino";
import type { Env } from "./env.js";

export type { Logger };

export function createLogger(env: Pick<Env, "LOG_LEVEL" | "NODE_ENV">): Logger {
  return pino({
    level: env.LOG_LEVEL,
    base: { service: "vme-erp-api" },
    // Never log credentials or tokens, wherever they appear.
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        'res.headers["set-cookie"]',
        "*.password",
        "*.newPassword",
        "*.currentPassword",
        "*.password_hash",
        "*.encrypted_password",
        "*.token",
        "*.refreshToken",
        "*.accessToken",
      ],
      censor: "[redacted]",
    },
    transport:
      env.NODE_ENV === "development"
        ? { target: "pino-pretty", options: { colorize: true, translateTime: "SYS:standard" } }
        : undefined,
  });
}
