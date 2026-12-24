import { Router, type CookieOptions, type Request, type Response } from "express";
import { parseCookie } from "cookie";
import { z } from "zod";
import { withTransaction, type Pool } from "../config/db.js";
import type { Env } from "../config/env.js";
import { authOf, dbUserOf, requireAuth } from "../middleware/auth.js";
import { AppError } from "../middleware/error.js";
import { logAuthEvent } from "../services/auth-events.js";
import { codeVariants, findEmployees, mayStaySignedIn, setEmployeePassword } from "../services/employees.js";
import { loadIdentity, type Identity } from "../services/identity.js";
import { login, withAttemptLimit } from "../services/login.js";
import { hashPassword, MAX_PASSWORD_BYTES, MIN_PASSWORD_LENGTH, verifyPassword } from "../services/passwords.js";
import type { ClientInfo, IssuedSession, SessionService } from "../services/sessions.js";

export const REFRESH_COOKIE = "vme_refresh";

export const newPasswordSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
  .refine((v) => Buffer.byteLength(v) <= MAX_PASSWORD_BYTES, `Password must be at most ${MAX_PASSWORD_BYTES} characters`);
const loginSchema = z.object({ login: z.string().trim().min(1).max(200), password: z.string().min(1).max(200) });
const changeSchema = z.object({ currentPassword: z.string().min(1).max(200), newPassword: newPasswordSchema });

const clientOf = (req: Request): ClientInfo => ({ ip: req.ip ?? null, userAgent: req.get("user-agent") ?? null });

/** What the browser may know about the signed-in user. */
export const publicUser = (i: Identity) => ({
  id: i.id,
  email: i.email,
  createdAt: i.createdAt,
  metadata: i.metadata,
  role: i.role,
  employeeCode: i.employeeCode,
  labour: i.labour,
  modules: i.modules,
});

export function authRoutes({ pool, env, sessions }: { pool: Pool; env: Env; sessions: SessionService }): Router {
  const router = Router();
  const cookie: CookieOptions = {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/api/auth",
  };
  const readRefresh = (req: Request) => parseCookie(req.headers.cookie ?? "")[REFRESH_COOKIE];
  const clearRefresh = (res: Response) => res.clearCookie(REFRESH_COOKIE, cookie);
  const sendSession = async (res: Response, session: IssuedSession, identity: Identity, extra: object = {}) => {
    res.cookie(REFRESH_COOKIE, session.refreshToken, { ...cookie, expires: session.refreshExpiresAt });
    res.setHeader("Cache-Control", "no-store");
    res.json({
      accessToken: await sessions.signAccessToken(session.userId, session.sessionId),
      expiresIn: sessions.accessSeconds,
      user: publicUser(identity),
      ...extra,
    });
  };

  router.post("/login", async (req, res) => {
    const result = await login(pool, sessions, loginSchema.parse(req.body), clientOf(req));
    await sendSession(res, result.session, result.identity, { kind: result.kind, employeeKind: result.employeeKind });
  });

  router.post("/refresh", async (req, res) => {
    const token = readRefresh(req);
    if (!token) throw AppError.unauthorized();
    try {
      const session = await sessions.rotate(token, clientOf(req));
      const identity = await loadIdentity(pool, session.userId);
      const blocked = !identity || (identity.employeeCode && !(await mayStaySignedIn(pool, identity.employeeCode)));
      if (blocked) {
        await sessions.revoke(pool, session.sessionId);
        throw AppError.unauthorized("This login can no longer be used.");
      }
      await sendSession(res, session, identity);
    } catch (err) {
      // Keep the cookie during an outage: the person is still signed in.
      if (err instanceof AppError && err.status === 401) clearRefresh(res);
      throw err;
    }
  });

  router.post("/logout", async (req, res) => {
    const token = readRefresh(req);
    if (token) await sessions.revokeByToken(token);
    clearRefresh(res);
    res.status(204).end();
  });

  router.use(requireAuth(pool, sessions));

  router.get("/me", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ user: publicUser(authOf(req).identity) });
  });

  /** For the hint on My Settings: is the password still the employee code HR started with? */
  router.get("/password-status", async (req, res) => {
    const { employeeCode } = authOf(req).identity;
    let isDefault = false;
    if (employeeCode) {
      const stored = (await findEmployees(pool, employeeCode)).find((r) => r.password)?.password;
      for (const code of codeVariants(employeeCode)) isDefault ||= await verifyPassword(code, stored);
    }
    res.json({ isDefault });
  });

  router.post("/change-password", async (req, res) => {
    const { identity, sessionId } = authOf(req);
    const { currentPassword, newPassword } = changeSchema.parse(req.body);
    if (identity.labour) throw AppError.forbidden("Labour billing passwords are changed by an administrator.");

    await withAttemptLimit(pool, `change:${identity.id}`, req.ip ?? null, () =>
      withTransaction(pool, dbUserOf(identity), async (db) => {
        const stored = identity.employeeCode
          ? (await findEmployees(db, identity.employeeCode)).find((r) => r.password)?.password
          : (await db.query<{ p: string | null }>("SELECT encrypted_password AS p FROM auth.users WHERE id = $1", [identity.id])).rows[0]?.p;
        if (!(await verifyPassword(currentPassword, stored))) {
          throw new AppError(400, "WRONG_CURRENT_PASSWORD", "The current password is not correct.");
        }
        const hash = await hashPassword(newPassword);
        if (identity.employeeCode) await setEmployeePassword(db, identity.employeeCode, hash);
        else await db.query("UPDATE auth.users SET encrypted_password = $2, updated_at = now() WHERE id = $1", [identity.id, hash]);
        await logAuthEvent(db, identity, "change_own_password", { id: identity.id, name: identity.email });
        await sessions.revokeUser(db, identity.id, sessionId);
      }),
    );
    res.status(204).end();
  });

  return router;
}
