-- =============================================================================
-- 0002 Dual-write outbox (MIGRATION.md D6, owner-approved Q4)
-- =============================================================================
-- Lives in schema erp_support so `public` stays identical to Supabase.
-- Exists ONLY in PostgreSQL 17; never mirrored.
--
-- How it works (wired up in Phase 4, nothing is attached here):
--   * erp_support.sync_attach('public.some_table') adds an AFTER row trigger
--     that copies every INSERT / UPDATE / DELETE into sync_outbox, in the same
--     transaction as the change. Rows created by other triggers and RPCs
--     (journal lines, ledger balances, audit rows, serial numbers) are captured
--     too, with the ids and numbers PostgreSQL generated.
--   * The sync worker sends pending rows to Supabase in id order, grouped by
--     transaction, with retries. If the transaction rolls back, so do its
--     outbox rows: Supabase only ever sees committed data.
--   * Ordering: a later change to the same row waits for the earlier
--     transaction's row lock, so it always gets a larger outbox id.
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS erp_support;
COMMENT ON SCHEMA erp_support IS 'Support objects for the Express backend (outbox, auth tokens, migrations). Not part of the Supabase schema; never mirrored.';

CREATE TABLE IF NOT EXISTS erp_support.sync_outbox (
  id              bigserial PRIMARY KEY,
  txid            xid8        NOT NULL DEFAULT pg_current_xact_id(),
  table_schema    text        NOT NULL,
  table_name      text        NOT NULL,
  op              text        NOT NULL CHECK (op IN ('INSERT', 'UPDATE', 'DELETE')),
  pk              jsonb       NOT NULL,   -- {"id": "..."}; composite keys have several entries
  row_data        jsonb,                  -- full row after the change; NULL for DELETE
  actor_id        uuid,                   -- auth.uid() of the request, for the mirror's audit
  created_at      timestamptz NOT NULL DEFAULT clock_timestamp(),
  status          text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'dead')),
  attempts        integer     NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error      text,
  sent_at         timestamptz
);

-- The worker reads "pending and due" in id order.
CREATE INDEX IF NOT EXISTS sync_outbox_pending_idx
  ON erp_support.sync_outbox (id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS sync_outbox_dead_idx
  ON erp_support.sync_outbox (id) WHERE status = 'dead';
CREATE INDEX IF NOT EXISTS sync_outbox_txid_idx
  ON erp_support.sync_outbox (txid);

-- Row trigger. TG_ARGV holds the table's primary-key column names (filled in
-- by sync_attach), so the key is captured without a catalog lookup per row.
-- Skipped when erp.sync_skip = 'on' (used by the one-time data load, whose
-- rows already exist in Supabase).
CREATE OR REPLACE FUNCTION erp_support.sync_capture() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  rec      jsonb;
  pk       jsonb := '{}'::jsonb;
  col      text;
  actor    text;
BEGIN
  IF coalesce(current_setting('erp.sync_skip', true), '') = 'on' THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    rec := to_jsonb(OLD);
  ELSE
    rec := to_jsonb(NEW);
  END IF;

  FOREACH col IN ARRAY TG_ARGV LOOP
    pk := pk || jsonb_build_object(col, rec -> col);
  END LOOP;

  actor := nullif(current_setting('request.jwt.claim.sub', true), '');

  INSERT INTO erp_support.sync_outbox (table_schema, table_name, op, pk, row_data, actor_id)
  VALUES (TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_OP, pk,
          CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE rec END,
          actor::uuid);
  RETURN NULL; -- AFTER trigger: return value ignored
END;
$$;

-- Attach / detach capture on one table. Named zz_* so it runs after the
-- table's own AFTER triggers (PostgreSQL fires them in name order).
CREATE OR REPLACE FUNCTION erp_support.sync_attach(target regclass) RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  pk_cols text[];
BEGIN
  SELECT array_agg(a.attname::text ORDER BY array_position(i.indkey::int2[], a.attnum))
    INTO pk_cols
    FROM pg_index i
    JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
   WHERE i.indrelid = target AND i.indisprimary;

  IF pk_cols IS NULL THEN
    RAISE EXCEPTION 'sync_attach: % has no primary key; it cannot be mirrored by key', target;
  END IF;

  EXECUTE format('DROP TRIGGER IF EXISTS zz_sync_capture ON %s', target);
  EXECUTE format(
    'CREATE TRIGGER zz_sync_capture AFTER INSERT OR UPDATE OR DELETE ON %s '
    'FOR EACH ROW EXECUTE FUNCTION erp_support.sync_capture(%s)',
    target,
    (SELECT string_agg(quote_literal(c), ', ') FROM unnest(pk_cols) AS c)
  );
END;
$$;

CREATE OR REPLACE FUNCTION erp_support.sync_detach(target regclass) RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  EXECUTE format('DROP TRIGGER IF EXISTS zz_sync_capture ON %s', target);
END;
$$;
