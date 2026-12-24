import { randomBytes } from "node:crypto";
import pg from "pg";

/**
 * Tests never touch a real database. They need TEST_DATABASE_URL: a
 * connection to a disposable PostgreSQL 17 server with a role allowed to
 * CREATE DATABASE (e.g. postgres://postgres@localhost:55432/postgres).
 * Every suite creates its own database and drops it afterwards.
 */
export function testAdminUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL is not set. Point it at a throwaway PostgreSQL 17 server " +
        "(never the live database), e.g. postgres://postgres@localhost:55432/postgres",
    );
  }
  return url;
}

export interface TestDatabase {
  name: string;
  url: string;
  drop(): Promise<void>;
}

export async function createTestDatabase(prefix = "vme_test"): Promise<TestDatabase> {
  const admin = testAdminUrl();
  const name = `${prefix}_${randomBytes(4).toString("hex")}`;
  const client = new pg.Client({ connectionString: admin });
  await client.connect();
  try {
    await client.query(`CREATE DATABASE ${name}`);
  } finally {
    await client.end();
  }
  const u = new URL(admin);
  u.pathname = `/${name}`;
  return {
    name,
    url: u.toString(),
    async drop() {
      const c = new pg.Client({ connectionString: admin });
      await c.connect();
      try {
        await c.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      } finally {
        await c.end();
      }
    },
  };
}
