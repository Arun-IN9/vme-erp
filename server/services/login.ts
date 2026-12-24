import { randomUUID } from "node:crypto";
import { isDbUnavailableError, withTransaction, type Pool, type PoolClient } from "../config/db.js";
import { DEMO_EMAILS, EMPLOYEE_DOMAIN, LABOUR_DOMAIN, PORTAL_DOMAIN, usesPortalPassword } from "../config/permissions.js";
import { AppError } from "../middleware/error.js";
import { codeVariants, findEmployees, isEmployeeActive, type EmployeeKind, type EmployeeRecord } from "./employees.js";
import { labourSlug, loadIdentity, type Identity } from "./identity.js";
import { burnPasswordCheck, hashPassword, isBcryptHash, verifyLabourPassword, verifyPassword } from "./passwords.js";
import type { ClientInfo, IssuedSession, SessionService } from "./sessions.js";

type Db = Pick<Pool | PoolClient, "query">;

const WINDOW_MINUTES = 15;
/** Failed attempts allowed within the window. An office shares one IP address, so that limit is high. */
const LIMITS = { loginAndIp: 8, login: 30, ip: 100 };

export type LoginKind = "labour" | "portal" | "employee" | "email";
export interface LoginResult {
  identity: Identity;
  session: IssuedSession;
  kind: LoginKind;
  employeeKind: EmployeeKind | null;
}

const wrongCredentials = () => new AppError(401, "INVALID_CREDENTIALS", "Invalid username, employee code or password.");

/** "00123", "123" and "123@anything" count as one login when attempts are limited. */
export function attemptKey(login: string): string {
  const l = login.trim().toLowerCase();
  const prefix = l.split("@")[0] ?? l;
  return (/^\d+$/.test(prefix) ? prefix.replace(/^0+(?=\d)/, "") : l).slice(0, 200);
}

/**
 * Counts this attempt first and checks the limit second, so many requests sent
 * at the same moment cannot slip past it. Returns the attempt's row id.
 */
export async function startAttempt(db: Db, key: string, ip: string | null): Promise<string> {
  const inserted = await db.query<{ id: string }>(
    "INSERT INTO erp_support.login_attempts (identifier, ip, succeeded, reason) VALUES ($1, $2, false, 'started') RETURNING id",
    [key, ip],
  );
  const id = inserted.rows[0]!.id;
  const { rows } = await db.query<{ both: number; login: number; ip: number }>(
    `WITH recent AS (
       SELECT identifier, ip FROM erp_support.login_attempts a
        WHERE attempted_at > now() - make_interval(mins => $3) AND (identifier = $1 OR ip = $2)
          AND NOT succeeded AND reason NOT IN ('error', 'limited')
          AND NOT EXISTS (SELECT 1 FROM erp_support.login_attempts s
                           WHERE s.identifier = a.identifier AND s.ip IS NOT DISTINCT FROM a.ip
                             AND s.succeeded AND s.id > a.id))
     SELECT count(*) FILTER (WHERE identifier = $1 AND ip IS NOT DISTINCT FROM $2::inet)::int AS both,
            count(*) FILTER (WHERE identifier = $1)::int AS login,
            count(*) FILTER (WHERE ip = $2)::int AS ip
       FROM recent`,
    [key, ip, WINDOW_MINUTES],
  );
  const n = rows[0]!;
  if (n.both > LIMITS.loginAndIp || n.login > LIMITS.login || n.ip > LIMITS.ip) {
    await finishAttempt(db, id, false, "limited");
    throw new AppError(429, "TOO_MANY_ATTEMPTS", `Too many failed attempts. Please wait ${WINDOW_MINUTES} minutes and try again.`);
  }
  return id;
}

export async function finishAttempt(db: Db, id: string, succeeded: boolean, reason: string): Promise<void> {
  await db.query("UPDATE erp_support.login_attempts SET succeeded = $2, reason = $3 WHERE id = $1", [id, succeeded, reason]);
}

/** Runs a password check under the limit. Outages and bugs are not counted as failed attempts. */
export async function withAttemptLimit<T>(db: Db, key: string, ip: string | null, check: () => Promise<T>): Promise<T> {
  const attempt = await startAttempt(db, key, ip);
  try {
    const result = await check();
    await finishAttempt(db, attempt, true, "ok");
    return result;
  } catch (err) {
    const rejected = err instanceof AppError && err.status < 500;
    await finishAttempt(db, attempt, false, rejected ? err.code.toLowerCase() : "error").catch((e) => {
      // The first error is the one to report; a database that is down cannot record it.
      if (!isDbUnavailableError(e)) throw e;
    });
    throw err;
  }
}

interface AuthUser {
  id: string;
  encrypted_password: string | null;
}
async function findAuthUser(db: Db, email: string): Promise<AuthUser | null> {
  const { rows } = await db.query<AuthUser>(
    `SELECT id, encrypted_password FROM auth.users
      WHERE lower(email) = $1 AND deleted_at IS NULL AND (banned_until IS NULL OR banned_until <= now())
      ORDER BY is_sso_user LIMIT 1`,
    [email.toLowerCase()],
  );
  return rows[0] ?? null;
}

async function createAuthUser(db: Db, email: string, metadata: Record<string, unknown>): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                             is_super_admin, created_at, updated_at)
     VALUES ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', $2, now(),
             '{"provider":"email","providers":["email"]}'::jsonb, $3, false, now(), now())
     ON CONFLICT (email) WHERE (is_sso_user = false) DO UPDATE SET updated_at = auth.users.updated_at
     RETURNING id`,
    [randomUUID(), email, metadata],
  );
  return rows[0]!.id;
}

interface Match {
  kind: LoginKind;
  userId: string;
  employee?: EmployeeRecord;
}

async function matchLabour(db: Db, login: string, password: string): Promise<Match | null> {
  const { rows } = await db.query<{ s_no: number; username: string; password_hash: string; salt: string }>(
    "SELECT s_no, username, password_hash, salt FROM public.labour_billing_login WHERE lower(trim(username)) = lower($1) LIMIT 1",
    [login],
  );
  const row = rows[0];
  if (!row || !(await verifyLabourPassword(password, row.salt, row.password_hash))) return null;
  await db.query("UPDATE public.labour_billing_login SET last_sign_in_at = now() WHERE s_no = $1", [row.s_no]);
  const email = `${labourSlug(row.username)}${LABOUR_DOMAIN}`;
  const existing = await findAuthUser(db, email);
  const userId = existing?.id ?? (await createAuthUser(db, email, { username: row.username, role: "Labour Billing" }));
  return { kind: "labour", userId };
}

async function matchPortal(db: Db, email: string, password: string, kind: LoginKind): Promise<Match | null> {
  if (!usesPortalPassword(email)) return null;
  const user = await findAuthUser(db, email);
  if (!user?.encrypted_password || !isBcryptHash(user.encrypted_password)) return null;
  return (await verifyPassword(password, user.encrypted_password)) ? { kind, userId: user.id } : null;
}

async function matchEmployee(db: Db, code: string, password: string): Promise<Match | null> {
  const records = await findEmployees(db, code);
  const employee = records.find((r) => r.password); // first table with a password, as verify_employee_code does
  if (!employee || !(await verifyPassword(password, employee.password))) return null;

  if (!(await isEmployeeActive(db, employee.code, records))) {
    throw new AppError(403, "EMPLOYEE_INACTIVE", `Your employee account (${employee.code}) is inactive. Please contact the HR Department.`);
  }
  if (!isBcryptHash(employee.password!)) {
    await db.query(`UPDATE public.${employee.table} SET password = $1 WHERE id = $2 AND password = $3`, [
      await hashPassword(password),
      employee.id,
      employee.password,
    ]);
  }

  // Some employees have two logins ("1@..." and "00001@..."): prefer the one typed, as before.
  const typed = code.trim().toUpperCase();
  const emails = [...new Set([typed, ...codeVariants(employee.code)])].map((c) => `${c}${EMPLOYEE_DOMAIN}`.toLowerCase());
  for (const email of emails) {
    const user = await findAuthUser(db, email);
    if (user) return { kind: "employee", userId: user.id, employee };
  }
  const userId = await createAuthUser(db, `${employee.code.toLowerCase()}${EMPLOYEE_DOMAIN}`, {});
  await db.query("INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'Employee') ON CONFLICT (user_id, role) DO NOTHING", [userId]);
  return { kind: "employee", userId, employee };
}

/** Same order as the old login box: labour billing, username, employee code, email. Demo logins are refused. */
async function resolve(db: Db, login: string, password: string): Promise<Match | null> {
  const labour = await matchLabour(db, login, password);
  if (labour) return labour;
  if (DEMO_EMAILS.has(login.toLowerCase())) return null;

  if (!login.includes("@")) {
    if (!/^\d+$/.test(login)) {
      const portal = await matchPortal(db, `${login}${PORTAL_DOMAIN}`, password, "portal");
      if (portal) return portal;
    }
    return matchEmployee(db, login, password);
  }
  return (await matchPortal(db, login, password, "email")) ?? matchEmployee(db, login.split("@")[0]!, password);
}

export async function login(
  pool: Pool,
  sessions: SessionService,
  input: { login: string; password: string },
  client: ClientInfo,
): Promise<LoginResult> {
  const name = input.login.trim();
  return withAttemptLimit(pool, attemptKey(name), client.ip, () =>
    withTransaction(pool, null, async (db) => {
      const match = await resolve(db, name, input.password);
      if (!match) {
        await burnPasswordCheck(input.password);
        throw wrongCredentials();
      }
      const identity = await loadIdentity(db, match.userId);
      if (!identity) throw wrongCredentials();
      if (!identity.role && !identity.labour) {
        throw new AppError(403, "NO_ROLE", "Unable to determine permissions for this account. Please contact an administrator.");
      }
      await db.query("UPDATE auth.users SET last_sign_in_at = now() WHERE id = $1", [identity.id]);
      return {
        identity,
        session: await sessions.create(db, identity.id, client),
        kind: match.kind,
        employeeKind: match.employee?.kind ?? null,
      };
    }),
  );
}
