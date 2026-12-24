import { createHash, randomBytes, randomUUID } from "node:crypto";
import { SignJWT, errors as joseErrors, jwtVerify } from "jose";
import type { Pool, PoolClient } from "../config/db.js";
import { withTransaction } from "../config/db.js";
import type { Env } from "../config/env.js";
import { AppError } from "../middleware/error.js";

type Db = Pick<Pool | PoolClient, "query">;
/**
 * Two tabs, or a retry after a lost answer, can send the same refresh token twice.
 * Within this time that is not treated as theft.
 */
const REUSE_GRACE_SECONDS = 15;
const ISSUER = "vme-erp-api";

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

export interface ClientInfo {
  ip: string | null;
  userAgent: string | null;
}
export interface IssuedSession {
  userId: string;
  sessionId: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

export class SessionService {
  private readonly key: Uint8Array;
  readonly accessSeconds: number;
  private readonly refreshDays: number;

  constructor(
    private readonly pool: Pool,
    env: Pick<Env, "AUTH_JWT_SECRET" | "ACCESS_TOKEN_MINUTES" | "REFRESH_TOKEN_DAYS">,
  ) {
    this.key = env.AUTH_JWT_SECRET ? new TextEncoder().encode(env.AUTH_JWT_SECRET) : randomBytes(48);
    this.accessSeconds = env.ACCESS_TOKEN_MINUTES * 60;
    this.refreshDays = env.REFRESH_TOKEN_DAYS;
  }

  signAccessToken(userId: string, sessionId: string): Promise<string> {
    return new SignJWT({ sid: sessionId })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(userId)
      .setIssuer(ISSUER)
      .setIssuedAt()
      .setExpirationTime(`${this.accessSeconds}s`)
      .sign(this.key);
  }

  async readAccessToken(token: string): Promise<{ userId: string; sessionId: string }> {
    try {
      const { payload } = await jwtVerify(token, this.key, { issuer: ISSUER, algorithms: ["HS256"] });
      if (typeof payload.sub !== "string" || typeof payload.sid !== "string") throw AppError.unauthorized();
      return { userId: payload.sub, sessionId: payload.sid };
    } catch (err) {
      if (err instanceof joseErrors.JOSEError) throw AppError.unauthorized("Your session has expired. Please sign in again.");
      throw err;
    }
  }

  private async insertToken(db: Db, userId: string, sessionId: string, client: ClientInfo) {
    const refreshToken = randomBytes(32).toString("base64url");
    const refreshExpiresAt = new Date(Date.now() + this.refreshDays * 86_400_000);
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO erp_support.auth_refresh_tokens (user_id, family_id, token_hash, expires_at, user_agent, ip)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [userId, sessionId, sha256(refreshToken), refreshExpiresAt, client.userAgent?.slice(0, 300) ?? null, client.ip],
    );
    return { tokenId: rows[0]!.id, issued: { userId, sessionId, refreshToken, refreshExpiresAt } satisfies IssuedSession };
  }

  async create(db: Db, userId: string, client: ClientInfo): Promise<IssuedSession> {
    return (await this.insertToken(db, userId, randomUUID(), client)).issued;
  }

  /** Swaps a refresh token for a new one. Using an old token again ends the whole session. */
  async rotate(refreshToken: string, client: ClientInfo): Promise<IssuedSession> {
    const result = await withTransaction(this.pool, null, async (db) => {
      const { rows } = await db.query<{
        id: string; user_id: string; family_id: string; revoked: boolean; expired: boolean; in_grace: boolean;
      }>(
        `SELECT id, user_id, family_id, revoked_at IS NOT NULL AS revoked, expires_at <= now() AS expired,
                (replaced_by IS NOT NULL AND revoked_at > now() - make_interval(secs => $2)) AS in_grace
           FROM erp_support.auth_refresh_tokens WHERE token_hash = $1 FOR UPDATE`,
        [sha256(refreshToken), REUSE_GRACE_SECONDS],
      );
      const row = rows[0];
      if (!row || row.expired) return null;
      if (row.revoked && !(row.in_grace && (await this.isLive(db, row.family_id)))) {
        await this.revoke(db, row.family_id);
        return null; // committed on purpose: the revocation must stay
      }
      const { tokenId, issued } = await this.insertToken(db, row.user_id, row.family_id, client);
      if (!row.revoked) {
        await db.query("UPDATE erp_support.auth_refresh_tokens SET revoked_at = now(), replaced_by = $2 WHERE id = $1", [
          row.id,
          tokenId,
        ]);
      }
      return issued;
    });
    if (!result) throw AppError.unauthorized("Your session has ended. Please sign in again.");
    return result;
  }

  async isLive(db: Db, sessionId: string): Promise<boolean> {
    const { rowCount } = await db.query(
      `SELECT 1 FROM erp_support.auth_refresh_tokens
        WHERE family_id = $1 AND revoked_at IS NULL AND expires_at > now() LIMIT 1`,
      [sessionId],
    );
    return Boolean(rowCount);
  }

  async revoke(db: Db, sessionId: string): Promise<void> {
    await db.query("UPDATE erp_support.auth_refresh_tokens SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL", [
      sessionId,
    ]);
  }

  async revokeByToken(refreshToken: string): Promise<void> {
    await this.pool.query(
      `UPDATE erp_support.auth_refresh_tokens SET revoked_at = now()
        WHERE revoked_at IS NULL
          AND family_id = (SELECT family_id FROM erp_support.auth_refresh_tokens WHERE token_hash = $1)`,
      [sha256(refreshToken)],
    );
  }

  /** Ends all sessions of a user, except (optionally) the one in use. */
  async revokeUser(db: Db, userId: string, exceptSessionId?: string): Promise<void> {
    await db.query(
      `UPDATE erp_support.auth_refresh_tokens SET revoked_at = now()
        WHERE user_id = $1 AND revoked_at IS NULL AND ($2::uuid IS NULL OR family_id <> $2)`,
      [userId, exceptSessionId ?? null],
    );
  }

  /** Removes old rows. Safe to run at any time. */
  async cleanUp(): Promise<void> {
    await this.pool.query("DELETE FROM erp_support.auth_refresh_tokens WHERE expires_at < now() - interval '7 days'");
    await this.pool.query("DELETE FROM erp_support.login_attempts WHERE attempted_at < now() - interval '30 days'");
  }
}
