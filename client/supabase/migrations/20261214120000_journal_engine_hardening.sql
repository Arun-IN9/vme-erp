-- =============================================================================
-- Journal engine hardening
-- =============================================================================
-- Run once after 20261209120000_link_bank_master_to_chart_of_accounts.sql.
-- Safe to run more than once.
--
-- What this changes
--   1. Every journal entry must have lines and total Debit = total Credit.
--      Checked by the database when the transaction commits (header and lines).
--   2. Journal tables are locked for users. Nobody can insert, edit or delete
--      journal rows directly any more; entries come only from:
--        * post_manual_journal()   (Manual Journal page)
--        * Bank Receipt / Payment and Contra vouchers (existing triggers)
--      A posted entry is never edited or deleted. It is corrected by posting
--      a reversal (as bank / contra vouchers already do).
--   3. ledger_balances (used by Trial Balance, Bank Master, reports) can only
--      be written by the posting engine. rebuild_ledger_balances() recalculates
--      it from the journal; it is run once at the end of this migration.
--   4. Manual journals always have entry type 'Manual', so the control-account
--      rule can no longer be skipped. Ledgers with "allow manual journal" off
--      are refused too.
--   5. Fiscal periods:
--        Open        everything can be posted
--        Soft-Close  only Manual journals (month-end adjustments); bank /
--                    contra vouchers dated in it are refused
--        Closed      nothing can be posted
--   6. create_fiscal_year(start_date) creates a year with 12 monthly periods.
--      FY 2027-28 is created now so vouchers keep working from 1 April 2027.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 0. Clean up headers left without lines by failed saves (no effect on balances)
-- -----------------------------------------------------------------------------
DELETE FROM public.journal_entries je
 WHERE NOT EXISTS (SELECT 1 FROM public.journal_lines jl WHERE jl.journal_entry_id = je.id);


-- -----------------------------------------------------------------------------
-- 1. Balanced entries (header and lines)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.gl_assert_balanced(p_entry_id UUID)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
  v_dr NUMERIC;
  v_cr NUMERIC;
  v_n  INT;
BEGIN
  -- Entry deleted in the same transaction: nothing to check
  IF NOT EXISTS (SELECT 1 FROM public.journal_entries WHERE id = p_entry_id) THEN
    RETURN;
  END IF;

  SELECT COALESCE(SUM(debit_amount), 0), COALESCE(SUM(credit_amount), 0), COUNT(*)
    INTO v_dr, v_cr, v_n
    FROM public.journal_lines
   WHERE journal_entry_id = p_entry_id;

  IF v_n < 2 THEN
    RAISE EXCEPTION 'Journal entry % needs at least 2 lines.', p_entry_id;
  END IF;
  IF v_dr <> v_cr THEN
    RAISE EXCEPTION 'Journal entry % is unbalanced. Debits: %, Credits: %', p_entry_id, v_dr, v_cr;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_journal_balance() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.gl_assert_balanced(NEW.id);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_journal_lines_balance() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM public.gl_assert_balanced(NEW.journal_entry_id);
  RETURN NEW;
END;
$$;

-- Header trigger already exists (ensure_balanced_journal); re-create to be sure
DROP TRIGGER IF EXISTS ensure_balanced_journal ON public.journal_entries;
CREATE CONSTRAINT TRIGGER ensure_balanced_journal
AFTER INSERT OR UPDATE ON public.journal_entries
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION public.check_journal_balance();

-- New: lines added later to an existing entry are checked too
DROP TRIGGER IF EXISTS ensure_balanced_journal_lines ON public.journal_lines;
CREATE CONSTRAINT TRIGGER ensure_balanced_journal_lines
AFTER INSERT ON public.journal_lines
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION public.check_journal_lines_balance();


-- -----------------------------------------------------------------------------
-- 2. Posted entries cannot be edited or deleted
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.gl_rebuilding() RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(current_setting('app.gl_rebuild', true), '') = 'on';
$$;

CREATE OR REPLACE FUNCTION public.guard_journal_entries() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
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

  -- UPDATE: only Posted -> Reversed (done by the reversal engine), nothing else
  IF OLD.status = 'Posted' AND NEW.status = 'Reversed'
     AND NEW.entry_date           IS NOT DISTINCT FROM OLD.entry_date
     AND NEW.period_id            IS NOT DISTINCT FROM OLD.period_id
     AND NEW.entry_type           IS NOT DISTINCT FROM OLD.entry_type
     AND NEW.source_document_type IS NOT DISTINCT FROM OLD.source_document_type
     AND NEW.source_document_id   IS NOT DISTINCT FROM OLD.source_document_id
     AND NEW.narration            IS NOT DISTINCT FROM OLD.narration
     AND NEW.created_by           IS NOT DISTINCT FROM OLD.created_by THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Posted journal entries cannot be edited. Post a reversal instead.';
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_journal_entries ON public.journal_entries;
CREATE TRIGGER trg_guard_journal_entries
BEFORE INSERT OR UPDATE OR DELETE ON public.journal_entries
FOR EACH ROW EXECUTE FUNCTION public.guard_journal_entries();

CREATE OR REPLACE FUNCTION public.guard_journal_lines() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Journal lines cannot be edited or deleted. Post a reversal instead.';
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_journal_lines ON public.journal_lines;
CREATE TRIGGER trg_guard_journal_lines
BEFORE UPDATE OR DELETE ON public.journal_lines
FOR EACH ROW EXECUTE FUNCTION public.guard_journal_lines();

-- ledger_balances rows may only be removed by a rebuild, or when the ledger /
-- period has no journal lines (e.g. Bank Master deleting an unused bank).
CREATE OR REPLACE FUNCTION public.guard_ledger_balances_delete() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF public.gl_rebuilding()
     OR NOT EXISTS (SELECT 1 FROM public.journal_lines WHERE account_id = OLD.account_id)
     OR NOT EXISTS (SELECT 1 FROM public.journal_entries WHERE period_id = OLD.period_id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Ledger balances are calculated from the journal and cannot be deleted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_ledger_balances_delete ON public.ledger_balances;
CREATE TRIGGER trg_guard_ledger_balances_delete
BEFORE DELETE ON public.ledger_balances
FOR EACH ROW EXECUTE FUNCTION public.guard_ledger_balances_delete();

-- Users read the journal; only the posting functions below write to it.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.journal_entries FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.journal_lines   FROM anon, authenticated;
REVOKE INSERT, UPDATE, TRUNCATE         ON public.ledger_balances FROM anon, authenticated;
GRANT SELECT ON public.journal_entries, public.journal_lines, public.ledger_balances TO authenticated;
-- DELETE on ledger_balances stays granted (guarded above) for delete_bank_account.


-- -----------------------------------------------------------------------------
-- 3. Fiscal periods: Soft-Close blocks vouchers, allows manual journals
-- -----------------------------------------------------------------------------
-- Used by bank / contra vouchers and their reversals.
CREATE OR REPLACE FUNCTION public.gl_period_for_date(p_date DATE)
RETURNS UUID LANGUAGE plpgsql STABLE AS $$
DECLARE
  v_id UUID;
  v_status TEXT;
BEGIN
  SELECT id, status INTO v_id, v_status
    FROM public.fiscal_periods
   WHERE p_date BETWEEN start_date AND end_date
   ORDER BY start_date DESC
   LIMIT 1;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'No fiscal period covers %. Create it in Accounts > Fiscal Calendar first.', p_date;
  END IF;
  IF v_status = 'Closed' THEN
    RAISE EXCEPTION 'The fiscal period for % is Closed.', p_date;
  END IF;
  IF v_status = 'Soft-Close' THEN
    RAISE EXCEPTION 'The fiscal period for % is Soft-Closed. Only manual journals can be posted to it.', p_date;
  END IF;
  RETURN v_id;
END;
$$;

-- Used by manual journals: Open or Soft-Close.
CREATE OR REPLACE FUNCTION public.gl_period_for_manual(p_date DATE)
RETURNS UUID LANGUAGE plpgsql STABLE AS $$
DECLARE
  v_id UUID;
  v_status TEXT;
BEGIN
  SELECT id, status INTO v_id, v_status
    FROM public.fiscal_periods
   WHERE p_date BETWEEN start_date AND end_date
   ORDER BY start_date DESC
   LIMIT 1;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'No fiscal period covers %. Create it in Accounts > Fiscal Calendar first.', p_date;
  END IF;
  IF v_status = 'Closed' THEN
    RAISE EXCEPTION 'The fiscal period for % is Closed.', p_date;
  END IF;
  RETURN v_id;
END;
$$;


-- -----------------------------------------------------------------------------
-- 4. Posting functions run with owner rights (users cannot write the tables)
-- -----------------------------------------------------------------------------
-- Same body as before; only SECURITY DEFINER added.
CREATE OR REPLACE FUNCTION public.update_ledger_balances() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    j_period UUID;
    j_status TEXT;
    acct_type TEXT;
BEGIN
    SELECT period_id, status INTO j_period, j_status FROM public.journal_entries WHERE id = NEW.journal_entry_id;
    SELECT account_type INTO acct_type FROM public.ledger_accounts WHERE id = NEW.account_id;

    IF j_status = 'Posted' THEN
        INSERT INTO public.ledger_balances (account_id, period_id, opening_balance, total_debit, total_credit, closing_balance)
        VALUES (NEW.account_id, j_period, 0, NEW.debit_amount, NEW.credit_amount,
            CASE WHEN acct_type = 'Debit' THEN NEW.debit_amount - NEW.credit_amount ELSE NEW.credit_amount - NEW.debit_amount END)
        ON CONFLICT (account_id, period_id) DO UPDATE SET
            total_debit = ledger_balances.total_debit + EXCLUDED.total_debit,
            total_credit = ledger_balances.total_credit + EXCLUDED.total_credit,
            closing_balance = ledger_balances.closing_balance +
                CASE WHEN acct_type = 'Debit' THEN EXCLUDED.total_debit - EXCLUDED.total_credit
                     ELSE EXCLUDED.total_credit - EXCLUDED.total_debit END;
    END IF;

    RETURN NEW;
END;
$$;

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
      narration, created_by, status
    ) VALUES (
      e.entry_date, public.gl_period_for_date(e.entry_date), 'Reversal', p_source_type, p_source_id,
      'Reversal of: ' || COALESCE(e.narration, ''), auth.uid(), 'Posted'
    ) RETURNING id INTO v_new;

    INSERT INTO public.journal_lines (journal_entry_id, account_id, debit_amount, credit_amount, cost_center_id)
    SELECT v_new, account_id, credit_amount, debit_amount, cost_center_id
      FROM public.journal_lines
     WHERE journal_entry_id = e.id;

    UPDATE public.journal_entries SET status = 'Reversed' WHERE id = e.id;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.gl_post_pair(
  p_source_type TEXT, p_source_id TEXT, p_entry_type TEXT, p_date DATE,
  p_narration TEXT, p_dr UUID, p_cr UUID, p_amount NUMERIC
) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_entry UUID;
BEGIN
  IF p_dr = p_cr THEN
    RAISE EXCEPTION 'Debit and credit ledger cannot be the same.';
  END IF;

  INSERT INTO public.journal_entries (
    entry_date, period_id, entry_type, source_document_type, source_document_id,
    narration, created_by, status
  ) VALUES (
    p_date, public.gl_period_for_date(p_date), p_entry_type, p_source_type, p_source_id,
    p_narration, auth.uid(), 'Posted'
  ) RETURNING id INTO v_entry;

  INSERT INTO public.journal_lines (journal_entry_id, account_id, debit_amount, credit_amount) VALUES
    (v_entry, p_dr, round(p_amount, 2), 0),
    (v_entry, p_cr, 0, round(p_amount, 2));
END;
$$;

-- The voucher triggers post with owner rights, so the posting helpers above
-- can be made internal (users cannot call them through the API).
ALTER FUNCTION public.trg_bank_voucher_gl()   SECURITY DEFINER SET search_path = public;
ALTER FUNCTION public.trg_contra_voucher_gl() SECURITY DEFINER SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.gl_reverse_source(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.gl_post_pair(TEXT, TEXT, TEXT, DATE, TEXT, UUID, UUID, NUMERIC) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.update_ledger_balances() FROM PUBLIC, anon, authenticated;


-- -----------------------------------------------------------------------------
-- 5. Manual journal: header and lines saved together
-- -----------------------------------------------------------------------------
-- p_lines: [{"account_id": uuid, "debit": number, "credit": number, "cost_center_id": uuid|null}, ...]
CREATE OR REPLACE FUNCTION public.post_manual_journal(
  p_entry_date DATE, p_narration TEXT, p_lines JSONB
) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_entry  UUID;
  v_period UUID;
  v_line   JSONB;
  v_i      INT := 0;
  v_acct   public.ledger_accounts%ROWTYPE;
  v_acct_id UUID;
  v_cc     UUID;
  v_dr     NUMERIC;
  v_cr     NUMERIC;
  v_tot_dr NUMERIC := 0;
  v_tot_cr NUMERIC := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in to post journal entries.';
  END IF;
  IF p_entry_date IS NULL THEN
    RAISE EXCEPTION 'Enter the entry date.';
  END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) < 2 THEN
    RAISE EXCEPTION 'A journal entry needs at least 2 lines.';
  END IF;

  v_period := public.gl_period_for_manual(p_entry_date);

  -- Validate every line before writing anything
  FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    v_i := v_i + 1;

    BEGIN
      v_acct_id := NULLIF(v_line->>'account_id', '')::UUID;
      v_cc      := NULLIF(NULLIF(v_line->>'cost_center_id', ''), 'none')::UUID;
      v_dr      := round(COALESCE(NULLIF(v_line->>'debit',  '')::NUMERIC, 0), 2);
      v_cr      := round(COALESCE(NULLIF(v_line->>'credit', '')::NUMERIC, 0), 2);
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Line %: invalid value.', v_i;
    END;

    IF v_acct_id IS NULL THEN
      RAISE EXCEPTION 'Line %: select a ledger.', v_i;
    END IF;
    SELECT * INTO v_acct FROM public.ledger_accounts WHERE id = v_acct_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Line %: ledger not found.', v_i;
    END IF;
    IF NOT COALESCE(v_acct.is_active, true) THEN
      RAISE EXCEPTION 'Line %: ledger "%" is inactive.', v_i, v_acct.account_name;
    END IF;
    IF COALESCE(v_acct.is_control_account, false) OR NOT COALESCE(v_acct.allow_manual_journal, true) THEN
      RAISE EXCEPTION 'Line %: ledger "%" does not accept manual journals.', v_i, v_acct.account_name;
    END IF;
    IF v_dr < 0 OR v_cr < 0 THEN
      RAISE EXCEPTION 'Line %: amounts cannot be negative.', v_i;
    END IF;
    IF (v_dr > 0) = (v_cr > 0) THEN
      RAISE EXCEPTION 'Line %: enter either a debit or a credit amount.', v_i;
    END IF;
    IF v_cc IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.cost_centre_master WHERE id = v_cc) THEN
      RAISE EXCEPTION 'Line %: cost centre not found.', v_i;
    END IF;

    v_tot_dr := v_tot_dr + v_dr;
    v_tot_cr := v_tot_cr + v_cr;
  END LOOP;

  IF v_tot_dr <> v_tot_cr THEN
    RAISE EXCEPTION 'Debits (%) and credits (%) are not equal.', v_tot_dr, v_tot_cr;
  END IF;

  INSERT INTO public.journal_entries (entry_date, period_id, entry_type, narration, created_by, status)
  VALUES (p_entry_date, v_period, 'Manual', NULLIF(trim(COALESCE(p_narration, '')), ''), auth.uid(), 'Posted')
  RETURNING id INTO v_entry;

  INSERT INTO public.journal_lines (journal_entry_id, account_id, debit_amount, credit_amount, cost_center_id)
  SELECT v_entry,
         (l->>'account_id')::UUID,
         round(COALESCE(NULLIF(l->>'debit',  '')::NUMERIC, 0), 2),
         round(COALESCE(NULLIF(l->>'credit', '')::NUMERIC, 0), 2),
         NULLIF(NULLIF(l->>'cost_center_id', ''), 'none')::UUID
    FROM jsonb_array_elements(p_lines) AS l;

  RETURN v_entry;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.post_manual_journal(DATE, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_manual_journal(DATE, TEXT, JSONB) TO authenticated;


-- -----------------------------------------------------------------------------
-- 6. Rebuild ledger_balances from the journal
-- -----------------------------------------------------------------------------
-- Counts lines of Posted and Reversed entries (a Reversed entry is cancelled by
-- its own Reversal entry, which is Posted). Returns the number of ledger /
-- period rows whose totals changed.
CREATE OR REPLACE FUNCTION public.rebuild_ledger_balances() RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_changed INT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('rebuild_ledger_balances'));
  PERFORM set_config('app.gl_rebuild', 'on', true);

  CREATE TEMP TABLE _lb_new ON COMMIT DROP AS
  SELECT jl.account_id,
         je.period_id,
         SUM(jl.debit_amount)  AS total_debit,
         SUM(jl.credit_amount) AS total_credit,
         SUM(CASE WHEN la.account_type = 'Debit' THEN jl.debit_amount - jl.credit_amount
                  ELSE jl.credit_amount - jl.debit_amount END) AS closing_balance
    FROM public.journal_lines jl
    JOIN public.journal_entries je ON je.id = jl.journal_entry_id
    JOIN public.ledger_accounts la ON la.id = jl.account_id
   WHERE je.status IN ('Posted', 'Reversed')
     AND je.period_id IS NOT NULL
   GROUP BY jl.account_id, je.period_id;

  SELECT COUNT(*) INTO v_changed
    FROM _lb_new n
    FULL JOIN public.ledger_balances o
      ON o.account_id = n.account_id AND o.period_id = n.period_id
   WHERE n.account_id IS NULL OR o.account_id IS NULL
      OR o.total_debit <> n.total_debit OR o.total_credit <> n.total_credit
      OR o.closing_balance <> n.closing_balance;

  DELETE FROM public.ledger_balances;
  INSERT INTO public.ledger_balances (account_id, period_id, opening_balance, total_debit, total_credit, closing_balance)
  SELECT account_id, period_id, 0, total_debit, total_credit, closing_balance FROM _lb_new;

  DROP TABLE _lb_new;
  PERFORM set_config('app.gl_rebuild', 'off', true);
  RETURN v_changed;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.rebuild_ledger_balances() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rebuild_ledger_balances() TO authenticated;


-- -----------------------------------------------------------------------------
-- 7. Create a fiscal year with 12 monthly periods
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_fiscal_year(p_start_date DATE)
RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE
  v_start DATE := p_start_date;
  v_end   DATE;
  v_name  TEXT;
  v_id    UUID;
  m       INT;
  v_ps    DATE;
BEGIN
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
  IF EXISTS (SELECT 1 FROM public.fiscal_years
              WHERE start_date <= v_end AND end_date >= v_start) THEN
    RAISE EXCEPTION 'The dates % to % overlap an existing fiscal year.', v_start, v_end;
  END IF;
  IF EXISTS (SELECT 1 FROM public.fiscal_periods
              WHERE start_date <= v_end AND end_date >= v_start) THEN
    RAISE EXCEPTION 'The dates % to % overlap existing fiscal periods.', v_start, v_end;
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

-- Next year now, so postings keep working from 1 April 2027
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.fiscal_years
                  WHERE start_date <= DATE '2028-03-31' AND end_date >= DATE '2027-04-01') THEN
    PERFORM public.create_fiscal_year(DATE '2027-04-01');
  END IF;
END $$;


-- -----------------------------------------------------------------------------
-- 8. Repair balances once
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  n INT;
BEGIN
  n := public.rebuild_ledger_balances();
  RAISE NOTICE 'ledger_balances rebuilt: % ledger/period rows changed.', n;
END $$;
