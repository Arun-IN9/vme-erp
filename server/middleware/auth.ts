import type { Request, RequestHandler } from "express";
import type { DbUser, Pool } from "../config/db.js";
import type { Role } from "../config/permissions.js";
import { loadIdentity, type Identity } from "../services/identity.js";
import type { SessionService } from "../services/sessions.js";
import { AppError } from "./error.js";

export interface AuthContext {
  identity: Identity;
  sessionId: string;
}
const contexts = new WeakMap<Request, AuthContext>();

/** The signed-in user. Only valid behind requireAuth. */
export function authOf(req: Request): AuthContext {
  const ctx = contexts.get(req);
  if (!ctx) throw AppError.unauthorized();
  return ctx;
}

/** What the database should see as auth.uid() / auth.jwt(). */
export const dbUserOf = (i: Identity): DbUser => ({ id: i.id, email: i.email, user_metadata: i.metadata });

/**
 * Checks the access token, that its session was not ended, and loads the user
 * and roles fresh, so logout, role changes and deleted logins work at once.
 */
export function requireAuth(pool: Pool, sessions: SessionService): RequestHandler {
  return async (req, _res, next) => {
    const token = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? "")?.[1];
    if (!token) throw AppError.unauthorized();
    const { userId, sessionId } = await sessions.readAccessToken(token);
    if (!(await sessions.isLive(pool, sessionId))) throw AppError.unauthorized("Your session has ended. Please sign in again.");
    const identity = await loadIdentity(pool, userId);
    if (!identity) throw AppError.unauthorized("This login can no longer be used.");
    contexts.set(req, { identity, sessionId });
    next();
  };
}

export function requireRole(roles: readonly Role[]): RequestHandler {
  return (req, _res, next) => {
    const { role } = authOf(req).identity;
    if (!role || !roles.includes(role)) throw AppError.forbidden();
    next();
  };
}
