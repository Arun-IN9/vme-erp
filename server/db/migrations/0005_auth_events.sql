-- =============================================================================
-- 0005 Log of login administration (Phase 2, docs/phase-2-plan.md step 2.5)
-- =============================================================================
-- Who created, changed or deleted a login, and when. Never contains passwords.
-- Schema erp_support: not part of Supabase, never mirrored.
-- actor_id / target_id have no foreign key on purpose: the log must survive the
-- deletion of a login.
-- =============================================================================

CREATE TABLE IF NOT EXISTS erp_support.auth_events (
  id          bigserial   PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_id    uuid,
  actor_email text,
  action      text        NOT NULL,
  target_id   uuid,
  target      text,
  details     jsonb       NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS auth_events_time_idx   ON erp_support.auth_events (occurred_at DESC);
CREATE INDEX IF NOT EXISTS auth_events_target_idx ON erp_support.auth_events (target_id, occurred_at DESC);
