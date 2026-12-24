import { randomUUID } from "node:crypto";
import type { Express } from "express";
import { pino } from "pino";
import request from "supertest";
import { createApp } from "../../app.js";
import { createPool, type Pool } from "../../config/db.js";
import { loadEnv } from "../../config/env.js";
import { DEFAULT_MIGRATIONS_DIR, runMigrations } from "../../db/migrate.js";
import { hashLabourPassword, hashPassword } from "../../services/passwords.js";
import { createTestDatabase } from "./db.js";

/** A migrated throwaway database with made-up logins, and the app on top of it. */
export async function startAuthApp(prefix: string) {
  const db = await createTestDatabase(prefix);
  await runMigrations({ connectionString: db.url, dir: DEFAULT_MIGRATIONS_DIR });
  const env = loadEnv({ DATABASE_URL: db.url, NODE_ENV: "test", AUTH_JWT_SECRET: "test-secret-test-secret-test-secret" });
  const pool = createPool(env);
  const app = createApp({ env, pool, logger: pino({ level: "silent" }) });
  return { app, pool, async stop() { await pool.end(); await db.drop(); } };
}

export async function addUser(pool: Pool, email: string, password: string | null, role?: string, meta: object = {}): Promise<string> {
  const id = randomUUID();
  await pool.query("INSERT INTO auth.users (id, email, encrypted_password, raw_user_meta_data, created_at) VALUES ($1, $2, $3, $4, now())", [
    id, email, password && (await hashPassword(password)), meta,
  ]);
  if (role) await pool.query("INSERT INTO public.user_roles (user_id, role) VALUES ($1, $2)", [id, role]);
  return id;
}

/** stored is written as it is: a hash or old plain text. */
export async function addStaff(pool: Pool, code: string, stored: string | null, status = "Active"): Promise<void> {
  await pool.query("INSERT INTO public.vme_staff (emp_id, name, password, status) VALUES ($1, $2, $3, $4)", [code, `Staff ${code}`, stored, status]);
}

export async function addLabourLogin(pool: Pool, sNo: number, username: string, password: string): Promise<void> {
  await pool.query("INSERT INTO public.labour_billing_login (s_no, username, password_hash, salt) VALUES ($1, $2, $3, 'abcd')", [
    sNo, username, await hashLabourPassword(password, "abcd"),
  ]);
}

/** Each caller gets its own IP address, so the attempt limits of different tests do not mix. */
let lastIp = 0;
export const newIp = () => `10.0.${Math.floor(++lastIp / 250)}.${(lastIp % 250) + 1}`;

export const signIn = (app: Express, login: string, password: string, ip = newIp()) =>
  request(app).post("/api/auth/login").set("X-Forwarded-For", ip).send({ login, password });

export const cookieOf = (res: request.Response): string => String(res.headers["set-cookie"]?.[0] ?? "").split(";")[0]!;
export const bearer = (res: request.Response) => ({ Authorization: `Bearer ${res.body.accessToken}` });
