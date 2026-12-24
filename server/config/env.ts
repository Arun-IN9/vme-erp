import { z } from "zod";

/** "true"/"false"/"1"/"0" -> boolean. Anything else is a config error. */
const boolString = z
  .enum(["true", "false", "1", "0"])
  .transform((v) => v === "true" || v === "1");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  // This computer only. Do not open it to a network before docs/phase-3-security-plan.md is done.
  HOST: z.string().trim().min(1).default("127.0.0.1"),
  CORS_ORIGINS: z
    .string()
    .default("")
    .transform((v) =>
      v
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    )
    .refine((list) => !list.includes("*"), "CORS_ORIGINS must list origins explicitly; '*' is not allowed"),
  JSON_BODY_LIMIT: z.string().default("25mb"),
  // Most rows one data request returns (Supabase's default, which the screens were built against).
  DB_MAX_ROWS: z.coerce.number().int().positive().default(1000),
  // Folder for uploaded files, relative to the server folder.
  STORAGE_ROOT: z.string().default("storage"),
  // For the app's own server routes (what Supabase's service key does there): skips the access rules. Accepted
  // from this computer only. Leave unset to switch it off.
  SERVICE_KEY: z.string().min(32).optional(),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),

  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required")
    .refine((v) => /^postgres(ql)?:\/\//.test(v), "DATABASE_URL must start with postgres:// or postgresql://"),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(200).default(20),
  DB_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(1000).default(30000),

  // Login (Phase 2). Without a secret, development and test use a random one per start.
  AUTH_JWT_SECRET: z.string().min(32, "AUTH_JWT_SECRET must be at least 32 characters").optional(),
  ACCESS_TOKEN_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
  REFRESH_TOKEN_DAYS: z.coerce.number().int().min(1).max(90).default(30),

  // Supabase mirror: OFF unless explicitly enabled (AGENTS.md).
  SYNC_ENABLED: boolString.default(false),
  SUPABASE_SYNC_URL: z.string().url().optional(),
  SYNC_HMAC_SECRET: z.string().min(32, "SYNC_HMAC_SECRET must be at least 32 characters").optional(),
});

export type Env = z.infer<typeof envSchema>;

export class ConfigError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid server configuration:\n  - ${issues.join("\n  - ")}`);
    this.name = "ConfigError";
  }
}

/** Parse and validate configuration. Throws ConfigError listing every problem at once. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    throw new ConfigError(parsed.error.issues.map((i) => `${i.path.join(".") || "(env)"}: ${i.message}`));
  }
  const env = parsed.data;
  if (env.SYNC_ENABLED && (!env.SUPABASE_SYNC_URL || !env.SYNC_HMAC_SECRET)) {
    throw new ConfigError(["SYNC_ENABLED=true requires SUPABASE_SYNC_URL and SYNC_HMAC_SECRET"]);
  }
  if (env.NODE_ENV === "production" && !env.AUTH_JWT_SECRET) {
    throw new ConfigError(["AUTH_JWT_SECRET is required in production"]);
  }
  return env;
}
