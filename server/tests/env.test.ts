import { describe, expect, it } from "vitest";
import { ConfigError, loadEnv } from "../config/env.js";

const base = { DATABASE_URL: "postgres://u:p@localhost:5432/db" };

describe("loadEnv", () => {
  it("applies safe defaults (sync OFF)", () => {
    const env = loadEnv(base);
    expect(env.PORT).toBe(4000);
    expect(env.SYNC_ENABLED).toBe(false);
    expect(env.CORS_ORIGINS).toEqual([]);
    expect(env.NODE_ENV).toBe("development");
  });

  it("parses lists and numbers", () => {
    const env = loadEnv({ ...base, PORT: "8081", CORS_ORIGINS: "http://a.test, http://b.test", DB_POOL_MAX: "5" });
    expect(env.PORT).toBe(8081);
    expect(env.CORS_ORIGINS).toEqual(["http://a.test", "http://b.test"]);
    expect(env.DB_POOL_MAX).toBe(5);
  });

  it("reports every problem at once", () => {
    try {
      loadEnv({ PORT: "abc", NODE_ENV: "staging" });
      expect.fail("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(ConfigError);
      const issues = (err as ConfigError).issues.join("\n");
      expect(issues).toMatch(/DATABASE_URL/);
      expect(issues).toMatch(/PORT/);
      expect(issues).toMatch(/NODE_ENV/);
    }
  });

  it("rejects a non-postgres DATABASE_URL", () => {
    expect(() => loadEnv({ DATABASE_URL: "mysql://x" })).toThrow(/postgres:\/\//);
  });

  it("refuses CORS '*'", () => {
    expect(() => loadEnv({ ...base, CORS_ORIGINS: "*" })).toThrow(/'\*' is not allowed/);
  });

  it("refuses SYNC_ENABLED=true without mirror settings", () => {
    expect(() => loadEnv({ ...base, SYNC_ENABLED: "true" })).toThrow(/SUPABASE_SYNC_URL and SYNC_HMAC_SECRET/);
  });

  it("refuses an ambiguous boolean", () => {
    expect(() => loadEnv({ ...base, SYNC_ENABLED: "yes" })).toThrow(ConfigError);
  });
});
