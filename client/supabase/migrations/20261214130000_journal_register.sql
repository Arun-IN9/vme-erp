-- =============================================================================
-- Journal register: voucher numbers and reversing manual journals
-- =============================================================================
-- Run after 20261214120000_journal_engine_hardening.sql. Safe to run more than once.
--
--   * Every journal entry gets a number per fiscal year:
--       JV/26-27/0001  Manual journal
--       BR/26-27/0001  Bank receipt
--       BP/26-27/0001  Bank payment
--       CT/26-27/0001  Contra
--       RV/26-27/0001  Reversal
--     Existing entries are numbered in date order.
--   * reversal_of links a reversal entry to the entry it cancels.
--   * reverse_manual_journal(entry, date, reason) cancels a posted manual
--     journal by posting the opposite entry (posted journals cannot be deleted).
-- =============================================================================

ALTER TABLE public.journal_entries ADD COLUMN IF NOT EXISTS entry_no    TEXT;
ALTER TABLE public.journal_entries ADD COLUMN IF NOT EXISTS reversal_of UUID REFERENCES public.journal_entries(id) ON DELETE RESTRICT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_journal_entries_entry_no ON public.journal_entries(entry_no);
CREATE INDEX IF NOT EXISTS idx_journal_entries_entry_date ON public.journal_entries(entry_date);
CREATE INDEX IF NOT EXISTS idx_journal_entries_reversal_of ON public.journal_entries(reversal_of);
CREATE INDEX IF NOT EXISTS idx_journal_lines_entry ON public.journal_lines(journal_entry_id);
CREATE INDEX IF NOT EXISTS idx_journal_lines_account ON public.journal_lines(account_id);


-- -----------------------------------------------------------------------------
-- 1. Numbering
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.gl_entry_prefix(p_entry_type TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_entry_type
    WHEN 'Manual'       THEN 'JV'
    WHEN 'Bank Receipt' THEN 'BR'
    WHEN 'Bank Payment' THEN 'BP'
    WHEN 'Contra'       THEN 'CT'
    WHEN 'Reversal'     THEN 'RV'
    ELSE 'JE'
  END;
$$;

-- "26-27" for the fiscal year of a period (falls back to the April-March year of the date)
CREATE OR REPLACE FUNCTION public.gl_fy_label(p_period_id UUID, p_date DATE) RETURNS TEXT
LANGUAGE plpgsql STABLE AS $$
DECLARE
  v_start DATE;
  v_end   DATE;
BEGIN
  SELECT y.start_date, y.end_date INTO v_start, v_end
    FROM public.fiscal_periods p
    JOIN public.fiscal_years y ON y.id = p.year_id
   WHERE p.id = p_period_id;
  IF v_start IS NULL THEN
    v_start := make_date(CASE WHEN extract(month FROM p_date) >= 4 THEN extract(year FROM p_date)::INT
                              ELSE extract(year FROM p_date)::INT - 1 END, 4, 1);
    v_end := (v_start + INTERVAL '1 year' - INTERVAL '1 day')::DATE;
  END IF;
  RETURN to_char(v_start, 'YY') || '-' || to_char(v_end, 'YY');
END;
$$;

CREATE OR REPLACE FUNCTION public.gl_next_entry_no(p_entry_type TEXT, p_period_id UUID, p_date DATE)
RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE
  v_base TEXT := public.gl_entry_prefix(p_entry_type) || '/' || public.gl_fy_label(p_period_id, p_date) || '/';
  v_max  INT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('journal_no_' || v_base));
  SELECT COALESCE(MAX(substring(entry_no FROM length(v_base) + 1)::INT), 0)
    INTO v_max
    FROM public.journal_entries
   WHERE entry_no LIKE v_base || '%'
     AND substring(entry_no FROM length(v_base) + 1) ~ '^\d+$';
  RETURN v_base || lpad((v_max + 1)::TEXT, 4, '0');
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_journal_entry_no() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.entry_no IS NULL THEN
    NEW.entry_no := public.gl_next_entry_no(NEW.entry_type, NEW.period_id, NEW.entry_date);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_journal_entry_no ON public.journal_entries;
CREATE TRIGGER trg_journal_entry_no
BEFORE INSERT ON public.journal_entries
FOR EACH ROW EXECUTE FUNCTION public.trg_journal_entry_no();


-- -----------------------------------------------------------------------------
-- 2. Guard: the number and reversal link are fixed once set
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_journal_entries() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  v_same_core BOOLEAN;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'Posted' THEN
      RAISE EXCEPTION 'Journal entries are saved as Posted only.';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Posted journal entries cannot be deleted. Post a reversal instead.';
  END IF;

  v_same_core :=
        NEW.entry_date           IS NOT DISTINCT FROM OLD.entry_date
    AND NEW.period_id            IS NOT DISTINCT FROM OLD.period_id
    AND NEW.entry_type           IS NOT DISTINCT FROM OLD.entry_type
    AND NEW.source_document_type IS NOT DISTINCT FROM OLD.source_document_type
    AND NEW.source_document_id   IS NOT DISTINCT FROM OLD.source_document_id
    AND NEW.narration            IS NOT DISTINCT FROM OLD.narration
    AND NEW.created_by           IS NOT DISTINCT FROM OLD.created_by
    AND (NEW.entry_no    IS NOT DISTINCT FROM OLD.entry_no    OR OLD.entry_no IS NULL)
    AND (NEW.reversal_of IS NOT DISTINCT FROM OLD.reversal_of OR OLD.reversal_of IS NULL);

  IF v_same_core AND (
       NEW.status = OLD.status                                  -- numbering existing entries
    OR (OLD.status = 'Posted' AND NEW.status = 'Reversed')      -- reversal engine
  ) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Posted journal entries cannot be edited. Post a reversal instead.';
END;
$$;


-- -----------------------------------------------------------------------------
-- 3. Number existing entries (date order) and link old reversals
-- -----------------------------------------------------------------------------
-- The closed-period check applies to new entries. Marking an entry Reversed
-- (or numbering it) does not change its amounts or period, so it is allowed
-- even when the entry's own period is closed; the reversal itself must still
-- go into an open period.
CREATE OR REPLACE FUNCTION public.check_fiscal_period() RETURNS TRIGGER AS $$
DECLARE
    p_status TEXT;
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.period_id IS NOT DISTINCT FROM OLD.period_id
       AND NEW.entry_date IS NOT DISTINCT FROM OLD.entry_date THEN
        RETURN NEW;
    END IF;
    SELECT status INTO p_status FROM public.fiscal_periods WHERE id = NEW.period_id;
    IF p_status = 'Closed' THEN
        RAISE EXCEPTION 'Cannot post to a closed fiscal period';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
  e RECORD;
BEGIN
  FOR e IN
    SELECT id, entry_type, period_id, entry_date
      FROM public.journal_entries
     WHERE entry_no IS NULL
     ORDER BY entry_date, created_at, id
  LOOP
    UPDATE public.journal_entries
       SET entry_no = public.gl_next_entry_no(e.entry_type, e.period_id, e.entry_date)
     WHERE id = e.id;
  END LOOP;

  -- Reversals posted by bank / contra edits before this migration:
  -- link each to the latest earlier Reversed entry of the same document.
  UPDATE public.journal_entries r
     SET reversal_of = (
       SELECT o.id FROM public.journal_entries o
        WHERE o.source_document_type = r.source_document_type
          AND o.source_document_id   = r.source_document_id
          AND o.status = 'Reversed'
          AND o.entry_type <> 'Reversal'
          AND o.created_at <= r.created_at
          AND NOT EXISTS (SELECT 1 FROM public.journal_entries x WHERE x.reversal_of = o.id)
        ORDER BY o.created_at DESC
        LIMIT 1)
   WHERE r.entry_type = 'Reversal'
     AND r.reversal_of IS NULL
     AND r.source_document_id IS NOT NULL;
END $$;


-- -----------------------------------------------------------------------------
-- 4. Bank / contra reversals now record which entry they cancel
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.gl_reverse_source(p_source_type TEXT, p_source_id TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  e RECORD;
  v_new UUID;
BEGIN
  FOR e IN
    SELECT * FROM public.journal_entries
     WHERE source_document_type = p_source_type
       AND source_document_id   = p_source_id
       AND status = 'Posted'
       AND entry_type <> 'Reversal'
  LOOP
    INSERT INTO public.journal_entries (
      entry_date, period_id, entry_type, source_document_type, source_document_id,
      narration, created_by, status, reversal_of
    ) VALUES (
      e.entry_date, public.gl_period_for_date(e.entry_date), 'Reversal', p_source_type, p_source_id,
      'Reversal of ' || COALESCE(e.entry_no || ': ', ': ') || COALESCE(e.narration, ''), auth.uid(), 'Posted', e.id
    ) RETURNING id INTO v_new;

    INSERT INTO public.journal_lines (journal_entry_id, account_id, debit_amount, credit_amount, cost_center_id)
    SELECT v_new, account_id, credit_amount, debit_amount, cost_center_id
      FROM public.journal_lines
     WHERE journal_entry_id = e.id;

    UPDATE public.journal_entries SET status = 'Reversed' WHERE id = e.id;
  END LOOP;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.gl_reverse_source(TEXT, TEXT) FROM PUBLIC, anon, authenticated;


-- -----------------------------------------------------------------------------
-- 5. Reverse a manual journal
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reverse_manual_journal(
  p_entry_id UUID, p_reversal_date DATE DEFAULT CURRENT_DATE, p_reason TEXT DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  e      public.journal_entries%ROWTYPE;
  v_date DATE := COALESCE(p_reversal_date, CURRENT_DATE);
  v_new  UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in to reverse journal entries.';
  END IF;

  SELECT * INTO e FROM public.journal_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Journal entry not found.';
  END IF;
  IF e.entry_type <> 'Manual' THEN
    RAISE EXCEPTION '% is a % entry. Edit or cancel its voucher instead.', COALESCE(e.entry_no, 'This'), e.entry_type;
  END IF;
  IF e.status <> 'Posted' THEN
    RAISE EXCEPTION '% is already reversed.', COALESCE(e.entry_no, 'This entry');
  END IF;
  IF v_date < e.entry_date THEN
    RAISE EXCEPTION 'The reversal date cannot be before the entry date (%).', e.entry_date;
  END IF;

  INSERT INTO public.journal_entries (
    entry_date, period_id, entry_type, source_document_type, source_document_id,
    narration, created_by, status, reversal_of
  ) VALUES (
    v_date, public.gl_period_for_manual(v_date), 'Reversal', 'journal_entry', e.id::TEXT,
    'Reversal of ' || COALESCE(e.entry_no, 'journal') ||
      COALESCE(' - ' || NULLIF(trim(COALESCE(p_reason, '')), ''), '') ||
      COALESCE(' (' || NULLIF(e.narration, '') || ')', ''),
    auth.uid(), 'Posted', e.id
  ) RETURNING id INTO v_new;

  INSERT INTO public.journal_lines (journal_entry_id, account_id, debit_amount, credit_amount, cost_center_id)
  SELECT v_new, account_id, credit_amount, debit_amount, cost_center_id
    FROM public.journal_lines
   WHERE journal_entry_id = e.id;

  UPDATE public.journal_entries SET status = 'Reversed' WHERE id = e.id;
  RETURN v_new;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.reverse_manual_journal(UUID, DATE, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reverse_manual_journal(UUID, DATE, TEXT) TO authenticated;
