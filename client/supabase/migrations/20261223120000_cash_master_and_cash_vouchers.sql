-- =============================================================================
-- Cash Master + Cash Receipt / Cash Payment vouchers (with approval)
-- =============================================================================
-- Run after 20261223105000_enforce_fiscal_period_lock_on_vouchers.sql.
-- Safe to run more than once.
--
-- CASH MASTER
--   * A cash box (Factory Cash, Store Cash, Office Cash ...) has a custodian,
--     location, cost centre, cash holding limit and a list of users allowed to
--     enter vouchers in it. Each box owns one ledger in the Cash-in-Hand group.
--   * Cash-in-Hand ledgers are now created and edited only from Cash Master
--     (like bank ledgers from Bank Master). Existing Cash-in-Hand ledgers are
--     turned into cash boxes by this migration, so nothing is lost.
--   * Admin and Accounts manage cash boxes.
--
-- CASH VOUCHERS
--   * Cash Receipt (CR/26-27/0001) and Cash Payment (CP/26-27/0001).
--   * Entered by the box's custodian, its allowed users, Admin or Accounts.
--     Saved as Pending; nothing reaches the books yet.
--   * Admin / Accounts approve (posts the journal entry, same number as the
--     voucher) or reject (with a reason). The person who entered a voucher
--     cannot approve it, unless they are Admin.
--   * An approved voucher is never edited: it is cancelled (with a reason),
--     which posts a reversal, and a new voucher is entered.
--   * A payment cannot be approved if it would take the box below zero.
--   * Income Tax cash limits (s.40A(3): cash expense above Rs 10,000 per person
--     per day, Rs 35,000 for transport; s.269ST: Rs 2,00,000 or more received
--     in cash from one person in a day) raise a warning; the voucher is saved
--     only with a reason, which is kept on the voucher and in the audit log.
--   * Fiscal periods: same rules as bank vouchers (Soft-Close / Closed block).
--
-- ALSO
--   * Restores the journal posting lock that 20261215120000_add_cash_ledger_to_contra_vouchers.sql
--     loosened: the contra posting trigger runs with owner rights again and the
--     internal posting functions are not callable by users.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 0. Journal posting lock (restore)
-- -----------------------------------------------------------------------------
ALTER FUNCTION public.trg_contra_voucher_gl() SECURITY DEFINER SET search_path = public;
ALTER FUNCTION public.trg_bank_voucher_gl()   SECURITY DEFINER SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.gl_post_pair(TEXT, TEXT, TEXT, DATE, TEXT, UUID, UUID, NUMERIC) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.gl_reverse_source(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.gl_post_contra(public.contra_vouchers) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.gl_post_bank_voucher(public.bank_vouchers) FROM PUBLIC, anon, authenticated;


-- -----------------------------------------------------------------------------
-- 1. Cash-in-Hand group is managed by Cash Master
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  c TEXT;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
     WHERE conrelid = 'public.account_groups'::regclass AND contype = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%managed_by%'
  LOOP
    EXECUTE format('ALTER TABLE public.account_groups DROP CONSTRAINT %I', c);
  END LOOP;
END $$;

ALTER TABLE public.account_groups
  ADD CONSTRAINT account_groups_managed_by_check CHECK (managed_by IN ('bank', 'party', 'cash'));

UPDATE public.account_groups
   SET managed_by = 'cash',
       description = 'Cash boxes (Factory, Store, Office cash). Created from Cash Master.'
 WHERE group_name = 'Cash-in-Hand';


-- -----------------------------------------------------------------------------
-- 2. Tables
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cash_master (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name               TEXT NOT NULL,
  location           TEXT NOT NULL DEFAULT 'Office'
                       CHECK (location IN ('Office', 'Factory', 'Store', 'Site', 'Other')),
  custodian_user_id  UUID,
  custodian_name     TEXT,
  cost_centre_id     UUID REFERENCES public.cost_centre_master(id) ON DELETE SET NULL,
  cost_centre_name   TEXT,
  cash_limit         NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (cash_limit >= 0),
  ledger_account_id  UUID NOT NULL UNIQUE REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
  status             TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
  remarks            TEXT,
  created_by         UUID,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_cash_master_name ON public.cash_master (lower(trim(name)));

CREATE TABLE IF NOT EXISTS public.cash_box_users (
  cash_box_id  UUID NOT NULL REFERENCES public.cash_master(id) ON DELETE CASCADE,
  user_id      UUID NOT NULL,
  user_name    TEXT,
  added_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (cash_box_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_cash_box_users_user ON public.cash_box_users (user_id);

CREATE TABLE IF NOT EXISTS public.cash_vouchers (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  voucher_no          TEXT NOT NULL UNIQUE,
  voucher_type        TEXT NOT NULL CHECK (voucher_type IN ('RECEIPT', 'PAYMENT')),
  transaction_date    DATE NOT NULL,
  cash_box_id         UUID NOT NULL REFERENCES public.cash_master(id) ON DELETE RESTRICT,
  party_type          TEXT NOT NULL DEFAULT 'Other'
                        CHECK (party_type IN ('Vendor', 'Subcontractor', 'Customer', 'Employee', 'Other')),
  party_id            TEXT,
  party_name          TEXT,
  payee_key           TEXT,
  ledger_account_id   UUID NOT NULL REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
  ledger_account_name TEXT,
  category            TEXT,
  sub_type            TEXT,
  amount              NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  cost_centre_id      UUID REFERENCES public.cost_centre_master(id) ON DELETE SET NULL,
  cost_centre_name    TEXT,
  project_id          TEXT,
  project_name        TEXT,
  reference_no        TEXT,
  narration           TEXT,
  limit_warning       TEXT,
  limit_reason        TEXT,
  status              TEXT NOT NULL DEFAULT 'Pending'
                        CHECK (status IN ('Pending', 'Approved', 'Rejected', 'Cancelled')),
  submitted_by        UUID,
  submitted_by_name   TEXT,
  submitted_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_by         UUID,
  approved_by_name    TEXT,
  approved_at         TIMESTAMPTZ,
  approval_notes      TEXT,
  rejected_by_name    TEXT,
  rejected_at         TIMESTAMPTZ,
  rejection_reason    TEXT,
  cancelled_by_name   TEXT,
  cancelled_at        TIMESTAMPTZ,
  cancel_reason       TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cash_vouchers_box_date ON public.cash_vouchers (cash_box_id, transaction_date DESC);
CREATE INDEX IF NOT EXISTS idx_cash_vouchers_status ON public.cash_vouchers (status, transaction_date DESC);
CREATE INDEX IF NOT EXISTS idx_cash_vouchers_payee ON public.cash_vouchers (payee_key, transaction_date);


-- -----------------------------------------------------------------------------
-- 3. Helpers
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cash_is_manager()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.app_user_has_role(ARRAY['Admin', 'Accounts']);
$$;

CREATE OR REPLACE FUNCTION public.cash_box_allowed(p_box UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND (
       public.cash_is_manager()
    OR EXISTS (SELECT 1 FROM public.cash_master WHERE id = p_box AND custodian_user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.cash_box_users WHERE cash_box_id = p_box AND user_id = auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.app_user_display_name(p_uid UUID)
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
DECLARE
  v TEXT;
BEGIN
  IF p_uid IS NULL THEN RETURN NULL; END IF;
  IF to_regclass('public.user_roles') IS NOT NULL THEN
    BEGIN
      EXECUTE 'SELECT max(NULLIF(trim(username), '''')) FROM public.user_roles WHERE user_id = $1' INTO v USING p_uid;
    EXCEPTION WHEN undefined_column THEN v := NULL;
    END;
  END IF;
  IF v IS NULL THEN
    SELECT COALESCE(NULLIF(trim(raw_user_meta_data ->> 'full_name'), ''),
                    NULLIF(trim(raw_user_meta_data ->> 'username'), ''),
                    NULLIF(trim(raw_user_meta_data ->> 'name'), ''),
                    NULLIF(trim(raw_user_meta_data ->> 'emp_code'), ''),
                    split_part(email, '@', 1))
      INTO v FROM auth.users WHERE id = p_uid;
  END IF;
  RETURN v;
END;
$$;

-- Balance of a ledger from the books (opening + all posted lines)
CREATE OR REPLACE FUNCTION public.ledger_current_balance(p_ledger UUID)
RETURNS NUMERIC LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT opening_balance FROM public.ledger_accounts WHERE id = p_ledger), 0)
       + COALESCE((SELECT SUM(closing_balance) FROM public.ledger_balances WHERE account_id = p_ledger), 0);
$$;

REVOKE EXECUTE ON FUNCTION public.cash_is_manager() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.cash_box_allowed(UUID) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.app_user_display_name(UUID) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.ledger_current_balance(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cash_is_manager(), public.cash_box_allowed(UUID) TO authenticated;


-- -----------------------------------------------------------------------------
-- 4. Ledger guard: cash ledgers belong to Cash Master
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_ledger_accounts() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  g public.account_groups%ROWTYPE;
  v_bank_linked BOOLEAN;
  v_cash_linked BOOLEAN;
BEGIN
  NEW.updated_at := now();

  SELECT * INTO g FROM public.account_groups WHERE group_name = NEW.sub_group;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Choose a valid group for ledger "%".', NEW.account_name;
  END IF;
  NEW.account_group := g.nature;   -- nature always follows the group

  IF public.is_bank_sync() THEN
    RETURN NEW;                    -- Bank Master / Cash Master are saving
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF g.managed_by = 'bank' THEN
      RAISE EXCEPTION 'Bank ledgers are created from Bank Master.';
    ELSIF g.managed_by = 'cash' THEN
      RAISE EXCEPTION 'Cash ledgers are created from Cash Master.';
    ELSIF g.managed_by = 'party' AND NEW.party_type IS NULL THEN
      RAISE EXCEPTION 'Ledgers in "%" are created automatically when the party is used on a voucher.', g.group_name;
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE
  v_bank_linked := EXISTS (SELECT 1 FROM public.bank_master WHERE ledger_account_id = OLD.id);
  v_cash_linked := to_regclass('public.cash_master') IS NOT NULL
                   AND EXISTS (SELECT 1 FROM public.cash_master WHERE ledger_account_id = OLD.id);

  IF v_bank_linked OR v_cash_linked THEN
    IF NEW.account_name    IS DISTINCT FROM OLD.account_name
    OR NEW.sub_group       IS DISTINCT FROM OLD.sub_group
    OR NEW.account_type    IS DISTINCT FROM OLD.account_type
    OR NEW.opening_balance IS DISTINCT FROM OLD.opening_balance
    OR NEW.is_active       IS DISTINCT FROM OLD.is_active
    OR NEW.account_code    IS DISTINCT FROM OLD.account_code THEN
      IF v_bank_linked THEN
        RAISE EXCEPTION 'Ledger "%" belongs to a bank account. Edit it from Bank Master.', OLD.account_name;
      END IF;
      RAISE EXCEPTION 'Ledger "%" belongs to a cash box. Edit it from Cash Master.', OLD.account_name;
    END IF;
  ELSIF OLD.party_type IS NOT NULL THEN
    -- Party ledgers: only opening balance and active status can be changed here
    IF NEW.account_name IS DISTINCT FROM OLD.account_name
    OR NEW.sub_group    IS DISTINCT FROM OLD.sub_group
    OR NEW.account_type IS DISTINCT FROM OLD.account_type
    OR NEW.account_code IS DISTINCT FROM OLD.account_code
    OR NEW.party_type   IS DISTINCT FROM OLD.party_type
    OR NEW.party_key    IS DISTINCT FROM OLD.party_key THEN
      RAISE EXCEPTION 'Ledger "%" belongs to a party. Only its opening balance and status can be changed.', OLD.account_name;
    END IF;
  ELSIF g.managed_by IS NOT NULL AND NEW.sub_group IS DISTINCT FROM OLD.sub_group THEN
    RAISE EXCEPTION 'Ledgers cannot be moved into "%".', g.group_name;
  END IF;

  RETURN NEW;
END;
$$;


-- -----------------------------------------------------------------------------
-- 5. Existing Cash-in-Hand ledgers become cash boxes
-- -----------------------------------------------------------------------------
INSERT INTO public.cash_master (name, location, ledger_account_id, status, remarks)
SELECT l.account_name,
       CASE
         WHEN l.account_name ILIKE '%factory%' THEN 'Factory'
         WHEN l.account_name ILIKE '%store%'   THEN 'Store'
         WHEN l.account_name ILIKE '%site%'    THEN 'Site'
         ELSE 'Office'
       END,
       l.id,
       CASE WHEN l.is_active THEN 'Active' ELSE 'Inactive' END,
       'Created from the existing Chart of Accounts ledger. Set the custodian and allowed users.'
  FROM public.ledger_accounts l
 WHERE l.sub_group = 'Cash-in-Hand'
   AND NOT EXISTS (SELECT 1 FROM public.cash_master c WHERE c.ledger_account_id = l.id)
   AND NOT EXISTS (SELECT 1 FROM public.cash_master c WHERE lower(trim(c.name)) = lower(trim(l.account_name)));

-- Default cash ledger for contra (no longer creates ledgers on its own)
CREATE OR REPLACE FUNCTION public.gl_cash_ledger() RETURNS UUID
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id UUID;
BEGIN
  SELECT c.ledger_account_id INTO v_id
    FROM public.cash_master c
    JOIN public.ledger_accounts l ON l.id = c.ledger_account_id
   WHERE c.status = 'Active'
   ORDER BY (lower(l.account_name) = 'cash in hand') DESC, c.created_at
   LIMIT 1;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'No active cash box. Create one in Cash Master first.';
  END IF;
  RETURN v_id;
END;
$$;


-- -----------------------------------------------------------------------------
-- 6. Cash Master functions (Admin / Accounts)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_cash_box(p JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id        UUID := NULLIF(trim(COALESCE(p ->> 'id', '')), '')::UUID;
  v_existing  public.cash_master%ROWTYPE;
  v_name      TEXT := trim(COALESCE(p ->> 'name', ''));
  v_location  TEXT := COALESCE(NULLIF(trim(p ->> 'location'), ''), 'Office');
  v_status    TEXT := COALESCE(NULLIF(trim(p ->> 'status'), ''), 'Active');
  v_limit     NUMERIC := round(COALESCE(NULLIF(p ->> 'cash_limit', '')::NUMERIC, 0), 2);
  v_opening   NUMERIC := round(COALESCE(NULLIF(p ->> 'opening_balance', '')::NUMERIC, 0), 2);
  v_custodian UUID := NULLIF(trim(COALESCE(p ->> 'custodian_user_id', '')), '')::UUID;
  v_cc        UUID := NULLIF(NULLIF(trim(COALESCE(p ->> 'cost_centre_id', '')), ''), 'none')::UUID;
  v_cc_name   TEXT;
  v_link      UUID := NULLIF(trim(COALESCE(p ->> 'ledger_account_id', '')), '')::UUID;
  v_ledger    UUID;
  v_users     UUID[];
  v_row       public.cash_master%ROWTYPE;
BEGIN
  IF NOT public.cash_is_manager() THEN
    RAISE EXCEPTION 'Only Admin or Accounts users can manage cash boxes.';
  END IF;
  IF v_name = '' THEN RAISE EXCEPTION 'Enter the cash box name.'; END IF;
  IF v_location NOT IN ('Office', 'Factory', 'Store', 'Site', 'Other') THEN
    RAISE EXCEPTION 'Unknown location "%".', v_location;
  END IF;
  IF v_status NOT IN ('Active', 'Inactive') THEN RAISE EXCEPTION 'Unknown status "%".', v_status; END IF;
  IF v_limit < 0 THEN RAISE EXCEPTION 'The cash limit cannot be negative.'; END IF;
  IF v_custodian IS NOT NULL AND NOT EXISTS (SELECT 1 FROM auth.users WHERE id = v_custodian) THEN
    RAISE EXCEPTION 'Custodian user not found.';
  END IF;
  IF v_cc IS NOT NULL THEN
    SELECT cost_centre INTO v_cc_name FROM public.cost_centre_master WHERE id = v_cc;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cost centre not found.'; END IF;
  END IF;

  IF v_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.cash_master WHERE id = v_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cash box not found.'; END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM public.cash_master
              WHERE lower(trim(name)) = lower(v_name) AND id IS DISTINCT FROM v_id) THEN
    RAISE EXCEPTION 'A cash box named "%" already exists.', v_name;
  END IF;

  PERFORM set_config('app.bank_sync', 'on', true);

  IF v_existing.id IS NULL THEN
    IF v_link IS NOT NULL THEN
      -- Link an existing Cash-in-Hand ledger (keeps its history)
      IF NOT EXISTS (SELECT 1 FROM public.ledger_accounts WHERE id = v_link AND sub_group = 'Cash-in-Hand') THEN
        RAISE EXCEPTION 'The ledger to link must be in the Cash-in-Hand group.';
      END IF;
      IF EXISTS (SELECT 1 FROM public.cash_master WHERE ledger_account_id = v_link) THEN
        RAISE EXCEPTION 'That ledger already belongs to another cash box.';
      END IF;
      v_ledger := v_link;
      UPDATE public.ledger_accounts SET account_name = v_name, is_active = (v_status = 'Active') WHERE id = v_ledger;
    ELSE
      IF EXISTS (SELECT 1 FROM public.ledger_accounts WHERE lower(trim(account_name)) = lower(v_name)) THEN
        RAISE EXCEPTION 'A ledger named "%" already exists in Chart of Accounts. Use another name.', v_name;
      END IF;
      v_ledger := public.create_ledger(v_name, 'Cash-in-Hand', v_opening, v_status = 'Active');
    END IF;

    INSERT INTO public.cash_master (name, location, custodian_user_id, custodian_name, cost_centre_id,
                                    cost_centre_name, cash_limit, ledger_account_id, status, remarks, created_by)
    VALUES (v_name, v_location, v_custodian, public.app_user_display_name(v_custodian), v_cc, v_cc_name,
            v_limit, v_ledger, v_status, NULLIF(trim(COALESCE(p ->> 'remarks', '')), ''), auth.uid())
    RETURNING * INTO v_row;
  ELSE
    IF v_status = 'Inactive' AND v_existing.status = 'Active'
       AND EXISTS (SELECT 1 FROM public.cash_vouchers WHERE cash_box_id = v_id AND status = 'Pending') THEN
      RAISE EXCEPTION 'Approve or reject the pending vouchers of this cash box before making it inactive.';
    END IF;
    IF lower(v_name) <> lower(trim(v_existing.name))
       AND EXISTS (SELECT 1 FROM public.ledger_accounts
                    WHERE lower(trim(account_name)) = lower(v_name) AND id <> v_existing.ledger_account_id) THEN
      RAISE EXCEPTION 'A ledger named "%" already exists in Chart of Accounts. Use another name.', v_name;
    END IF;

    UPDATE public.ledger_accounts
       SET account_name = v_name,
           is_active    = (v_status = 'Active'),
           opening_balance = CASE WHEN p ? 'opening_balance' THEN v_opening ELSE opening_balance END
     WHERE id = v_existing.ledger_account_id;

    UPDATE public.cash_master
       SET name = v_name, location = v_location,
           custodian_user_id = v_custodian, custodian_name = public.app_user_display_name(v_custodian),
           cost_centre_id = v_cc, cost_centre_name = v_cc_name, cash_limit = v_limit,
           status = v_status, remarks = NULLIF(trim(COALESCE(p ->> 'remarks', '')), ''), updated_at = now()
     WHERE id = v_id
     RETURNING * INTO v_row;
  END IF;

  PERFORM set_config('app.bank_sync', 'off', true);

  -- Allowed users (replace the list when given)
  IF p ? 'allowed_user_ids' THEN
    SELECT COALESCE(array_agg(DISTINCT x::UUID), ARRAY[]::UUID[])
      INTO v_users
      FROM jsonb_array_elements_text(COALESCE(p -> 'allowed_user_ids', '[]'::JSONB)) AS x
     WHERE NULLIF(trim(x), '') IS NOT NULL;

    DELETE FROM public.cash_box_users WHERE cash_box_id = v_row.id AND NOT (user_id = ANY (v_users));
    INSERT INTO public.cash_box_users (cash_box_id, user_id, user_name)
    SELECT v_row.id, u.id, public.app_user_display_name(u.id)
      FROM auth.users u
     WHERE u.id = ANY (v_users)
    ON CONFLICT (cash_box_id, user_id) DO NOTHING;
  END IF;

  RETURN to_jsonb(v_row);
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_cash_box(p_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_ledger UUID;
BEGIN
  IF NOT public.cash_is_manager() THEN
    RAISE EXCEPTION 'Only Admin or Accounts users can manage cash boxes.';
  END IF;
  SELECT ledger_account_id INTO v_ledger FROM public.cash_master WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  IF EXISTS (SELECT 1 FROM public.cash_vouchers WHERE cash_box_id = p_id)
  OR EXISTS (SELECT 1 FROM public.journal_lines WHERE account_id = v_ledger)
  OR (to_regclass('public.contra_vouchers') IS NOT NULL
      AND EXISTS (SELECT 1 FROM public.contra_vouchers WHERE cash_ledger_id = v_ledger)) THEN
    RAISE EXCEPTION 'This cash box has transactions. Mark it Inactive instead of deleting it.';
  END IF;

  PERFORM set_config('app.bank_sync', 'on', true);
  DELETE FROM public.cash_master WHERE id = p_id;
  DELETE FROM public.ledger_balances WHERE account_id = v_ledger;
  DELETE FROM public.ledger_accounts WHERE id = v_ledger;
  PERFORM set_config('app.bank_sync', 'off', true);
END;
$$;

-- People who can be custodian / allowed users (Admin / Accounts only)
CREATE OR REPLACE FUNCTION public.cash_user_options()
RETURNS TABLE (user_id UUID, display_name TEXT, email TEXT, roles TEXT[])
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
BEGIN
  IF NOT public.cash_is_manager() THEN
    RAISE EXCEPTION 'Only Admin or Accounts users can see this list.';
  END IF;
  RETURN QUERY
  SELECT u.id,
         public.app_user_display_name(u.id),
         u.email::TEXT,
         public.app_user_roles(u.id)
    FROM auth.users u
   WHERE u.email IS NOT NULL
   ORDER BY 2;
END;
$$;

-- Boxes the current user can see, with balances from the books
CREATE OR REPLACE FUNCTION public.cash_box_summary()
RETURNS TABLE (
  id UUID, name TEXT, location TEXT, custodian_user_id UUID, custodian_name TEXT,
  cost_centre_id UUID, cost_centre_name TEXT, cash_limit NUMERIC, status TEXT, remarks TEXT,
  ledger_account_id UUID, ledger_code TEXT, ledger_name TEXT, opening_balance NUMERIC,
  balance NUMERIC, pending_receipts NUMERIC, pending_payments NUMERIC,
  allowed_user_ids UUID[], allowed_user_names TEXT[], can_post BOOLEAN
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.id, c.name, c.location, c.custodian_user_id, c.custodian_name,
         c.cost_centre_id, c.cost_centre_name, c.cash_limit, c.status, c.remarks,
         c.ledger_account_id, l.account_code, l.account_name, l.opening_balance,
         public.ledger_current_balance(c.ledger_account_id),
         COALESCE((SELECT SUM(v.amount) FROM public.cash_vouchers v
                    WHERE v.cash_box_id = c.id AND v.status = 'Pending' AND v.voucher_type = 'RECEIPT'), 0),
         COALESCE((SELECT SUM(v.amount) FROM public.cash_vouchers v
                    WHERE v.cash_box_id = c.id AND v.status = 'Pending' AND v.voucher_type = 'PAYMENT'), 0),
         COALESCE((SELECT array_agg(u.user_id ORDER BY u.user_name) FROM public.cash_box_users u WHERE u.cash_box_id = c.id), ARRAY[]::UUID[]),
         COALESCE((SELECT array_agg(u.user_name ORDER BY u.user_name) FROM public.cash_box_users u WHERE u.cash_box_id = c.id), ARRAY[]::TEXT[]),
         c.status = 'Active' AND public.cash_box_allowed(c.id)
    FROM public.cash_master c
    JOIN public.ledger_accounts l ON l.id = c.ledger_account_id
   WHERE public.cash_box_allowed(c.id)
   ORDER BY c.status, c.name;
$$;

REVOKE EXECUTE ON FUNCTION public.save_cash_box(JSONB), public.delete_cash_box(UUID),
  public.cash_user_options(), public.cash_box_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_cash_box(JSONB), public.delete_cash_box(UUID),
  public.cash_user_options(), public.cash_box_summary() TO authenticated;


-- -----------------------------------------------------------------------------
-- 7. Cash vouchers: numbering, limits, posting
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.gl_entry_prefix(p_entry_type TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_entry_type
    WHEN 'Manual'       THEN 'JV'
    WHEN 'Bank Receipt' THEN 'BR'
    WHEN 'Bank Payment' THEN 'BP'
    WHEN 'Cash Receipt' THEN 'CR'
    WHEN 'Cash Payment' THEN 'CP'
    WHEN 'Contra'       THEN 'CT'
    WHEN 'Reversal'     THEN 'RV'
    ELSE 'JE'
  END;
$$;

CREATE OR REPLACE FUNCTION public.next_cash_voucher_no(p_type TEXT, p_date DATE)
RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE
  v_period UUID;
  v_base   TEXT;
  v_max    INT;
BEGIN
  SELECT id INTO v_period FROM public.fiscal_periods
   WHERE p_date BETWEEN start_date AND end_date ORDER BY start_date DESC LIMIT 1;
  v_base := CASE p_type WHEN 'RECEIPT' THEN 'CR' ELSE 'CP' END || '/' || public.gl_fy_label(v_period, p_date) || '/';
  PERFORM pg_advisory_xact_lock(hashtext('cash_voucher_no_' || v_base));
  SELECT COALESCE(MAX(substring(voucher_no FROM length(v_base) + 1)::INT), 0)
    INTO v_max
    FROM public.cash_vouchers
   WHERE voucher_no LIKE v_base || '%'
     AND substring(voucher_no FROM length(v_base) + 1) ~ '^\d+$';
  RETURN v_base || lpad((v_max + 1)::TEXT, 4, '0');
END;
$$;

-- Income Tax cash limits. Returns a warning text, or NULL when within limits.
CREATE OR REPLACE FUNCTION public.cash_limit_warning(
  p_type TEXT, p_date DATE, p_payee_key TEXT, p_payee_name TEXT,
  p_category TEXT, p_amount NUMERIC, p_exclude UUID
) RETURNS TEXT LANGUAGE plpgsql STABLE AS $$
DECLARE
  v_total NUMERIC := p_amount;
  v_limit NUMERIC;
  v_who   TEXT := COALESCE(NULLIF(trim(p_payee_name), ''), 'one person');
BEGIN
  IF p_payee_key IS NOT NULL THEN
    SELECT p_amount + COALESCE(SUM(amount), 0) INTO v_total
      FROM public.cash_vouchers
     WHERE payee_key = p_payee_key AND transaction_date = p_date AND voucher_type = p_type
       AND status IN ('Pending', 'Approved') AND id IS DISTINCT FROM p_exclude;
  END IF;

  IF p_type = 'PAYMENT' THEN
    v_limit := CASE WHEN p_category = 'Transport Payment' THEN 35000 ELSE 10000 END;
    IF v_total > v_limit THEN
      RETURN format('Cash paid to %s on %s totals Rs %s, above the Rs %s per person per day limit.',
                    v_who, to_char(p_date, 'DD Mon YYYY'), to_char(v_total, 'FM999999999990.00'), to_char(v_limit, 'FM999999990'));
    END IF;
  ELSE
    IF v_total >= 200000 THEN
      RETURN format('Cash received from %s on %s totals Rs %s, at or above the Rs 2,00,000 limit.',
                    v_who, to_char(p_date, 'DD Mon YYYY'), to_char(v_total, 'FM999999999990.00'));
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

-- Posts an approved voucher. Journal entry number = voucher number.
CREATE OR REPLACE FUNCTION public.gl_post_cash_voucher(v public.cash_vouchers)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cash  UUID;
  v_entry UUID;
  v_narr  TEXT;
  v_cc    UUID := v.cost_centre_id;
BEGIN
  SELECT ledger_account_id INTO v_cash FROM public.cash_master WHERE id = v.cash_box_id;
  IF v_cash IS NULL THEN RAISE EXCEPTION 'Cash box not found for %.', v.voucher_no; END IF;
  IF v_cash = v.ledger_account_id THEN
    RAISE EXCEPTION 'Voucher %: the ledger cannot be the cash box itself.', v.voucher_no;
  END IF;

  v_narr := v.voucher_no || ' - ' || COALESCE(NULLIF(v.party_name, ''), v.ledger_account_name, '')
            || COALESCE(' - ' || NULLIF(COALESCE(NULLIF(v.narration, ''), v.sub_type, v.category), ''), '');

  INSERT INTO public.journal_entries (
    entry_no, entry_date, period_id, entry_type, source_document_type, source_document_id,
    narration, created_by, status
  ) VALUES (
    v.voucher_no, v.transaction_date, public.gl_period_for_date(v.transaction_date),
    CASE v.voucher_type WHEN 'RECEIPT' THEN 'Cash Receipt' ELSE 'Cash Payment' END,
    'cash_voucher', v.id::TEXT, v_narr, auth.uid(), 'Posted'
  ) RETURNING id INTO v_entry;

  IF v.voucher_type = 'RECEIPT' THEN
    INSERT INTO public.journal_lines (journal_entry_id, account_id, debit_amount, credit_amount, cost_center_id) VALUES
      (v_entry, v_cash, v.amount, 0, NULL),
      (v_entry, v.ledger_account_id, 0, v.amount, v_cc);
  ELSE
    INSERT INTO public.journal_lines (journal_entry_id, account_id, debit_amount, credit_amount, cost_center_id) VALUES
      (v_entry, v.ledger_account_id, v.amount, 0, v_cc),
      (v_entry, v_cash, 0, v.amount, NULL);
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.next_cash_voucher_no(TEXT, DATE) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.gl_post_cash_voucher(public.cash_vouchers) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.cash_limit_warning(TEXT, DATE, TEXT, TEXT, TEXT, NUMERIC, UUID) FROM PUBLIC, anon, authenticated;


-- -----------------------------------------------------------------------------
-- 8. Cash voucher actions
-- -----------------------------------------------------------------------------
-- Save (new or edit a Pending / Rejected voucher). Always saved as Pending.
-- p: id, voucher_type, transaction_date, cash_box_id, party_type, party_id, party_name,
--    ledger_account_id (optional when the party has its own ledger), category, sub_type,
--    amount, cost_centre_id, project_id, project_name, reference_no, narration, limit_reason
CREATE OR REPLACE FUNCTION public.save_cash_voucher(p JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid       UUID := auth.uid();
  v_id        UUID := NULLIF(trim(COALESCE(p ->> 'id', '')), '')::UUID;
  v_old       public.cash_vouchers%ROWTYPE;
  v_type      TEXT := upper(trim(COALESCE(p ->> 'voucher_type', '')));
  v_date      DATE := NULLIF(p ->> 'transaction_date', '')::DATE;
  v_box       public.cash_master%ROWTYPE;
  v_ptype     TEXT := COALESCE(NULLIF(trim(p ->> 'party_type'), ''), 'Other');
  v_pid       TEXT := NULLIF(trim(COALESCE(p ->> 'party_id', '')), '');
  v_pname     TEXT := NULLIF(trim(COALESCE(p ->> 'party_name', '')), '');
  v_ledger    UUID;
  v_lrow      public.ledger_accounts%ROWTYPE;
  v_amount    NUMERIC := round(COALESCE(NULLIF(p ->> 'amount', '')::NUMERIC, 0), 2);
  v_cc        UUID := NULLIF(NULLIF(trim(COALESCE(p ->> 'cost_centre_id', '')), ''), 'none')::UUID;
  v_cc_name   TEXT;
  v_category  TEXT := NULLIF(trim(COALESCE(p ->> 'category', '')), '');
  v_payee     TEXT;
  v_warning   TEXT;
  v_reason    TEXT := NULLIF(trim(COALESCE(p ->> 'limit_reason', '')), '');
  v_row       public.cash_vouchers%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Sign in to enter cash vouchers.'; END IF;
  IF v_type NOT IN ('RECEIPT', 'PAYMENT') THEN RAISE EXCEPTION 'Choose Cash Receipt or Cash Payment.'; END IF;
  IF v_date IS NULL THEN RAISE EXCEPTION 'Enter the date.'; END IF;
  IF v_amount <= 0 THEN RAISE EXCEPTION 'Enter an amount above zero.'; END IF;
  IF v_ptype NOT IN ('Vendor', 'Subcontractor', 'Customer', 'Employee', 'Other') THEN
    RAISE EXCEPTION 'Unknown party type "%".', v_ptype;
  END IF;

  IF v_id IS NOT NULL THEN
    SELECT * INTO v_old FROM public.cash_vouchers WHERE id = v_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Voucher not found.'; END IF;
    IF v_old.status NOT IN ('Pending', 'Rejected') THEN
      RAISE EXCEPTION '% is %. Approved vouchers are not edited: cancel it and enter a new one.', v_old.voucher_no, v_old.status;
    END IF;
    IF v_old.submitted_by IS DISTINCT FROM v_uid AND NOT public.cash_is_manager() THEN
      RAISE EXCEPTION 'Only the person who entered % (or Admin / Accounts) can edit it.', v_old.voucher_no;
    END IF;
    IF v_old.voucher_type <> v_type THEN
      RAISE EXCEPTION 'A receipt cannot be changed into a payment. Cancel it and enter a new voucher.';
    END IF;
  END IF;

  SELECT * INTO v_box FROM public.cash_master WHERE id = NULLIF(p ->> 'cash_box_id', '')::UUID;
  IF NOT FOUND THEN RAISE EXCEPTION 'Choose a cash box.'; END IF;
  IF v_box.status <> 'Active' THEN RAISE EXCEPTION 'Cash box "%" is inactive.', v_box.name; END IF;
  IF NOT public.cash_box_allowed(v_box.id) THEN
    RAISE EXCEPTION 'You are not allowed to enter vouchers in "%". Ask Admin / Accounts to add you in Cash Master.', v_box.name;
  END IF;

  -- Ledger: chosen one, else the party's own ledger
  IF NULLIF(trim(COALESCE(p ->> 'ledger_account_id', '')), '') IS NOT NULL THEN
    SELECT * INTO v_lrow FROM public.ledger_accounts WHERE id = (p ->> 'ledger_account_id')::UUID;
    IF NOT FOUND THEN RAISE EXCEPTION 'Ledger not found.'; END IF;
    v_ledger := v_lrow.id;
  ELSIF v_ptype <> 'Other' AND v_pname IS NOT NULL THEN
    v_ledger := public.get_or_create_party_ledger(v_ptype, v_pid, v_pname);
    SELECT * INTO v_lrow FROM public.ledger_accounts WHERE id = v_ledger;
  END IF;
  IF v_ledger IS NULL THEN
    RAISE EXCEPTION 'Select the ledger this amount belongs to (or a vendor / subcontractor / customer / employee).';
  END IF;
  IF NOT COALESCE(v_lrow.is_active, true) THEN
    RAISE EXCEPTION 'Ledger "%" is inactive.', v_lrow.account_name;
  END IF;
  IF COALESCE(v_lrow.is_control_account, false) THEN
    RAISE EXCEPTION 'Ledger "%" is a control account and cannot be used directly.', v_lrow.account_name;
  END IF;
  IF v_lrow.sub_group = 'Cash-in-Hand'
     OR EXISTS (SELECT 1 FROM public.bank_master WHERE ledger_account_id = v_ledger) THEN
    RAISE EXCEPTION 'Cash and bank movements are entered as Contra, not as a cash voucher.';
  END IF;

  IF v_cc IS NOT NULL THEN
    SELECT cost_centre INTO v_cc_name FROM public.cost_centre_master WHERE id = v_cc;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cost centre not found.'; END IF;
  END IF;

  -- One person = same party record, or the same typed name
  v_payee := CASE
    WHEN v_ptype <> 'Other' AND v_pid IS NOT NULL THEN v_ptype || ':' || v_pid
    WHEN v_pname IS NOT NULL THEN 'name:' || lower(v_pname)
    ELSE NULL
  END;

  v_warning := public.cash_limit_warning(v_type, v_date, v_payee, v_pname, v_category, v_amount, v_id);
  IF v_warning IS NOT NULL AND v_reason IS NULL THEN
    RAISE EXCEPTION 'CASH_LIMIT|%', v_warning;
  END IF;

  IF v_warning IS NOT NULL THEN
    PERFORM set_config('app.audit_reason', 'Cash limit: ' || v_reason, true);
  END IF;

  IF v_old.id IS NULL THEN
    INSERT INTO public.cash_vouchers (
      voucher_no, voucher_type, transaction_date, cash_box_id, party_type, party_id, party_name, payee_key,
      ledger_account_id, ledger_account_name, category, sub_type, amount, cost_centre_id, cost_centre_name,
      project_id, project_name, reference_no, narration, limit_warning, limit_reason, status,
      submitted_by, submitted_by_name, submitted_at
    ) VALUES (
      public.next_cash_voucher_no(v_type, v_date), v_type, v_date, v_box.id, v_ptype, v_pid, v_pname, v_payee,
      v_ledger, v_lrow.account_name, v_category, NULLIF(trim(COALESCE(p ->> 'sub_type', '')), ''), v_amount,
      v_cc, v_cc_name, NULLIF(trim(COALESCE(p ->> 'project_id', '')), ''), NULLIF(trim(COALESCE(p ->> 'project_name', '')), ''),
      NULLIF(trim(COALESCE(p ->> 'reference_no', '')), ''), NULLIF(trim(COALESCE(p ->> 'narration', '')), ''),
      v_warning, CASE WHEN v_warning IS NOT NULL THEN v_reason END, 'Pending',
      v_uid, public.app_user_display_name(v_uid), now()
    ) RETURNING * INTO v_row;
  ELSE
    UPDATE public.cash_vouchers SET
      transaction_date = v_date, cash_box_id = v_box.id, party_type = v_ptype, party_id = v_pid,
      party_name = v_pname, payee_key = v_payee, ledger_account_id = v_ledger, ledger_account_name = v_lrow.account_name,
      category = v_category, sub_type = NULLIF(trim(COALESCE(p ->> 'sub_type', '')), ''), amount = v_amount,
      cost_centre_id = v_cc, cost_centre_name = v_cc_name,
      project_id = NULLIF(trim(COALESCE(p ->> 'project_id', '')), ''), project_name = NULLIF(trim(COALESCE(p ->> 'project_name', '')), ''),
      reference_no = NULLIF(trim(COALESCE(p ->> 'reference_no', '')), ''), narration = NULLIF(trim(COALESCE(p ->> 'narration', '')), ''),
      limit_warning = v_warning, limit_reason = CASE WHEN v_warning IS NOT NULL THEN v_reason END,
      status = 'Pending', rejected_by_name = NULL, rejected_at = NULL, rejection_reason = NULL,
      updated_at = now()
    WHERE id = v_old.id
    RETURNING * INTO v_row;
  END IF;

  PERFORM set_config('app.audit_reason', '', true);
  RETURN to_jsonb(v_row);
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_cash_voucher(p_id UUID, p_notes TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v       public.cash_vouchers%ROWTYPE;
  v_cash  UUID;
  v_bal   NUMERIC;
  v_name  TEXT;
BEGIN
  IF NOT public.cash_is_manager() THEN
    RAISE EXCEPTION 'Only Admin or Accounts users can approve cash vouchers.';
  END IF;
  SELECT * INTO v FROM public.cash_vouchers WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Voucher not found.'; END IF;
  IF v.status <> 'Pending' THEN RAISE EXCEPTION '% is %, not Pending.', v.voucher_no, v.status; END IF;
  IF v.submitted_by = auth.uid() AND NOT public.app_user_has_role(ARRAY['Admin']) THEN
    RAISE EXCEPTION 'You entered %. Another Admin / Accounts user must approve it.', v.voucher_no;
  END IF;

  SELECT c.ledger_account_id, c.name INTO v_cash, v_name FROM public.cash_master c WHERE c.id = v.cash_box_id;
  IF v.voucher_type = 'PAYMENT' THEN
    v_bal := public.ledger_current_balance(v_cash);
    IF v_bal - v.amount < 0 THEN
      RAISE EXCEPTION 'Not enough cash in "%": balance Rs %, payment Rs %. Approve receipts or record the cash withdrawal (Contra) first.',
        v_name, to_char(v_bal, 'FM999999999990.00'), to_char(v.amount, 'FM999999999990.00');
    END IF;
  END IF;

  PERFORM set_config('app.audit_reason', COALESCE(NULLIF(trim(p_notes), ''), ''), true);
  UPDATE public.cash_vouchers
     SET status = 'Approved', approved_by = auth.uid(), approved_by_name = public.app_user_display_name(auth.uid()),
         approved_at = now(), approval_notes = NULLIF(trim(COALESCE(p_notes, '')), ''), updated_at = now()
   WHERE id = p_id
   RETURNING * INTO v;
  PERFORM set_config('app.audit_reason', '', true);

  PERFORM public.gl_post_cash_voucher(v);
  RETURN to_jsonb(v);
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_cash_voucher(p_id UUID, p_reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v public.cash_vouchers%ROWTYPE;
BEGIN
  IF NOT public.cash_is_manager() THEN
    RAISE EXCEPTION 'Only Admin or Accounts users can reject cash vouchers.';
  END IF;
  IF NULLIF(trim(COALESCE(p_reason, '')), '') IS NULL THEN RAISE EXCEPTION 'Enter the reason for rejecting.'; END IF;
  SELECT * INTO v FROM public.cash_vouchers WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Voucher not found.'; END IF;
  IF v.status <> 'Pending' THEN RAISE EXCEPTION '% is %, not Pending.', v.voucher_no, v.status; END IF;

  PERFORM set_config('app.audit_reason', trim(p_reason), true);
  UPDATE public.cash_vouchers
     SET status = 'Rejected', rejected_by_name = public.app_user_display_name(auth.uid()), rejected_at = now(),
         rejection_reason = trim(p_reason), updated_at = now()
   WHERE id = p_id
   RETURNING * INTO v;
  PERFORM set_config('app.audit_reason', '', true);
  RETURN to_jsonb(v);
END;
$$;

-- Cancel: Approved -> reversal in the books (Admin / Accounts);
--         Pending / Rejected -> withdrawn (the person who entered it, or Admin / Accounts).
CREATE OR REPLACE FUNCTION public.cancel_cash_voucher(p_id UUID, p_reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v public.cash_vouchers%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first.'; END IF;
  IF NULLIF(trim(COALESCE(p_reason, '')), '') IS NULL THEN RAISE EXCEPTION 'Enter the reason for cancelling.'; END IF;
  SELECT * INTO v FROM public.cash_vouchers WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Voucher not found.'; END IF;
  IF v.status = 'Cancelled' THEN RAISE EXCEPTION '% is already cancelled.', v.voucher_no; END IF;

  IF v.status = 'Approved' THEN
    IF NOT public.cash_is_manager() THEN
      RAISE EXCEPTION 'Only Admin or Accounts users can cancel an approved voucher.';
    END IF;
  ELSIF v.submitted_by IS DISTINCT FROM auth.uid() AND NOT public.cash_is_manager() THEN
    RAISE EXCEPTION 'Only the person who entered % (or Admin / Accounts) can cancel it.', v.voucher_no;
  END IF;

  PERFORM set_config('app.audit_reason', trim(p_reason), true);
  UPDATE public.cash_vouchers
     SET status = 'Cancelled', cancelled_by_name = public.app_user_display_name(auth.uid()), cancelled_at = now(),
         cancel_reason = trim(p_reason), updated_at = now()
   WHERE id = p_id;
  PERFORM set_config('app.audit_reason', '', true);

  IF v.status = 'Approved' THEN
    PERFORM public.gl_reverse_source('cash_voucher', v.id::TEXT);
  END IF;

  SELECT * INTO v FROM public.cash_vouchers WHERE id = p_id;
  RETURN to_jsonb(v);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.save_cash_voucher(JSONB), public.approve_cash_voucher(UUID, TEXT),
  public.reject_cash_voucher(UUID, TEXT), public.cancel_cash_voucher(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_cash_voucher(JSONB), public.approve_cash_voucher(UUID, TEXT),
  public.reject_cash_voucher(UUID, TEXT), public.cancel_cash_voucher(UUID, TEXT) TO authenticated;


-- -----------------------------------------------------------------------------
-- 9. Cash Book (from the books: approved vouchers, contra, reversals)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cash_book(p_box UUID, p_from DATE, p_to DATE)
RETURNS TABLE (
  sort_no BIGINT, entry_date DATE, entry_no TEXT, entry_type TEXT, particulars TEXT,
  narration TEXT, receipt NUMERIC, payment NUMERIC, balance NUMERIC
) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_ledger  UUID;
  v_opening NUMERIC;
BEGIN
  IF NOT public.cash_box_allowed(p_box) THEN
    RAISE EXCEPTION 'You cannot view this cash box.';
  END IF;
  SELECT ledger_account_id INTO v_ledger FROM public.cash_master WHERE id = p_box;

  SELECT COALESCE(l.opening_balance, 0) + COALESCE((
           SELECT SUM(jl.debit_amount - jl.credit_amount)
             FROM public.journal_lines jl
             JOIN public.journal_entries je ON je.id = jl.journal_entry_id
            WHERE jl.account_id = v_ledger AND je.status IN ('Posted', 'Reversed') AND je.entry_date < p_from), 0)
    INTO v_opening
    FROM public.ledger_accounts l WHERE l.id = v_ledger;

  RETURN QUERY
  SELECT 0::BIGINT, p_from, NULL::TEXT, 'Opening'::TEXT, 'Opening balance'::TEXT, NULL::TEXT,
         NULL::NUMERIC, NULL::NUMERIC, v_opening
  UNION ALL
  SELECT row_number() OVER (ORDER BY je.entry_date, je.created_at, je.id),
         je.entry_date, je.entry_no, je.entry_type,
         (SELECT string_agg(la.account_name, ', ' ORDER BY la.account_name)
            FROM public.journal_lines o JOIN public.ledger_accounts la ON la.id = o.account_id
           WHERE o.journal_entry_id = je.id AND o.account_id <> v_ledger),
         je.narration,
         NULLIF(jl.debit_amount, 0), NULLIF(jl.credit_amount, 0),
         v_opening + SUM(jl.debit_amount - jl.credit_amount)
                       OVER (ORDER BY je.entry_date, je.created_at, je.id ROWS UNBOUNDED PRECEDING)
    FROM public.journal_lines jl
    JOIN public.journal_entries je ON je.id = jl.journal_entry_id
   WHERE jl.account_id = v_ledger AND je.status IN ('Posted', 'Reversed')
     AND je.entry_date BETWEEN p_from AND p_to
   ORDER BY 1;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cash_book(UUID, DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cash_book(UUID, DATE, DATE) TO authenticated;


-- -----------------------------------------------------------------------------
-- 10. Fiscal period lock (same rule as bank / contra / imprest)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regprocedure('public.enforce_open_fiscal_period_by_date()') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_enforce_period_cash_vouchers ON public.cash_vouchers;
    CREATE TRIGGER trg_enforce_period_cash_vouchers
      BEFORE INSERT OR UPDATE OR DELETE ON public.cash_vouchers
      FOR EACH ROW EXECUTE FUNCTION public.enforce_open_fiscal_period_by_date();
  END IF;
END $$;


-- -----------------------------------------------------------------------------
-- 11. Access: read by rule, write only through the functions above
-- -----------------------------------------------------------------------------
ALTER TABLE public.cash_master    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_box_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_vouchers  ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cash_master_read" ON public.cash_master;
CREATE POLICY "cash_master_read" ON public.cash_master
  FOR SELECT TO authenticated USING (public.cash_box_allowed(id));

DROP POLICY IF EXISTS "cash_box_users_read" ON public.cash_box_users;
CREATE POLICY "cash_box_users_read" ON public.cash_box_users
  FOR SELECT TO authenticated USING (public.cash_is_manager() OR user_id = auth.uid());

DROP POLICY IF EXISTS "cash_vouchers_read" ON public.cash_vouchers;
CREATE POLICY "cash_vouchers_read" ON public.cash_vouchers
  FOR SELECT TO authenticated USING (public.cash_box_allowed(cash_box_id));

REVOKE ALL ON public.cash_master, public.cash_box_users, public.cash_vouchers FROM anon, authenticated;
GRANT SELECT ON public.cash_master, public.cash_box_users, public.cash_vouchers TO authenticated;


-- -----------------------------------------------------------------------------
-- 12. Audit log
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regprocedure('public.audit_enable_table(text,text,text,text[])') IS NOT NULL THEN
    PERFORM public.audit_enable_table('cash_master',    'accounts', 'Cash box',         ARRAY['name', 'location']);
    PERFORM public.audit_enable_table('cash_box_users', 'accounts', 'Cash box user',    ARRAY['user_name']);
    PERFORM public.audit_enable_table('cash_vouchers',  'accounts', 'Cash voucher',     ARRAY['voucher_no', 'party_name']);
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
