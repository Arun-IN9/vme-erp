import type { Pool, PoolClient } from "../config/db.js";
import type { Identity } from "./identity.js";

/** Logs a change to a login. Never pass a password or a hash in details. */
export async function logAuthEvent(
  db: Pick<Pool | PoolClient, "query">,
  actor: Pick<Identity, "id" | "email">,
  action: string,
  target: { id?: string | null; name: string },
  details: Record<string, unknown> = {},
): Promise<void> {
  await db.query(
    "INSERT INTO erp_support.auth_events (actor_id, actor_email, action, target_id, target, details) VALUES ($1, $2, $3, $4, $5, $6)",
    [actor.id, actor.email, action, target.id ?? null, target.name, details],
  );
}
