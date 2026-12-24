-- =============================================================================
-- 0000 Supabase compatibility layer for plain PostgreSQL 17
-- =============================================================================
-- Purpose: let the Supabase `public` schema (0001, copied verbatim from the
-- live dump) load and run UNCHANGED: its functions, defaults, triggers and
-- policies call auth.uid(), auth.jwt(), extensions.crypt(), and reference
-- auth.users and the anon / authenticated / service_role roles.
--
-- Nothing here is part of `public`. Supabase-only features that are not
-- needed (storage, realtime, GoTrue internals) are not recreated.
--
-- auth.users / auth.identities follow Supabase's column names and types so
-- that functions selecting or inserting them work; this will be checked
-- against the auth schema in the live export when it arrives (MIGRATION.md Q1).
-- =============================================================================

-- --- Roles used by GRANT ... TO and CREATE POLICY ... TO in the Supabase DDL --
-- NOLOGIN: nobody connects as these. Express connects as the schema owner and
-- enforces permissions itself (MIGRATION.md D3).
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN NOINHERIT', r);
    END IF;
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- --- Extensions in schema `extensions`, as on Supabase ----------------------
-- Function bodies call extensions.crypt() / extensions.gen_salt(), and two
-- column defaults call extensions.uuid_generate_v4(), all schema-qualified.
CREATE SCHEMA IF NOT EXISTS extensions;
GRANT USAGE ON SCHEMA extensions TO anon, authenticated, service_role;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;

-- Supabase's database-level search_path; some function bodies call pgcrypto
-- functions unqualified and rely on it.
DO $$
BEGIN
  EXECUTE format('ALTER DATABASE %I SET search_path TO "$user", public, extensions', current_database());
END
$$;

-- --- auth schema -------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS auth;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;

-- Same columns, types and defaults as Supabase GoTrue's auth.users.
-- Ids are the SAME uuids as in Supabase (copied from the export), because
-- user_roles, user_module_permissions and ~10 other FKs point here.
CREATE TABLE IF NOT EXISTS auth.users (
  instance_id                 uuid,
  id                          uuid NOT NULL,
  aud                         character varying(255),
  role                        character varying(255),
  email                       character varying(255),
  encrypted_password          character varying(255),
  email_confirmed_at          timestamp with time zone,
  invited_at                  timestamp with time zone,
  confirmation_token          character varying(255),
  confirmation_sent_at        timestamp with time zone,
  recovery_token              character varying(255),
  recovery_sent_at            timestamp with time zone,
  email_change_token_new      character varying(255),
  email_change                character varying(255),
  email_change_sent_at        timestamp with time zone,
  last_sign_in_at             timestamp with time zone,
  raw_app_meta_data           jsonb,
  raw_user_meta_data          jsonb,
  is_super_admin              boolean,
  created_at                  timestamp with time zone,
  updated_at                  timestamp with time zone,
  phone                       text DEFAULT NULL::character varying,
  phone_confirmed_at          timestamp with time zone,
  phone_change                text DEFAULT ''::character varying,
  phone_change_token          character varying(255) DEFAULT ''::character varying,
  phone_change_sent_at        timestamp with time zone,
  confirmed_at                timestamp with time zone GENERATED ALWAYS AS (LEAST(email_confirmed_at, phone_confirmed_at)) STORED,
  email_change_token_current  character varying(255) DEFAULT ''::character varying,
  email_change_confirm_status smallint DEFAULT 0,
  banned_until                timestamp with time zone,
  reauthentication_token      character varying(255) DEFAULT ''::character varying,
  reauthentication_sent_at    timestamp with time zone,
  is_sso_user                 boolean DEFAULT false NOT NULL,
  deleted_at                  timestamp with time zone,
  is_anonymous                boolean DEFAULT false NOT NULL,
  CONSTRAINT users_pkey PRIMARY KEY (id),
  CONSTRAINT users_phone_key UNIQUE (phone),
  CONSTRAINT users_email_change_confirm_status_check CHECK (email_change_confirm_status >= 0 AND email_change_confirm_status <= 2)
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_partial_key ON auth.users (email) WHERE (is_sso_user = false);
CREATE INDEX IF NOT EXISTS users_instance_id_email_idx ON auth.users (instance_id, lower((email)::text));
CREATE INDEX IF NOT EXISTS users_instance_id_idx ON auth.users (instance_id);
COMMENT ON TABLE auth.users IS 'Local copy of Supabase auth.users (same ids). Login is handled by Express.';

-- Some provisioning functions insert identity rows next to users.
CREATE TABLE IF NOT EXISTS auth.identities (
  provider_id     text NOT NULL,
  user_id         uuid NOT NULL,
  identity_data   jsonb NOT NULL,
  provider        text NOT NULL,
  last_sign_in_at timestamp with time zone,
  created_at      timestamp with time zone,
  updated_at      timestamp with time zone,
  email           text GENERATED ALWAYS AS (lower((identity_data ->> 'email'::text))) STORED,
  id              uuid DEFAULT gen_random_uuid() NOT NULL,
  CONSTRAINT identities_pkey PRIMARY KEY (id),
  CONSTRAINT identities_provider_id_provider_unique UNIQUE (provider_id, provider),
  CONSTRAINT identities_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS identities_user_id_idx ON auth.identities (user_id);
CREATE INDEX IF NOT EXISTS identities_email_idx ON auth.identities (email text_pattern_ops);

-- Same definitions as Supabase. Express fills the settings per transaction
-- with set_config(..., true) (see config/db.ts withTransaction), so they are
-- empty outside a request and never leak between pooled connections.
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE
AS $$
  SELECT coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;

CREATE OR REPLACE FUNCTION auth.role() RETURNS text
LANGUAGE sql STABLE
AS $$
  SELECT coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
  )::text
$$;

CREATE OR REPLACE FUNCTION auth.email() RETURNS text
LANGUAGE sql STABLE
AS $$
  SELECT coalesce(
    nullif(current_setting('request.jwt.claim.email', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email')
  )::text
$$;

CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb
LANGUAGE sql STABLE
AS $$
  SELECT coalesce(
    nullif(current_setting('request.jwt.claim', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')
  )::jsonb
$$;

GRANT EXECUTE ON FUNCTION auth.uid(), auth.role(), auth.email(), auth.jwt() TO anon, authenticated, service_role;

-- --- Realtime publication ----------------------------------------------------
-- The dump may contain "ALTER PUBLICATION supabase_realtime ADD TABLE ...".
-- An empty publication lets those statements apply. Nothing consumes it:
-- realtime is replaced by Express server-sent events (MIGRATION.md D9).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
END
$$;
