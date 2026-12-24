import type { Pool, PoolClient } from "../config/db.js";
import { DEMO_EMAILS, EMPLOYEE_DOMAIN, LABOUR_DOMAIN, pickRole, type Role } from "../config/permissions.js";
import { codeVariants, employeeCodeFromEmail } from "./employees.js";

type Db = Pick<Pool | PoolClient, "query">;

export interface Identity {
  id: string;
  email: string;
  createdAt: string | null;
  metadata: Record<string, unknown>;
  role: Role | null;
  /** Set only for employee logins; comes from the login itself, never from the browser. */
  employeeCode: string | null;
  /** Set only for labour billing logins. */
  labour: { sNo: number; department: string } | null;
  /** Module keys when this login has its own list; null = use the role's modules. */
  modules: string[] | null;
}

/** Same rule as the SQL function ensure_labour_billing_auth_user. */
export const labourSlug = (name: string): string =>
  name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "labour_user";

/** Everything the API needs to know about a login, read fresh from the database. Null = may not be used. */
export async function loadIdentity(db: Db, userId: string): Promise<Identity | null> {
  const { rows } = await db.query<{
    id: string; email: string | null; created_at: string | null; meta: Record<string, unknown> | null; roles: string[];
  }>(
    `SELECT u.id, u.email, u.created_at, u.raw_user_meta_data AS meta,
            ARRAY(SELECT r.role::text FROM public.user_roles r WHERE r.user_id = u.id) AS roles
       FROM auth.users u
      WHERE u.id = $1 AND u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until <= now())`,
    [userId],
  );
  const user = rows[0];
  const email = user?.email?.toLowerCase();
  if (!user || !email || DEMO_EMAILS.has(email)) return null;

  let labour: Identity["labour"] = null;
  if (email.endsWith(LABOUR_DOMAIN)) {
    const slug = email.slice(0, -LABOUR_DOMAIN.length);
    const logins = await db.query<{ s_no: number; username: string }>("SELECT s_no, username FROM public.labour_billing_login");
    const match = logins.rows.find((l) => labourSlug(l.username) === slug);
    if (!match) return null; // the labour billing login was deleted
    labour = { sNo: match.s_no, department: match.username };
  }

  const employeeCode = employeeCodeFromEmail(email);
  const perms = await db.query<{ module_key: string; is_granted: boolean }>(
    "SELECT module_key, is_granted FROM public.user_module_permissions WHERE user_id = $1 OR upper(trim(emp_code)) = ANY($2)",
    [user.id, employeeCode ? codeVariants(employeeCode) : []],
  );

  return {
    id: user.id,
    email,
    createdAt: user.created_at,
    metadata: user.meta ?? {},
    role: labour ? null : (pickRole(user.roles) ?? (email.endsWith(EMPLOYEE_DOMAIN) ? "Employee" : null)),
    employeeCode,
    labour,
    modules: perms.rows.length ? [...new Set(perms.rows.filter((p) => p.is_granted).map((p) => p.module_key))].sort() : null,
  };
}
