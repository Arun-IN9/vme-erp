-- Enforce Fiscal Calendar period locks on Bank Receipts/Payments (bank_vouchers),
-- Contra Vouchers (contra_vouchers), and Imprest (accounts_imprest).
-- Also prevents deleting Journal Entries in a Closed fiscal period.
--
-- Rules (real-world ERP behavior):
--   * Open        -> INSERT / UPDATE / DELETE allowed.
--   * Soft-Close  -> Routine vouchers (bank_vouchers, contra_vouchers, accounts_imprest) BLOCKED.
--                    Journal Entries remain allowed for month-end adjustments.
--   * Closed      -> ALL entries (INSERT / UPDATE / DELETE) BLOCKED.
--
-- Safe to run multiple times (idempotent).

CREATE OR REPLACE FUNCTION public.enforce_open_fiscal_period_by_date()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_period public.fiscal_periods%ROWTYPE;
  v_old_date DATE;
  v_new_date DATE;
  v_action TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_old_date := OLD.transaction_date;
    v_action := 'delete';
  ELSIF TG_OP = 'UPDATE' THEN
    v_old_date := OLD.transaction_date;
    v_new_date := NEW.transaction_date;
    v_action := 'edit';
  ELSE
    v_new_date := NEW.transaction_date;
    v_action := 'post';
  END IF;

  -- Check OLD date (cannot edit or delete an existing entry in a locked month)
  IF v_old_date IS NOT NULL THEN
    SELECT * INTO v_period
    FROM public.fiscal_periods
    WHERE start_date <= v_old_date AND end_date >= v_old_date
    LIMIT 1;

    IF FOUND AND v_period.status IN ('Closed', 'Soft-Close') THEN
      RAISE EXCEPTION 'Cannot % entry in % because this fiscal period is %. Reopen it in Fiscal Calendar (with a reason) to make changes.',
        v_action, v_period.period_name, v_period.status;
    END IF;
  END IF;

  -- Check NEW date (cannot post into or move an entry into a locked month)
  IF v_new_date IS NOT NULL AND (TG_OP = 'INSERT' OR v_new_date IS DISTINCT FROM v_old_date) THEN
    SELECT * INTO v_period
    FROM public.fiscal_periods
    WHERE start_date <= v_new_date AND end_date >= v_new_date
    LIMIT 1;

    IF FOUND AND v_period.status IN ('Closed', 'Soft-Close') THEN
      RAISE EXCEPTION 'Cannot % entry in % because this fiscal period is %. Use a date in an Open month or reopen the period in Fiscal Calendar.',
        v_action, v_period.period_name, v_period.status;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

-- Attach trigger to bank_vouchers (Bank Receipts & Bank Payments)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'bank_vouchers') THEN
    DROP TRIGGER IF EXISTS trg_enforce_period_bank_vouchers ON public.bank_vouchers;
    CREATE TRIGGER trg_enforce_period_bank_vouchers
      BEFORE INSERT OR UPDATE OR DELETE ON public.bank_vouchers
      FOR EACH ROW EXECUTE FUNCTION public.enforce_open_fiscal_period_by_date();
  END IF;
END $$;

-- Attach trigger to contra_vouchers
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'contra_vouchers') THEN
    DROP TRIGGER IF EXISTS trg_enforce_period_contra_vouchers ON public.contra_vouchers;
    CREATE TRIGGER trg_enforce_period_contra_vouchers
      BEFORE INSERT OR UPDATE OR DELETE ON public.contra_vouchers
      FOR EACH ROW EXECUTE FUNCTION public.enforce_open_fiscal_period_by_date();
  END IF;
END $$;

-- Attach trigger to accounts_imprest
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'accounts_imprest') THEN
    DROP TRIGGER IF EXISTS trg_enforce_period_accounts_imprest ON public.accounts_imprest;
    CREATE TRIGGER trg_enforce_period_accounts_imprest
      BEFORE INSERT OR UPDATE OR DELETE ON public.accounts_imprest
      FOR EACH ROW EXECUTE FUNCTION public.enforce_open_fiscal_period_by_date();
  END IF;
END $$;

-- Also prevent deleting (and editing out of) Closed periods in journal_entries
CREATE OR REPLACE FUNCTION public.check_fiscal_period()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  p_status TEXT;
  p_name TEXT;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.period_id IS NOT NULL THEN
    SELECT status, period_name INTO p_status, p_name FROM public.fiscal_periods WHERE id = OLD.period_id;
    IF p_status = 'Closed' THEN
      RAISE EXCEPTION 'Cannot modify or delete journal entry in closed fiscal period %.', COALESCE(p_name, '');
    END IF;
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.period_id IS NOT NULL THEN
    SELECT status, period_name INTO p_status, p_name FROM public.fiscal_periods WHERE id = NEW.period_id;
    IF p_status = 'Closed' THEN
      RAISE EXCEPTION 'Cannot post to a closed fiscal period %.', COALESCE(p_name, '');
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_open_period ON public.journal_entries;
CREATE TRIGGER enforce_open_period
  BEFORE INSERT OR UPDATE OR DELETE ON public.journal_entries
  FOR EACH ROW EXECUTE FUNCTION public.check_fiscal_period();

NOTIFY pgrst, 'reload schema';
