import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { withTransaction, type Pool, type PoolClient } from "../config/db.js";
import { DEMO_EMAILS, EMPLOYEE_DOMAIN, LABOUR_DOMAIN, PORTAL_DOMAIN, ROLES, USER_ADMIN_ROLES } from "../config/permissions.js";
import { authOf, dbUserOf, requireAuth, requireRole } from "../middleware/auth.js";
import { AppError } from "../middleware/error.js";
import { logAuthEvent } from "../services/auth-events.js";
import { canonicalCode, codeVariants, employeeCodeFromEmail, EMPLOYEE_TABLES, findEmployees, setEmployeePassword } from "../services/employees.js";
import { labourSlug, type Identity } from "../services/identity.js";
import { hashLabourPassword, hashPassword, newSalt } from "../services/passwords.js";
import type { SessionService } from "../services/sessions.js";
import { newPasswordSchema } from "./auth.js";

const roleSchema = z.enum(ROLES);
const idSchema = z.uuid();
const codeSchema = z.string().trim().min(1).max(50);
const moduleKeySchema = z.string().regex(/^[a-z0-9][a-z0-9:_-]{0,99}$/i, "Unknown module key");
const createUserSchema = z.object({
  /** Login ID or email address. */
  login: z.string().trim().min(1).max(200),
  name: z.string().trim().min(1).max(200),
  password: newPasswordSchema,
  role: roleSchema,
});
const permissionsSchema = z
  .object({
    userId: idSchema.nullish(),
    empCode: codeSchema.nullish(),
    /** null = remove the personal list and use the role's modules again. */
    modules: z.array(moduleKeySchema).max(500).nullable(),
  })
  .refine((v) => v.userId || v.empCode, "userId or empCode is required");

const EMPLOYEE_LOGINS_SQL = EMPLOYEE_TABLES.map(
  (t) => `SELECT '${t.table}' AS source_table, trim(${t.codeColumn}) AS emp_code, ${t.nameColumn} AS emp_name, department, department_id,
     designation, status, created_at, coalesce(password, '') <> '' AS has_password FROM public.${t.table}`,
).join(" UNION ALL ");

/** User administration. Admin only; every change is logged in erp_support.auth_events. */
export function adminUserRoutes({ pool, sessions }: { pool: Pool; sessions: SessionService }): Router {
  const router = Router();
  router.use(requireAuth(pool, sessions), requireRole(USER_ADMIN_ROLES));

  const change = <T>(actor: Identity, fn: (db: PoolClient) => Promise<T>) => withTransaction(pool, dbUserOf(actor), fn);

  async function findUser(db: Pick<PoolClient, "query">, id: string): Promise<{ id: string; email: string }> {
    const { rows } = await db.query<{ id: string; email: string }>(
      "SELECT id, lower(email) AS email FROM auth.users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
      [id],
    );
    if (!rows[0]) throw AppError.notFound("This login does not exist.");
    return rows[0];
  }

  // --- Portal users ---------------------------------------------------------

  router.get("/users", async (_req, res) => {
    const { rows } = await pool.query<{ email: string }>(
      `SELECT u.id, u.email, u.created_at, u.last_sign_in_at,
              ARRAY(SELECT r.role::text FROM public.user_roles r WHERE r.user_id = u.id ORDER BY 1) AS roles,
              coalesce((SELECT max(nullif(trim(r.username), '')) FROM public.user_roles r WHERE r.user_id = u.id),
                       nullif(trim(u.raw_user_meta_data->>'username'), ''),
                       nullif(trim(u.raw_user_meta_data->>'full_name'), '')) AS username
         FROM auth.users u
        WHERE u.email IS NOT NULL AND u.deleted_at IS NULL
          AND lower(u.email) NOT LIKE $1 AND lower(u.email) NOT LIKE $2
        ORDER BY u.email`,
      [`%${EMPLOYEE_DOMAIN}`, `%${LABOUR_DOMAIN}`],
    );
    res.json({ users: rows.map((u) => ({ ...u, blocked: DEMO_EMAILS.has(u.email.toLowerCase()) })) });
  });

  router.post("/users", async (req, res) => {
    const actor = authOf(req).identity;
    const input = createUserSchema.parse(req.body);
    const raw = input.login.toLowerCase();
    const email = raw.includes("@") ? raw : `${raw}${PORTAL_DOMAIN}`;
    if (!z.email().safeParse(email).success) throw AppError.badRequest("The login ID may not contain spaces or special characters.");
    if (DEMO_EMAILS.has(email)) throw AppError.badRequest("This name belonged to a demo login. Please choose another one.");
    if (email.endsWith(EMPLOYEE_DOMAIN) || email.endsWith(LABOUR_DOMAIN)) {
      throw AppError.badRequest("Employee and labour billing logins are created on their own tabs.");
    }
    const hash = await hashPassword(input.password);
    const id = randomUUID();
    await change(actor, async (db) => {
      const taken = await db.query("SELECT 1 FROM auth.users WHERE lower(email) = $1", [email]);
      if (taken.rowCount) throw AppError.conflict("A login with this name already exists.");
      await db.query(
        `INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data,
                                 raw_user_meta_data, is_super_admin, created_at, updated_at)
         VALUES ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', $2, $3, now(),
                 '{"provider":"email","providers":["email"]}'::jsonb, $4, false, now(), now())`,
        [id, email, hash, { username: input.name, emp_code: email.split("@")[0], role: input.role }],
      );
      await db.query("INSERT INTO public.user_roles (user_id, role, username) VALUES ($1, $2, $3)", [id, input.role, input.name]);
      await logAuthEvent(db, actor, "create_user", { id, name: email }, { role: input.role });
    });
    res.status(201).json({ id, email });
  });

  router.put("/users/:id/role", async (req, res) => {
    const actor = authOf(req).identity;
    const id = idSchema.parse(req.params.id);
    const { role } = z.object({ role: roleSchema }).parse(req.body);
    if (id === actor.id) throw AppError.badRequest("You cannot change your own role.");
    await change(actor, async (db) => {
      const user = await findUser(db, id);
      if (user.email.endsWith(LABOUR_DOMAIN)) throw AppError.badRequest("Labour billing logins do not have a role.");
      const old = await db.query<{ role: string; username: string | null }>(
        "DELETE FROM public.user_roles WHERE user_id = $1 RETURNING role::text, username",
        [id],
      );
      const code = employeeCodeFromEmail(user.email);
      const username = old.rows.find((r) => r.username?.trim())?.username ?? code;
      await db.query("INSERT INTO public.user_roles (user_id, role, username) VALUES ($1, $2, $3)", [id, role, username]);
      await db.query(
        "UPDATE auth.users SET raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('role', $2::text), updated_at = now() WHERE id = $1",
        [id, role],
      );
      // As before: a new role starts with that role's modules.
      const cleared = await db.query("DELETE FROM public.user_module_permissions WHERE user_id = $1 OR upper(trim(emp_code)) = ANY($2)", [
        id,
        code ? codeVariants(code) : [],
      ]);
      await logAuthEvent(db, actor, "change_role", { id, name: user.email }, {
        from: old.rows.map((r) => r.role),
        to: role,
        modulePermissionsCleared: cleared.rowCount,
      });
    });
    res.status(204).end();
  });

  router.post("/users/:id/password", async (req, res) => {
    const { identity: actor, sessionId } = authOf(req);
    const id = idSchema.parse(req.params.id);
    const { newPassword } = z.object({ newPassword: newPasswordSchema }).parse(req.body);
    const hash = await hashPassword(newPassword);
    await change(actor, async (db) => {
      const user = await findUser(db, id);
      if (DEMO_EMAILS.has(user.email)) throw AppError.conflict("Demo logins are switched off. Create a personal login instead.");
      if (user.email.endsWith(LABOUR_DOMAIN)) throw AppError.badRequest("Reset this password on the labour billing tab.");
      const code = employeeCodeFromEmail(user.email);
      if (code) {
        if (!(await setEmployeePassword(db, code, hash))) throw AppError.notFound(`Employee ${code} was not found in any HR employee table.`);
      } else {
        await db.query("UPDATE auth.users SET encrypted_password = $2, updated_at = now() WHERE id = $1", [id, hash]);
      }
      await sessions.revokeUser(db, id, sessionId);
      await logAuthEvent(db, actor, "reset_password", { id, name: user.email });
    });
    res.status(204).end();
  });

  router.delete("/users/:id", async (req, res) => {
    const actor = authOf(req).identity;
    const id = idSchema.parse(req.params.id);
    if (id === actor.id) throw AppError.badRequest("You cannot delete your own account.");
    await change(actor, async (db) => {
      const user = await findUser(db, id);
      try {
        await db.query("DELETE FROM auth.users WHERE id = $1", [id]);
      } catch (err) {
        if ((err as { code?: string }).code === "23503") {
          throw AppError.conflict("This login has saved records (for example journal entries), so it cannot be deleted. Reset its password instead.");
        }
        throw err;
      }
      const code = employeeCodeFromEmail(user.email);
      if (code) await setEmployeePassword(db, code, null);
      await logAuthEvent(db, actor, "delete_user", { id, name: user.email });
    });
    res.status(204).end();
  });

  // --- Employees --------------------------------------------------------------

  router.get("/employee-logins", async (_req, res) => {
    const [employees, logins] = await Promise.all([
      pool.query(`SELECT * FROM (${EMPLOYEE_LOGINS_SQL}) e ORDER BY emp_code`),
      pool.query(
        `SELECT u.id, lower(u.email) AS email, u.last_sign_in_at,
                ARRAY(SELECT r.role::text FROM public.user_roles r WHERE r.user_id = u.id ORDER BY 1) AS roles
           FROM auth.users u WHERE lower(u.email) LIKE $1 AND u.deleted_at IS NULL ORDER BY u.email`,
        [`%${EMPLOYEE_DOMAIN}`],
      ),
    ]);
    res.json({ employees: employees.rows, logins: logins.rows });
  });

  router.post("/employees/:code/password", async (req, res) => {
    const { identity: actor, sessionId } = authOf(req);
    const code = codeSchema.parse(req.params.code);
    const { newPassword } = z.object({ newPassword: newPasswordSchema }).parse(req.body);
    const hash = await hashPassword(newPassword);
    await change(actor, async (db) => {
      if (!(await setEmployeePassword(db, code, hash))) throw AppError.notFound(`Employee ${code} was not found in any HR employee table.`);
      for (const id of await loginsOfEmployee(db, code)) await sessions.revokeUser(db, id, sessionId);
      await logAuthEvent(db, actor, "reset_employee_password", { name: code });
    });
    res.status(204).end();
  });

  /** Removes the login only; the HR record stays. */
  router.delete("/employees/:code/login", async (req, res) => {
    const actor = authOf(req).identity;
    const code = codeSchema.parse(req.params.code);
    await change(actor, async (db) => {
      if ((await findEmployees(db, code)).length === 0) throw AppError.notFound(`Employee ${code} was not found in any HR employee table.`);
      const ids = await loginsOfEmployee(db, code);
      if (ids.includes(actor.id)) throw AppError.badRequest("You cannot delete your own account.");
      await setEmployeePassword(db, code, null);
      // The account row stays (other records may point to it); without an HR password nobody can sign in with it.
      for (const id of ids) await sessions.revokeUser(db, id);
      await logAuthEvent(db, actor, "delete_employee_login", { name: code });
    });
    res.status(204).end();
  });

  async function loginsOfEmployee(db: PoolClient, code: string): Promise<string[]> {
    const { rows } = await db.query<{ id: string }>("SELECT id FROM auth.users WHERE lower(email) = ANY($1)", [
      codeVariants(code).map((c) => `${c}${EMPLOYEE_DOMAIN}`.toLowerCase()),
    ]);
    return rows.map((r) => r.id);
  }

  // --- Labour billing (NMR) logins ----------------------------------------------

  router.get("/labour-logins", async (_req, res) => {
    const { rows } = await pool.query("SELECT s_no, username, last_sign_in_at, updated_at FROM public.labour_billing_login ORDER BY s_no");
    res.json({ logins: rows });
  });

  router.post("/labour-logins", async (req, res) => {
    const actor = authOf(req).identity;
    const input = z.object({ username: z.string().trim().min(1).max(100), password: newPasswordSchema }).parse(req.body);
    const salt = newSalt();
    const hash = await hashLabourPassword(input.password, salt);
    const sNo = await change(actor, async (db) => {
      await db.query("LOCK TABLE public.labour_billing_login IN SHARE ROW EXCLUSIVE MODE");
      const { rows } = await db.query<{ s_no: number; username: string }>("SELECT s_no, username FROM public.labour_billing_login");
      if (rows.some((r) => labourSlug(r.username) === labourSlug(input.username))) {
        throw AppError.conflict("A labour billing login with this name already exists.");
      }
      const next = Math.max(0, ...rows.map((r) => r.s_no)) + 1;
      await db.query(
        "INSERT INTO public.labour_billing_login (s_no, username, password_hash, salt, updated_at) VALUES ($1, $2, $3, $4, now())",
        [next, input.username, hash, salt],
      );
      await logAuthEvent(db, actor, "create_labour_login", { name: input.username });
      return next;
    });
    res.status(201).json({ s_no: sNo });
  });

  const sNoSchema = z.coerce.number().int().positive();

  async function endLabourSessions(db: PoolClient, username: string) {
    const { rows } = await db.query<{ id: string }>("SELECT id FROM auth.users WHERE lower(email) = $1", [
      `${labourSlug(username)}${LABOUR_DOMAIN}`,
    ]);
    for (const r of rows) await sessions.revokeUser(db, r.id);
  }

  router.post("/labour-logins/:sNo/password", async (req, res) => {
    const actor = authOf(req).identity;
    const sNo = sNoSchema.parse(req.params.sNo);
    const { newPassword } = z.object({ newPassword: newPasswordSchema }).parse(req.body);
    const salt = newSalt();
    const hash = await hashLabourPassword(newPassword, salt);
    await change(actor, async (db) => {
      const { rows } = await db.query<{ username: string }>(
        "UPDATE public.labour_billing_login SET password_hash = $2, salt = $3, updated_at = now() WHERE s_no = $1 RETURNING username",
        [sNo, hash, salt],
      );
      if (!rows[0]) throw AppError.notFound("This labour billing login does not exist.");
      await endLabourSessions(db, rows[0].username);
      await logAuthEvent(db, actor, "reset_labour_password", { name: rows[0].username });
    });
    res.status(204).end();
  });

  router.delete("/labour-logins/:sNo", async (req, res) => {
    const actor = authOf(req).identity;
    const sNo = sNoSchema.parse(req.params.sNo);
    await change(actor, async (db) => {
      const { rows } = await db.query<{ username: string }>("DELETE FROM public.labour_billing_login WHERE s_no = $1 RETURNING username", [sNo]);
      if (!rows[0]) throw AppError.notFound("This labour billing login does not exist.");
      await endLabourSessions(db, rows[0].username);
      await logAuthEvent(db, actor, "delete_labour_login", { name: rows[0].username });
    });
    res.status(204).end();
  });

  // --- Module permissions ---------------------------------------------------------

  router.get("/permissions", async (_req, res) => {
    const { rows } = await pool.query("SELECT emp_code, user_id, module_key, is_granted FROM public.user_module_permissions ORDER BY emp_code, module_key");
    res.json({ permissions: rows });
  });

  router.put("/permissions", async (req, res) => {
    const actor = authOf(req).identity;
    const input = permissionsSchema.parse(req.body);
    await change(actor, async (db) => {
      const user = input.userId ? await findUser(db, input.userId) : null;
      // An employee's code comes from the login. Codes typed for other logins are only a label.
      const linked = user ? employeeCodeFromEmail(user.email) : (input.empCode ?? null);
      const variants = linked ? codeVariants(linked) : [];
      const label = linked ? canonicalCode(linked) : (input.empCode?.toUpperCase() ?? user!.id);

      const removed = await db.query<{ module_key: string }>(
        "DELETE FROM public.user_module_permissions WHERE user_id = $1 OR upper(trim(emp_code)) = ANY($2) RETURNING module_key",
        [user?.id ?? null, variants],
      );
      const modules = [...new Set(input.modules ?? [])];
      if (modules.length) {
        await db.query(
          `INSERT INTO public.user_module_permissions (emp_code, user_id, module_key, is_granted, granted_by, updated_at)
           SELECT $1, $2, k, true, $3, now() FROM unnest($4::text[]) AS k`,
          [label, user?.id ?? null, actor.email, modules],
        );
      }
      await logAuthEvent(db, actor, input.modules ? "set_module_permissions" : "reset_module_permissions", { id: user?.id, name: user?.email ?? label }, {
        added: modules.filter((k) => !removed.rows.some((r) => r.module_key === k)),
        removed: removed.rows.map((r) => r.module_key).filter((k) => !modules.includes(k)),
      });
    });
    res.status(204).end();
  });

  return router;
}
