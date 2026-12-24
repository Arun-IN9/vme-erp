-- =============================================================================
-- Audit log (accounts & finance) + controlled fiscal period close / reopen
-- =============================================================================
-- Run after 20261215100000_drop_legacy_gl_triggers.sql. Safe to run more than once.
--
-- AUDIT LOG
--   * audit_events: one row per create / edit / delete on an audited table:
--     who (user, email, role), when, module, record, and for an edit every
--     changed field with its old and new value. A deleted record keeps a copy
--     of what was deleted. Nobody can edit or delete audit rows.
--   * audit_tables: the list of audited tables (module, display name, which
--     columns name the record). To audit another table later:
--       SELECT public.audit_enable_table('table', 'accounts', 'Display name', ARRAY['col1','col2']);
--   * Who can read it: Admin sees everything; Accounts sees accounts, purchase
--     and sales (not payroll). Everyone else sees nothing.
--   * A database function can attach a reason to its changes with
--       PERFORM set_config('app.audit_reason', 'text', true);
--
-- FISCAL PERIODS
--   * Only Admin or Accounts can change a month's status, through
--     set_fiscal_period_status(period, status, reason).
--   * Closing (Open -> Soft-Close -> Closed) goes in date order: a month cannot
--     be closed further than any earlier month.
--   * Reopening (moving back towards Open) needs a reason. Both are logged.
--   * Fiscal years / periods can no longer be edited or deleted directly;
--     years are added with create_fiscal_year (Admin or Accounts).
--   * The database refuses overlapping years or periods, a period outside its
--     year, and date changes on a period that already has entries.
--
-- Roles are read from public.user_roles (set by Admin > Users). Users with no
-- row there fall back to the demo logins admin@ / accounts@ / management@
-- precast.erp, as the app does. The user-editable user_metadata.role is not
-- trusted for these checks.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Role helpers
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.app_user_roles(p_uid UUID DEFAULT auth.uid())
RETURNS TEXT[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_roles TEXT[];
  v_email TEXT;
BEGIN
  IF p_uid IS NULL THEN
    RETURN ARRAY[]::TEXT[];
  END IF;

  IF to_regclass('public.user_roles') IS NOT NULL THEN
    EXECUTE 'SELECT array_agg(DISTINCT role::text) FROM public.user_roles WHERE user_id = $1'
      INTO v_roles USING p_uid;
  END IF;
  IF v_roles IS NOT NULL AND cardinality(v_roles) > 0 THEN
    RETURN v_roles;
  END IF;

  SELECT lower(email) INTO v_email FROM auth.users WHERE id = p_uid;
  RETURN CASE v_email
    WHEN 'admin@precast.erp'      THEN ARRAY['Admin']
    WHEN 'accounts@precast.erp'   THEN ARRAY['Accounts']
    WHEN 'management@precast.erp' THEN ARRAY['Management']
    ELSE ARRAY[]::TEXT[]
  END;
END;
$$;

CREATE OR REPLACE FUNCTION public.app_user_has_role(p_roles TEXT[])
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.app_user_roles() && p_roles;
$$;

REVOKE EXECUTE ON FUNCTION public.app_user_roles(UUID) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.app_user_has_role(TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_user_roles(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.app_user_has_role(TEXT[]) TO authenticated;


-- -----------------------------------------------------------------------------
-- 2. Tables
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_tables (
  table_name    TEXT PRIMARY KEY,
  module        TEXT NOT NULL CHECK (module IN ('accounts', 'purchase', 'sales', 'payroll')),
  display_name  TEXT NOT NULL,
  label_columns TEXT[] NOT NULL DEFAULT '{}',
  is_enabled    BOOLEAN NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_events (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_id       UUID,
  user_name     TEXT,
  user_email    TEXT,
  user_roles    TEXT[],
  module        TEXT NOT NULL,
  table_name    TEXT NOT NULL,
  record_id     TEXT,
  record_label  TEXT,
  action        TEXT NOT NULL CHECK (action IN ('INSERT', 'UPDATE', 'DELETE')),
  changes       JSONB,   -- UPDATE: {"column": {"old": .., "new": ..}, ...}
  row_data      JSONB,   -- INSERT: the new record; DELETE: the deleted record
  reason        TEXT,
  txid          BIGINT NOT NULL DEFAULT txid_current()
);

CREATE INDEX IF NOT EXISTS idx_audit_events_time   ON public.audit_events (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_record ON public.audit_events (table_name, record_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_user   ON public.audit_events (user_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_module ON public.audit_events (module, occurred_at DESC);


-- -----------------------------------------------------------------------------
-- 3. Read access by module; nobody writes directly
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.audit_can_view(p_module TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.app_user_has_role(ARRAY['Admin'])
      OR (public.app_user_has_role(ARRAY['Accounts']) AND p_module IN ('accounts', 'purchase', 'sales'));
$$;
REVOKE EXECUTE ON FUNCTION public.audit_can_view(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.audit_can_view(TEXT) TO authenticated;

ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_tables ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "audit_events_read" ON public.audit_events;
CREATE POLICY "audit_events_read" ON public.audit_events
  FOR SELECT TO authenticated USING (public.audit_can_view(module));

DROP POLICY IF EXISTS "audit_tables_read" ON public.audit_tables;
CREATE POLICY "audit_tables_read" ON public.audit_tables
  FOR SELECT TO authenticated USING (true);

REVOKE ALL ON public.audit_events FROM anon, authenticated;
REVOKE ALL ON public.audit_tables FROM anon, authenticated;
GRANT SELECT ON public.audit_events, public.audit_tables TO authenticated;

-- Users who appear in the log (for the page's user filter); same read rules
CREATE OR REPLACE VIEW public.audit_event_users WITH (security_invoker = true) AS
SELECT user_id, user_name, max(occurred_at) AS last_at, count(*) AS events
  FROM public.audit_events
 GROUP BY user_id, user_name;
REVOKE ALL ON public.audit_event_users FROM anon, authenticated;
GRANT SELECT ON public.audit_event_users TO authenticated;

-- Audit rows are permanent, even for the database owner
CREATE OR REPLACE FUNCTION public.guard_audit_events() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Audit log entries cannot be changed or deleted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_audit_events ON public.audit_events;
CREATE TRIGGER trg_guard_audit_events
BEFORE UPDATE OR DELETE ON public.audit_events
FOR EACH ROW EXECUTE FUNCTION public.guard_audit_events();

DROP TRIGGER IF EXISTS trg_guard_audit_events_truncate ON public.audit_events;
CREATE TRIGGER trg_guard_audit_events_truncate
BEFORE TRUNCATE ON public.audit_events
FOR EACH STATEMENT EXECUTE FUNCTION public.guard_audit_events();


-- -----------------------------------------------------------------------------
-- 4. The audit trigger
-- -----------------------------------------------------------------------------
-- Long text (attachments, images) is stored as "[N characters]" to keep the log small.
CREATE OR REPLACE FUNCTION public.audit_trim_value(v JSONB)
RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN v IS NULL THEN NULL
    WHEN jsonb_typeof(v) = 'string' AND length(v #>> '{}') > 500
      THEN to_jsonb('[' || length(v #>> '{}') || ' characters]')
    WHEN jsonb_typeof(v) IN ('object', 'array') AND length(v::TEXT) > 2000
      THEN to_jsonb('[' || jsonb_typeof(v) || ', ' || length(v::TEXT) || ' characters]')
    ELSE v
  END;
$$;

CREATE OR REPLACE FUNCTION public.audit_row_change() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  cfg       public.audit_tables%ROWTYPE;
  v_old     JSONB;
  v_new     JSONB;
  v_row     JSONB;
  v_changes JSONB := '{}'::JSONB;
  v_data    JSONB;
  v_key     TEXT;
  v_col     TEXT;
  v_parts   TEXT[] := ARRAY[]::TEXT[];
  v_label   TEXT;
  v_uid     UUID := auth.uid();
  v_name    TEXT;
  v_email   TEXT;
  -- Bookkeeping columns that are not business changes
  v_ignore  TEXT[] := ARRAY['updated_at', 'created_at', 'modified_at', 'last_updated',
                            'last_modified', 'audit_trail', 'search_vector'];
  v_fallback TEXT[] := ARRAY['entry_no', 'voucher_no', 'contra_no', 'imprest_no',
                             'invoice_number', 'invoice_no', 'bill_no', 'note_no',
                             'period_name', 'year_name', 'account_name', 'bank_name',
                             'vendor_name', 'name', 'emp_code', 'title'];
BEGIN
  SELECT * INTO cfg FROM public.audit_tables WHERE table_name = TG_TABLE_NAME;
  IF NOT FOUND OR NOT cfg.is_enabled THEN
    RETURN NULL;
  END IF;

  IF TG_OP IN ('UPDATE', 'DELETE') THEN v_old := to_jsonb(OLD); END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN v_new := to_jsonb(NEW); END IF;
  v_row := COALESCE(v_new, v_old);

  IF TG_OP = 'UPDATE' THEN
    FOR v_key IN SELECT jsonb_object_keys(v_new) LOOP
      CONTINUE WHEN v_key = ANY (v_ignore);
      IF (v_old -> v_key) IS DISTINCT FROM (v_new -> v_key) THEN
        v_changes := v_changes || jsonb_build_object(
          v_key, jsonb_build_object('old', public.audit_trim_value(v_old -> v_key),
                                    'new', public.audit_trim_value(v_new -> v_key)));
      END IF;
    END LOOP;
    IF v_changes = '{}'::JSONB THEN
      RETURN NULL;            -- only bookkeeping columns changed
    END IF;
  ELSE
    SELECT jsonb_object_agg(key, public.audit_trim_value(value))
      INTO v_data
      FROM jsonb_each(v_row);
  END IF;

  -- Record name: the configured columns (up to two), else a common one
  FOREACH v_col IN ARRAY cfg.label_columns LOOP
    IF NULLIF(trim(v_row ->> v_col), '') IS NOT NULL AND cardinality(v_parts) < 2 THEN
      v_parts := v_parts || left(trim(v_row ->> v_col), 120);
    END IF;
  END LOOP;
  IF cardinality(v_parts) > 0 THEN
    v_label := array_to_string(v_parts, ' · ');
  ELSE
    FOREACH v_col IN ARRAY v_fallback LOOP
      IF NULLIF(trim(v_row ->> v_col), '') IS NOT NULL THEN
        v_label := left(trim(v_row ->> v_col), 120);
        EXIT;
      END IF;
    END LOOP;
  END IF;

  IF v_uid IS NOT NULL THEN
    SELECT u.email,
           COALESCE(NULLIF(u.raw_user_meta_data ->> 'full_name', ''),
                    NULLIF(u.raw_user_meta_data ->> 'name', ''),
                    NULLIF(u.raw_user_meta_data ->> 'emp_code', ''),
                    u.email)
      INTO v_email, v_name
      FROM auth.users u
     WHERE u.id = v_uid;
  END IF;

  INSERT INTO public.audit_events (
    user_id, user_name, user_email, user_roles, module, table_name,
    record_id, record_label, action, changes, row_data, reason
  ) VALUES (
    v_uid,
    COALESCE(v_name, CASE WHEN v_uid IS NULL THEN 'System / database' ELSE 'Unknown user' END),
    v_email,
    public.app_user_roles(v_uid),
    cfg.module,
    TG_TABLE_NAME,
    v_row ->> 'id',
    v_label,
    TG_OP,
    CASE WHEN TG_OP = 'UPDATE' THEN v_changes END,
    CASE WHEN TG_OP <> 'UPDATE' THEN v_data END,
    NULLIF(trim(COALESCE(current_setting('app.audit_reason', true), '')), '')
  );
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.audit_row_change() FROM PUBLIC, anon, authenticated;


-- -----------------------------------------------------------------------------
-- 5. Register and attach
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.audit_enable_table(
  p_table TEXT, p_module TEXT, p_display TEXT, p_label_columns TEXT[] DEFAULT '{}'
) RETURNS BOOLEAN LANGUAGE plpgsql AS $$
BEGIN
  IF to_regclass('public.' || quote_ident(p_table)) IS NULL THEN
    RAISE NOTICE 'Audit: table % does not exist, skipped.', p_table;
    RETURN false;
  END IF;
  -- Only real tables can carry triggers (a view is audited through its table)
  IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                  WHERE n.nspname = 'public' AND c.relname = p_table AND c.relkind IN ('r', 'p')) THEN
    RAISE NOTICE 'Audit: % is a view, not a table, skipped.', p_table;
    DELETE FROM public.audit_tables WHERE table_name = p_table;
    RETURN false;
  END IF;

  INSERT INTO public.audit_tables (table_name, module, display_name, label_columns, is_enabled)
  VALUES (p_table, p_module, p_display, COALESCE(p_label_columns, '{}'), true)
  ON CONFLICT (table_name) DO UPDATE
    SET module = EXCLUDED.module, display_name = EXCLUDED.display_name,
        label_columns = EXCLUDED.label_columns, is_enabled = true;

  EXECUTE format('DROP TRIGGER IF EXISTS trg_audit ON public.%I', p_table);
  EXECUTE format('CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON public.%I '
                 'FOR EACH ROW EXECUTE FUNCTION public.audit_row_change()', p_table);
  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.audit_enable_table(TEXT, TEXT, TEXT, TEXT[]) FROM PUBLIC, anon, authenticated;

-- Accounts
SELECT public.audit_enable_table('ledger_accounts',    'accounts', 'Ledger',            ARRAY['account_code', 'account_name']);
SELECT public.audit_enable_table('bank_master',        'accounts', 'Bank account',      ARRAY['bank_name', 'account_number']);
SELECT public.audit_enable_table('fiscal_years',       'accounts', 'Fiscal year',       ARRAY['year_name']);
SELECT public.audit_enable_table('fiscal_periods',     'accounts', 'Fiscal period',     ARRAY['period_name']);
SELECT public.audit_enable_table('cost_centre_master', 'accounts', 'Cost centre',       ARRAY['cost_centre_id', 'cost_centre']);
SELECT public.audit_enable_table('journal_entries',    'accounts', 'Journal entry',     ARRAY['entry_no', 'entry_type']);
SELECT public.audit_enable_table('bank_vouchers',      'accounts', 'Bank voucher',      ARRAY['voucher_no', 'party_name']);
SELECT public.audit_enable_table('contra_vouchers',    'accounts', 'Contra voucher',    ARRAY['contra_no', 'contra_type']);
SELECT public.audit_enable_table('accounts_imprest',   'accounts', 'Imprest',           ARRAY['imprest_no', 'employee_name']);
-- Purchase
SELECT public.audit_enable_table('purchase_invoices',           'purchase', 'Vendor bill',             ARRAY['invoice_number', 'vendor_name']);
SELECT public.audit_enable_table('purchase_credit_debit_notes', 'purchase', 'Debit / credit note',     ARRAY['note_no', 'vendor_name']);
SELECT public.audit_enable_table('purchase_bill_allocations',   'purchase', 'Bill payment allocation', ARRAY['invoice_number', 'voucher_no']);
SELECT public.audit_enable_table('site_daily_suppliers',        'purchase', 'Vendor',                  ARRAY['vendor_name', 'name']);
SELECT public.audit_enable_table('subcontractor_master',        'purchase', 'Subcontractor',           ARRAY['name', 'agency_name']);
-- (nmr_labour_bills is a view over labour_bills_overall, so NMR bills are covered here)
SELECT public.audit_enable_table('labour_bills_overall',        'purchase', 'Labour / NMR bill',       ARRAY['bill_no', 'department']);
-- Sales
SELECT public.audit_enable_table('sales_invoices', 'sales', 'Sales invoice', ARRAY['invoice_no', 'customer_name']);
-- Payroll (visible to Admin only)
SELECT public.audit_enable_table('salary_records',          'payroll', 'Salary record',         ARRAY['emp_code', 'month']);
SELECT public.audit_enable_table('employee_salary_details', 'payroll', 'Salary master',         ARRAY['emp_code']);
SELECT public.audit_enable_table('employee_loans',          'payroll', 'Employee loan',         ARRAY['emp_code']);
SELECT public.audit_enable_table('employee_bank_details',   'payroll', 'Employee bank details', ARRAY['emp_code']);


-- -----------------------------------------------------------------------------
-- 6. Fiscal periods: integrity
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fiscal_years_no_overlap') THEN
    ALTER TABLE public.fiscal_years
      ADD CONSTRAINT fiscal_years_no_overlap
      EXCLUDE USING gist (daterange(start_date, end_date, '[]') WITH &&);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fiscal_periods_no_overlap') THEN
    ALTER TABLE public.fiscal_periods
      ADD CONSTRAINT fiscal_periods_no_overlap
      EXCLUDE USING gist (daterange(start_date, end_date, '[]') WITH &&);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.guard_fiscal_periods() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  v_ys DATE;
  v_ye DATE;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM public.journal_entries WHERE period_id = OLD.id) THEN
      RAISE EXCEPTION 'Period % has journal entries and cannot be deleted.', OLD.period_name;
    END IF;
    RETURN OLD;
  END IF;

  SELECT start_date, end_date INTO v_ys, v_ye FROM public.fiscal_years WHERE id = NEW.year_id;
  IF NEW.start_date < v_ys OR NEW.end_date > v_ye THEN
    RAISE EXCEPTION 'Period % (% to %) is outside its fiscal year (% to %).',
      NEW.period_name, NEW.start_date, NEW.end_date, v_ys, v_ye;
  END IF;

  IF TG_OP = 'UPDATE'
     AND (NEW.start_date IS DISTINCT FROM OLD.start_date
          OR NEW.end_date IS DISTINCT FROM OLD.end_date
          OR NEW.year_id  IS DISTINCT FROM OLD.year_id)
     AND EXISTS (SELECT 1 FROM public.journal_entries WHERE period_id = OLD.id) THEN
    RAISE EXCEPTION 'Period % has journal entries; its dates cannot be changed.', OLD.period_name;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_fiscal_periods ON public.fiscal_periods;
CREATE TRIGGER trg_guard_fiscal_periods
BEFORE INSERT OR UPDATE OR DELETE ON public.fiscal_periods
FOR EACH ROW EXECUTE FUNCTION public.guard_fiscal_periods();

CREATE OR REPLACE FUNCTION public.guard_fiscal_years() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.journal_entries je
               JOIN public.fiscal_periods p ON p.id = je.period_id
              WHERE p.year_id = OLD.id) THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION '% has journal entries and cannot be deleted.', OLD.year_name;
    END IF;
    IF NEW.start_date IS DISTINCT FROM OLD.start_date OR NEW.end_date IS DISTINCT FROM OLD.end_date THEN
      RAISE EXCEPTION '% has journal entries; its dates cannot be changed.', OLD.year_name;
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_fiscal_years ON public.fiscal_years;
CREATE TRIGGER trg_guard_fiscal_years
BEFORE UPDATE OR DELETE ON public.fiscal_years
FOR EACH ROW EXECUTE FUNCTION public.guard_fiscal_years();

-- Users read the calendar; changes go through the functions below
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.fiscal_years   FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.fiscal_periods FROM anon, authenticated;
GRANT SELECT ON public.fiscal_years, public.fiscal_periods TO authenticated;


-- -----------------------------------------------------------------------------
-- 7. Change a period's status
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fiscal_status_rank(p_status TEXT)
RETURNS INT LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_status WHEN 'Open' THEN 0 WHEN 'Soft-Close' THEN 1 WHEN 'Closed' THEN 2 END;
$$;

CREATE OR REPLACE FUNCTION public.set_fiscal_period_status(
  p_period_id UUID, p_status TEXT, p_reason TEXT DEFAULT NULL
) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  p       public.fiscal_periods%ROWTYPE;
  v_new   INT := public.fiscal_status_rank(p_status);
  v_old   INT;
  v_block TEXT;
  v_reason TEXT := NULLIF(trim(COALESCE(p_reason, '')), '');
BEGIN
  IF NOT public.app_user_has_role(ARRAY['Admin', 'Accounts']) THEN
    RAISE EXCEPTION 'Only Admin or Accounts users can change a period''s status.';
  END IF;
  IF v_new IS NULL THEN
    RAISE EXCEPTION 'Unknown status "%". Use Open, Soft-Close or Closed.', p_status;
  END IF;

  SELECT * INTO p FROM public.fiscal_periods WHERE id = p_period_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fiscal period not found.';
  END IF;
  v_old := public.fiscal_status_rank(p.status);
  IF v_new = v_old THEN
    RETURN;
  END IF;

  IF v_new > v_old THEN
    -- Closing: every earlier month must already be at least this closed
    SELECT period_name || ' is still ' || status INTO v_block
      FROM public.fiscal_periods
     WHERE start_date < p.start_date
       AND public.fiscal_status_rank(status) < v_new
     ORDER BY start_date
     LIMIT 1;
    IF v_block IS NOT NULL THEN
      RAISE EXCEPTION 'Close earlier months first: % (months are closed in date order).', v_block;
    END IF;
  ELSE
    -- Reopening
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'A reason is required to reopen %.', p.period_name;
    END IF;
  END IF;

  PERFORM set_config('app.audit_reason', COALESCE(v_reason, ''), true);
  UPDATE public.fiscal_periods SET status = p_status WHERE id = p_period_id;
  PERFORM set_config('app.audit_reason', '', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.set_fiscal_period_status(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_fiscal_period_status(UUID, TEXT, TEXT) TO authenticated;


-- -----------------------------------------------------------------------------
-- 8. Create a fiscal year (Admin or Accounts)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_fiscal_year(p_start_date DATE)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_start DATE := p_start_date;
  v_end   DATE;
  v_name  TEXT;
  v_id    UUID;
  m       INT;
  v_ps    DATE;
BEGIN
  -- auth.uid() is empty only when run from a migration / SQL editor
  IF auth.uid() IS NOT NULL AND NOT public.app_user_has_role(ARRAY['Admin', 'Accounts']) THEN
    RAISE EXCEPTION 'Only Admin or Accounts users can create a fiscal year.';
  END IF;
  IF v_start IS NULL THEN
    RAISE EXCEPTION 'Enter the first day of the fiscal year.';
  END IF;
  IF extract(day FROM v_start) <> 1 THEN
    RAISE EXCEPTION 'A fiscal year must start on the 1st of a month.';
  END IF;

  v_end  := (v_start + INTERVAL '12 months' - INTERVAL '1 day')::DATE;
  v_name := 'FY ' || to_char(v_start, 'YYYY') || '-' || to_char(v_end, 'YY');

  IF EXISTS (SELECT 1 FROM public.fiscal_years WHERE year_name = v_name) THEN
    RAISE EXCEPTION '% already exists.', v_name;
  END IF;
  IF EXISTS (SELECT 1 FROM public.fiscal_years WHERE start_date <= v_end AND end_date >= v_start) THEN
    RAISE EXCEPTION 'The dates % to % overlap an existing fiscal year.', v_start, v_end;
  END IF;

  INSERT INTO public.fiscal_years (year_name, start_date, end_date, status)
  VALUES (v_name, v_start, v_end, 'Open')
  RETURNING id INTO v_id;

  FOR m IN 0..11 LOOP
    v_ps := (v_start + make_interval(months => m))::DATE;
    INSERT INTO public.fiscal_periods (year_id, period_name, start_date, end_date, status)
    VALUES (v_id, to_char(v_ps, 'FMMonth YYYY'), v_ps,
            (v_ps + INTERVAL '1 month' - INTERVAL '1 day')::DATE, 'Open');
  END LOOP;

  RETURN v_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_fiscal_year(DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_fiscal_year(DATE) TO authenticated;
