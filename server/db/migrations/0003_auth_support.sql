-- =============================================================================
-- 0003 Auth support tables for Express login (MIGRATION.md D7)
-- =============================================================================
-- Used from Phase 2. Created now so the schema is complete for Phase 1.
-- Schema erp_support: not part of Supabase, never mirrored.
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS erp_support;

-- Refresh tokens: only a SHA-256 hash is stored. Rotated on every use; reusing
-- an old token revokes the whole family (stolen-token detection).
CREATE TABLE IF NOT EXISTS erp_support.auth_refresh_tokens (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  family_id   uuid        NOT NULL,
  token_hash  text        NOT NULL UNIQUE,
  issued_at   timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  replaced_by uuid,
  user_agent  text,
  ip          inet
);
CREATE INDEX IF NOT EXISTS auth_refresh_tokens_user_idx   ON erp_support.auth_refresh_tokens (user_id);
CREATE INDEX IF NOT EXISTS auth_refresh_tokens_family_idx ON erp_support.auth_refresh_tokens (family_id);

-- Failed / successful login attempts, for rate limiting and lockout.
-- `identifier` is what was typed in the login box (lower-cased), never a password.
CREATE TABLE IF NOT EXISTS erp_support.login_attempts (
  id          bigserial   PRIMARY KEY,
  identifier  text        NOT NULL,
  ip          inet,
  succeeded   boolean     NOT NULL,
  reason      text,
  attempted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_attempts_identifier_idx ON erp_support.login_attempts (identifier, attempted_at DESC);
CREATE INDEX IF NOT EXISTS login_attempts_ip_idx         ON erp_support.login_attempts (ip, attempted_at DESC);
