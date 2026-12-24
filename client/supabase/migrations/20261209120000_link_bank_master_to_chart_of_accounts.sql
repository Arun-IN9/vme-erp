-- =============================================================================
-- Bank Master, Chart of Accounts, Bank Receipt / Payment, Contra
-- Standard double-entry accounting (Tally-style ledgers and groups)
-- =============================================================================
-- Run this on a database whose accounts test data you have cleared.
-- It is safe to run more than once.
--
-- How it works
--   * account_groups      Fixed list of standard groups (Bank Accounts,
--                         Sundry Creditors, Direct Expenses, ...). Every ledger
--                         belongs to one group; the group decides its nature
--                         (Asset / Liability / Equity / Revenue / Expense).
--   * Bank ledgers        Created and maintained only by Bank Master
--                         (save_bank_account / delete_bank_account).
--                         Current/Savings/etc -> "Bank Accounts",
--                         OD / CC              -> "Bank OD A/c".
--   * Party ledgers       One ledger per vendor / subcontractor (Sundry
--                         Creditors), customer (Sundry Debtors) and employee
--                         (Employees). Created automatically the first time the
--                         party appears on a voucher.
--   * Cash in Hand        Created automatically (group Cash-in-Hand); used by
--                         Contra.
--   * Bank Payment        Dr <ledger>         Cr <bank ledger>
--   * Bank Receipt        Dr <bank ledger>    Cr <ledger>
--       <ledger> = ledger picked on the voucher, otherwise the party's ledger.
--       A voucher without either cannot be saved.
--   * Contra              Cash deposit:   Dr Bank        Cr Cash in Hand
--                         Cash withdrawal:Dr Cash in Hand Cr Bank
--                         Own transfer:   Dr To-bank     Cr From-bank
--   * Every posting goes to journal_entries / journal_lines (same engine as
--     manual journals, Trial Balance, P&L). Editing / cancelling / deleting a
--     voucher reverses its entry and posts the new one. Closed fiscal periods
--     are blocked; a voucher date needs an open fiscal period.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 0. Remove objects from the earlier (temporary) versions of this migration
-- -----------------------------------------------------------------------------
DROP VIEW IF EXISTS public.party_ledger_balances;
DROP VIEW IF EXISTS public.bank_account_balances;
DROP TABLE IF EXISTS public.ledger_mappings;

DROP FUNCTION IF EXISTS public.seed_standard_coa() CASCADE;
DROP FUNCTION IF EXISTS public.gl_remap_suspense() CASCADE;
DROP FUNCTION IF EXISTS public.gl_source_uses_ledger(TEXT, TEXT, UUID) CASCADE;
DROP FUNCTION IF EXISTS public.gl_ledger_mapping(TEXT, TEXT, TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.gl_bank_voucher_counter(public.bank_vouchers) CASCADE;
DROP FUNCTION IF EXISTS public.gl_post_pair_party(TEXT, TEXT, TEXT, DATE, TEXT, UUID, UUID, NUMERIC, BOOLEAN, TEXT, TEXT, TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.gl_suspense_ledger() CASCADE;
DROP FUNCTION IF EXISTS public.gl_resolve_ledger(TEXT, TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.gl_system_ledger(TEXT, TEXT, TEXT, TEXT, TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.gl_contra_counter(TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.bank_ledger_class(TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.trg_bank_voucher_gl() CASCADE;
DROP FUNCTION IF EXISTS public.trg_contra_voucher_gl() CASCADE;
DROP FUNCTION IF EXISTS public.guard_bank_ledger_accounts() CASCADE;

ALTER TABLE public.journal_lines DROP COLUMN IF EXISTS party_type;
ALTER TABLE public.journal_lines DROP COLUMN IF EXISTS party_id;
ALTER TABLE public.journal_lines DROP COLUMN IF EXISTS party_name;

DELETE FROM public.ledger_accounts l
 WHERE l.account_name = 'Bank Suspense - Unmapped'
   AND NOT EXISTS (SELECT 1 FROM public.journal_lines jl WHERE jl.account_id = l.id);


-- -----------------------------------------------------------------------------
-- 1. Account groups (standard list)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.account_groups (
    group_name  TEXT PRIMARY KEY,
    nature      TEXT NOT NULL CHECK (nature IN ('Asset', 'Liability', 'Equity', 'Revenue', 'Expense')),
    managed_by  TEXT CHECK (managed_by IN ('bank', 'party')),  -- NULL = ledgers created in Chart of Accounts
    sort_order  INT NOT NULL DEFAULT 0,
    description TEXT
);

GRANT SELECT ON public.account_groups TO authenticated;
GRANT ALL ON public.account_groups TO service_role;
ALTER TABLE public.account_groups ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated can read account_groups" ON public.account_groups;
CREATE POLICY "Authenticated can read account_groups" ON public.account_groups
  FOR SELECT TO authenticated USING (true);

INSERT INTO public.account_groups (group_name, nature, managed_by, sort_order, description) VALUES
  ('Bank Accounts',            'Asset',     'bank',  10, 'Current / savings / FD accounts. Created from Bank Master.'),
  ('Cash-in-Hand',             'Asset',     NULL,    20, 'Cash ledgers (Cash in Hand, petty cash).'),
  ('Sundry Debtors',           'Asset',     'party', 30, 'Customers. Created automatically from vouchers.'),
  ('Loans & Advances (Asset)', 'Asset',     NULL,    40, 'Advances given to vendors / staff, loans given.'),
  ('Deposits (Asset)',         'Asset',     NULL,    50, 'Security deposits, EMD, rent deposits paid.'),
  ('Stock-in-Hand',            'Asset',     NULL,    60, 'Raw material, WIP, finished goods.'),
  ('Current Assets',           'Asset',     NULL,    70, 'Other current assets, prepaid expenses, TDS receivable.'),
  ('Fixed Assets',             'Asset',     NULL,    80, 'Plant & machinery, moulds, vehicles, buildings.'),
  ('Investments',              'Asset',     NULL,    90, 'Investments.'),
  ('Bank OD A/c',              'Liability', 'bank', 110, 'Overdraft / cash credit accounts. Created from Bank Master.'),
  ('Sundry Creditors',         'Liability', 'party',120, 'Vendors and subcontractors. Created automatically from vouchers.'),
  ('Employees',                'Liability', 'party',130, 'Employee personal accounts. Created automatically from vouchers.'),
  ('Duties & Taxes',           'Liability', NULL,   140, 'GST input / output, TDS payable, PF & ESI.'),
  ('Provisions',               'Liability', NULL,   150, 'Salary payable, expenses payable, provisions.'),
  ('Current Liabilities',      'Liability', NULL,   160, 'Advances received from customers, other payables.'),
  ('Secured Loans',            'Liability', NULL,   170, 'Term loans, vehicle loans.'),
  ('Unsecured Loans',          'Liability', NULL,   180, 'Loans from directors / others.'),
  ('Capital Account',          'Equity',    NULL,   210, 'Share capital / proprietor capital.'),
  ('Reserves & Surplus',       'Equity',    NULL,   220, 'Retained earnings, reserves.'),
  ('Sales Accounts',           'Revenue',   NULL,   310, 'Sales of precast products.'),
  ('Direct Incomes',           'Revenue',   NULL,   320, 'Erection / service income.'),
  ('Indirect Incomes',         'Revenue',   NULL,   330, 'Interest income, scrap sales, other income.'),
  ('Purchase Accounts',        'Expense',   NULL,   410, 'Material purchases.'),
  ('Direct Expenses',          'Expense',   NULL,   420, 'Labour, freight, power & fuel, machinery hire.'),
  ('Indirect Expenses',        'Expense',   NULL,   430, 'Salaries, rent, bank charges, admin expenses.')
ON CONFLICT (group_name) DO UPDATE
  SET nature = EXCLUDED.nature, managed_by = EXCLUDED.managed_by,
      sort_order = EXCLUDED.sort_order, description = EXCLUDED.description;


-- -----------------------------------------------------------------------------
-- 2. ledger_accounts additions
-- -----------------------------------------------------------------------------
ALTER TABLE public.ledger_accounts ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.ledger_accounts ADD COLUMN IF NOT EXISTS party_type TEXT;   -- Vendor | Subcontractor | Customer | Employee
ALTER TABLE public.ledger_accounts ADD COLUMN IF NOT EXISTS party_key  TEXT;   -- party id, or lower(name) when no id

CREATE UNIQUE INDEX IF NOT EXISTS uq_ledger_accounts_party
  ON public.ledger_accounts (party_type, party_key) WHERE party_type IS NOT NULL;

-- Ledger names must be unique (as in Tally) - only enforced if current data allows it
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.ledger_accounts GROUP BY lower(trim(account_name)) HAVING count(*) > 1) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS uq_ledger_accounts_name ON public.ledger_accounts (lower(trim(account_name)));
  ELSE
    RAISE NOTICE 'Duplicate ledger names exist; unique-name index not created. Clear the data and run again.';
  END IF;
END $$;


-- -----------------------------------------------------------------------------
-- 3. Helpers
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_bank_sync() RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT COALESCE(current_setting('app.bank_sync', true), '') = 'on';
$$;

-- Next free code for a prefix (AST / LIA / EQT / REV / EXP): highest suffix + 1
CREATE OR REPLACE FUNCTION public.next_ledger_code(p_prefix TEXT)
RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE
  v_max INT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('ledger_code_' || p_prefix));
  SELECT COALESCE(MAX((substring(account_code FROM '^' || p_prefix || '-(\d+)$'))::INT), 0)
    INTO v_max
    FROM public.ledger_accounts
   WHERE account_code ~ ('^' || p_prefix || '-\d+$');
  RETURN p_prefix || '-' || lpad((v_max + 1)::TEXT, 3, '0');
END;
$$;

CREATE OR REPLACE FUNCTION public.ledger_code_prefix(p_nature TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_nature WHEN 'Asset' THEN 'AST' WHEN 'Liability' THEN 'LIA' WHEN 'Equity' THEN 'EQT'
                       WHEN 'Revenue' THEN 'REV' ELSE 'EXP' END;
$$;

-- Creates a ledger in a group (code, nature and Dr/Cr side come from the group)
CREATE OR REPLACE FUNCTION public.create_ledger(
  p_name TEXT, p_group TEXT, p_opening NUMERIC DEFAULT 0, p_active BOOLEAN DEFAULT true,
  p_party_type TEXT DEFAULT NULL, p_party_key TEXT DEFAULT NULL
) RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE
  g  public.account_groups%ROWTYPE;
  v_id UUID;
BEGIN
  SELECT * INTO g FROM public.account_groups WHERE group_name = p_group;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown account group "%"', p_group; END IF;

  INSERT INTO public.ledger_accounts (
    account_code, account_name, account_group, sub_group, account_type,
    opening_balance, is_control_account, allow_manual_journal, is_active, party_type, party_key
  ) VALUES (
    public.next_ledger_code(public.ledger_code_prefix(g.nature)), trim(p_name), g.nature, g.group_name,
    CASE WHEN g.nature IN ('Asset', 'Expense') THEN 'Debit' ELSE 'Credit' END,
    COALESCE(p_opening, 0), false, true, p_active, p_party_type, p_party_key
  ) RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

-- Cash in Hand ledger (created once)
CREATE OR REPLACE FUNCTION public.gl_cash_ledger() RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE
  v_id UUID;
BEGIN
  SELECT id INTO v_id FROM public.ledger_accounts
   WHERE sub_group = 'Cash-in-Hand' AND is_active
   ORDER BY (lower(account_name) = 'cash in hand') DESC, created_at
   LIMIT 1;
  IF v_id IS NULL THEN
    -- Re-use an existing "Cash in Hand" ledger (e.g. created earlier under another group)
    SELECT l.id INTO v_id FROM public.ledger_accounts l
     WHERE lower(trim(l.account_name)) = 'cash in hand'
       AND l.party_type IS NULL
       AND NOT EXISTS (SELECT 1 FROM public.bank_master b WHERE b.ledger_account_id::TEXT = l.id::TEXT)
     LIMIT 1;
    IF v_id IS NOT NULL THEN
      UPDATE public.ledger_accounts
         SET sub_group = 'Cash-in-Hand', account_group = 'Asset', account_type = 'Debit', is_active = true
       WHERE id = v_id;
    ELSE
      v_id := public.create_ledger('Cash in Hand', 'Cash-in-Hand');
    END IF;
  END IF;
  RETURN v_id;
END;
$$;

DO $$ BEGIN PERFORM public.gl_cash_ledger(); END $$;


-- -----------------------------------------------------------------------------
-- 4. Ledger rules (group validity, managed ledgers)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_ledger_accounts() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  g public.account_groups%ROWTYPE;
  v_bank_linked BOOLEAN;
BEGIN
  NEW.updated_at := now();

  SELECT * INTO g FROM public.account_groups WHERE group_name = NEW.sub_group;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Choose a valid group for ledger "%".', NEW.account_name;
  END IF;
  NEW.account_group := g.nature;   -- nature always follows the group

  IF public.is_bank_sync() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF g.managed_by = 'bank' THEN
      RAISE EXCEPTION 'Bank ledgers are created from Bank Master.';
    ELSIF g.managed_by = 'party' AND NEW.party_type IS NULL THEN
      RAISE EXCEPTION 'Ledgers in "%" are created automatically when the party is used on a voucher.', g.group_name;
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE
  v_bank_linked := EXISTS (SELECT 1 FROM public.bank_master WHERE ledger_account_id = OLD.id);

  IF v_bank_linked THEN
    IF NEW.account_name    IS DISTINCT FROM OLD.account_name
    OR NEW.sub_group       IS DISTINCT FROM OLD.sub_group
    OR NEW.account_type    IS DISTINCT FROM OLD.account_type
    OR NEW.opening_balance IS DISTINCT FROM OLD.opening_balance
    OR NEW.is_active       IS DISTINCT FROM OLD.is_active
    OR NEW.account_code    IS DISTINCT FROM OLD.account_code THEN
      RAISE EXCEPTION 'Ledger "%" belongs to a bank account. Edit it from Bank Master.', OLD.account_name;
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

DROP TRIGGER IF EXISTS trg_guard_bank_ledger_accounts ON public.ledger_accounts;
DROP TRIGGER IF EXISTS trg_guard_ledger_accounts ON public.ledger_accounts;
CREATE TRIGGER trg_guard_ledger_accounts
BEFORE INSERT OR UPDATE ON public.ledger_accounts
FOR EACH ROW EXECUTE FUNCTION public.guard_ledger_accounts();


-- -----------------------------------------------------------------------------
-- 5. Bank Master <-> ledger
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'bank_master'
       AND column_name = 'ledger_account_id' AND data_type <> 'uuid'
  ) THEN
    ALTER TABLE public.bank_master DROP COLUMN ledger_account_id;
    ALTER TABLE public.bank_master ADD COLUMN ledger_account_id UUID;
  END IF;
END $$;

ALTER TABLE public.bank_master DROP CONSTRAINT IF EXISTS bank_master_ledger_account_id_fkey;
ALTER TABLE public.bank_master
  ADD CONSTRAINT bank_master_ledger_account_id_fkey
  FOREIGN KEY (ledger_account_id) REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_bank_master_ledger_account ON public.bank_master(ledger_account_id);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.bank_master WHERE ledger_account_id IS NULL) THEN
    ALTER TABLE public.bank_master ALTER COLUMN ledger_account_id SET NOT NULL;
  ELSE
    RAISE NOTICE 'Some banks have no ledger. Delete them and add them again from Bank Master, then re-run this migration.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.bank_master
     GROUP BY upper(regexp_replace(account_number, '\s', '', 'g')), upper(COALESCE(ifsc, ''))
    HAVING count(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS uq_bank_master_account_number
      ON public.bank_master (upper(regexp_replace(account_number, '\s', '', 'g')), upper(COALESCE(ifsc, '')));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.bank_ledger_group(p_account_type TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_account_type ILIKE '%overdraft%' OR p_account_type ILIKE '%(OD)%'
      OR p_account_type ILIKE '%cash credit%' OR p_account_type ILIKE '%(CC)%'
    THEN 'Bank OD A/c' ELSE 'Bank Accounts' END;
$$;

CREATE OR REPLACE FUNCTION public.bank_ledger_name(p_bank_name TEXT, p_account_number TEXT, p_account_type TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT trim(p_bank_name) || ' - ' || right(regexp_replace(COALESCE(p_account_number, ''), '\s', '', 'g'), 4)
         || ' (' || COALESCE(NULLIF(trim(p_account_type), ''), 'Current Account') || ')';
$$;

CREATE OR REPLACE FUNCTION public.save_bank_account(p JSONB)
RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE
  v_id        TEXT := NULLIF(trim(p->>'id'), '');
  v_existing  public.bank_master%ROWTYPE;
  v_bank_name TEXT := trim(COALESCE(p->>'bank_name', ''));
  v_acc_no    TEXT := trim(COALESCE(p->>'account_number', ''));
  v_ifsc      TEXT := upper(trim(COALESCE(p->>'ifsc', '')));
  v_acc_type  TEXT := COALESCE(NULLIF(trim(p->>'account_type'), ''), 'Current Account');
  v_status    TEXT := COALESCE(NULLIF(trim(p->>'status'), ''), 'Active');
  v_opening   NUMERIC := COALESCE(NULLIF(p->>'opening_balance', '')::NUMERIC, 0);
  v_group     TEXT;
  v_ledger_id UUID;
  v_ledger_nm TEXT;
  v_row       public.bank_master%ROWTYPE;
BEGIN
  IF v_bank_name = '' THEN RAISE EXCEPTION 'Bank name is required'; END IF;
  IF trim(COALESCE(p->>'account_name', '')) = '' THEN RAISE EXCEPTION 'Account name is required'; END IF;
  IF v_acc_no = '' THEN RAISE EXCEPTION 'Account number is required'; END IF;
  IF v_ifsc = '' THEN RAISE EXCEPTION 'IFSC code is required'; END IF;

  IF v_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.bank_master WHERE id = v_id FOR UPDATE;
  ELSE
    v_id := 'bank-' || replace(gen_random_uuid()::TEXT, '-', '');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.bank_master
     WHERE id <> v_id
       AND upper(regexp_replace(account_number, '\s', '', 'g')) = upper(regexp_replace(v_acc_no, '\s', '', 'g'))
       AND upper(COALESCE(ifsc, '')) = v_ifsc
  ) THEN
    RAISE EXCEPTION 'Bank account % (IFSC %) is already registered', v_acc_no, v_ifsc;
  END IF;

  PERFORM set_config('app.bank_sync', 'on', true);
  v_group     := public.bank_ledger_group(v_acc_type);
  v_ledger_nm := public.bank_ledger_name(v_bank_name, v_acc_no, v_acc_type);

  IF v_existing.id IS NULL THEN
    v_ledger_id := public.create_ledger(v_ledger_nm, v_group, v_opening, v_status = 'Active');

    INSERT INTO public.bank_master (
      id, bank_name, account_name, account_number, masked_account_number, branch, ifsc,
      account_type, opening_balance, opening_balance_date, ledger_account_id,
      ledger_account_name, status, remarks, created_at, updated_at
    ) VALUES (
      v_id, v_bank_name, trim(p->>'account_name'), v_acc_no, p->>'masked_account_number',
      NULLIF(trim(COALESCE(p->>'branch', '')), ''), v_ifsc, v_acc_type, v_opening,
      COALESCE(NULLIF(p->>'opening_balance_date', '')::DATE, CURRENT_DATE), v_ledger_id,
      v_ledger_nm, v_status, NULLIF(trim(COALESCE(p->>'remarks', '')), ''), now(), now()
    ) RETURNING * INTO v_row;
  ELSE
    v_ledger_id := v_existing.ledger_account_id;
    UPDATE public.ledger_accounts
       SET account_name    = v_ledger_nm,
           sub_group       = v_group,
           account_type    = CASE WHEN v_group = 'Bank OD A/c' THEN 'Credit' ELSE 'Debit' END,
           opening_balance = v_opening,
           is_active       = (v_status = 'Active')
     WHERE id = v_ledger_id;

    UPDATE public.bank_master
       SET bank_name             = v_bank_name,
           account_name          = trim(p->>'account_name'),
           account_number        = v_acc_no,
           masked_account_number = p->>'masked_account_number',
           branch                = NULLIF(trim(COALESCE(p->>'branch', '')), ''),
           ifsc                  = v_ifsc,
           account_type          = v_acc_type,
           opening_balance       = v_opening,
           opening_balance_date  = COALESCE(NULLIF(p->>'opening_balance_date', '')::DATE, opening_balance_date),
           ledger_account_name   = v_ledger_nm,
           status                = v_status,
           remarks               = NULLIF(trim(COALESCE(p->>'remarks', '')), ''),
           updated_at            = now()
     WHERE id = v_id
     RETURNING * INTO v_row;
  END IF;

  RETURN to_jsonb(v_row);
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_bank_account(p_id TEXT)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
  v_ledger UUID;
BEGIN
  SELECT ledger_account_id INTO v_ledger FROM public.bank_master WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  IF EXISTS (SELECT 1 FROM public.bank_vouchers WHERE bank_account_id = p_id)
  OR EXISTS (SELECT 1 FROM public.contra_vouchers WHERE source_bank_id = p_id OR destination_bank_id = p_id)
  OR EXISTS (SELECT 1 FROM public.journal_lines WHERE account_id = v_ledger) THEN
    RAISE EXCEPTION 'This bank account has transactions. Mark it Inactive instead of deleting it.';
  END IF;

  DELETE FROM public.bank_master WHERE id = p_id;
  DELETE FROM public.ledger_balances WHERE account_id = v_ledger;
  DELETE FROM public.ledger_accounts WHERE id = v_ledger;
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_bank_account(JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_bank_account(TEXT) TO authenticated;


-- -----------------------------------------------------------------------------
-- 6. Party ledgers (vendor / subcontractor / customer / employee)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.party_ledger_group(p_party_type TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_party_type
    WHEN 'Vendor'        THEN 'Sundry Creditors'
    WHEN 'Subcontractor' THEN 'Sundry Creditors'
    WHEN 'Customer'      THEN 'Sundry Debtors'
    WHEN 'Employee'      THEN 'Employees'
  END;
$$;

-- Returns the party's ledger, creating it the first time
CREATE OR REPLACE FUNCTION public.get_or_create_party_ledger(p_party_type TEXT, p_party_id TEXT, p_party_name TEXT)
RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE
  v_group TEXT := public.party_ledger_group(p_party_type);
  v_key   TEXT := COALESCE(NULLIF(trim(p_party_id), ''), lower(trim(COALESCE(p_party_name, ''))));
  v_name  TEXT := trim(COALESCE(p_party_name, ''));
  v_id    UUID;
BEGIN
  IF v_group IS NULL OR v_key = '' OR v_name = '' THEN
    RETURN NULL;
  END IF;

  SELECT id INTO v_id FROM public.ledger_accounts WHERE party_type = p_party_type AND party_key = v_key;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;

  PERFORM pg_advisory_xact_lock(hashtext('party_ledger_' || p_party_type || '_' || v_key));
  SELECT id INTO v_id FROM public.ledger_accounts WHERE party_type = p_party_type AND party_key = v_key;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;

  -- Keep ledger names unique: "Tata Steel" -> "Tata Steel (Vendor VND-0002)" if the name is taken
  IF EXISTS (SELECT 1 FROM public.ledger_accounts WHERE lower(trim(account_name)) = lower(v_name)) THEN
    v_name := v_name || ' (' || p_party_type || COALESCE(' ' || NULLIF(trim(p_party_id), ''), '') || ')';
  END IF;

  v_id := public.create_ledger(v_name, v_group, 0, true, p_party_type, v_key);
  RETURN v_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_or_create_party_ledger(TEXT, TEXT, TEXT) TO authenticated;


-- -----------------------------------------------------------------------------
-- 7. Posting engine
-- -----------------------------------------------------------------------------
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
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.gl_bank_ledger(p_bank_id TEXT) RETURNS UUID
LANGUAGE plpgsql STABLE AS $$
DECLARE
  v_id UUID;
BEGIN
  SELECT ledger_account_id INTO v_id FROM public.bank_master WHERE id = p_bank_id;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'Bank account % not found in Bank Master', p_bank_id;
  END IF;
  RETURN v_id;
END;
$$;

-- Reverse every active posting of a source document (mirror entry, same date)
CREATE OR REPLACE FUNCTION public.gl_reverse_source(p_source_type TEXT, p_source_id TEXT)
RETURNS VOID LANGUAGE plpgsql AS $$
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

    INSERT INTO public.journal_lines (journal_entry_id, account_id, debit_amount, credit_amount)
    SELECT v_new, account_id, credit_amount, debit_amount
      FROM public.journal_lines
     WHERE journal_entry_id = e.id;

    UPDATE public.journal_entries SET status = 'Reversed' WHERE id = e.id;
  END LOOP;
END;
$$;

-- Post Dr p_dr / Cr p_cr
CREATE OR REPLACE FUNCTION public.gl_post_pair(
  p_source_type TEXT, p_source_id TEXT, p_entry_type TEXT, p_date DATE,
  p_narration TEXT, p_dr UUID, p_cr UUID, p_amount NUMERIC
) RETURNS VOID LANGUAGE plpgsql AS $$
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


-- ---- Bank Receipt / Bank Payment ------------------------------------------
CREATE OR REPLACE FUNCTION public.gl_bank_voucher_postable(v public.bank_vouchers)
RETURNS BOOLEAN LANGUAGE sql IMMUTABLE AS $$
  SELECT v.status IN ('Pending', 'Reconciled', 'Posted') AND COALESCE(v.amount, 0) > 0;
$$;

-- BEFORE trigger: decide the ledger (picked ledger, else the party's ledger)
CREATE OR REPLACE FUNCTION public.trg_bank_voucher_ledger() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  v_ledger UUID;
  v_name   TEXT;
  v_bank   UUID;
BEGIN
  IF NEW.voucher_type NOT IN ('RECEIPT', 'PAYMENT') THEN
    RAISE EXCEPTION 'Unknown voucher type %', NEW.voucher_type;
  END IF;

  IF NEW.accounting_ledger_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    SELECT id INTO v_ledger FROM public.ledger_accounts WHERE id = NEW.accounting_ledger_id::UUID;
  END IF;

  IF v_ledger IS NULL THEN
    v_ledger := public.get_or_create_party_ledger(NEW.party_type, NEW.party_id, NEW.party_name);
  END IF;

  IF v_ledger IS NULL THEN
    IF public.gl_bank_voucher_postable(NEW) THEN
      RAISE EXCEPTION 'Voucher %: select the ledger account (or a vendor / subcontractor / customer / employee).', NEW.voucher_no;
    END IF;
    NEW.accounting_ledger_id := NULL;
    NEW.accounting_ledger_name := NULL;
    RETURN NEW;
  END IF;

  v_bank := public.gl_bank_ledger(NEW.bank_account_id);
  IF v_ledger = v_bank THEN
    RAISE EXCEPTION 'Voucher %: the ledger cannot be the same bank. Use Contra for bank-to-bank transfers.', NEW.voucher_no;
  END IF;
  IF EXISTS (SELECT 1 FROM public.bank_master WHERE ledger_account_id = v_ledger)
     OR EXISTS (SELECT 1 FROM public.ledger_accounts WHERE id = v_ledger AND sub_group = 'Cash-in-Hand') THEN
    RAISE EXCEPTION 'Voucher %: bank and cash movements are entered as Contra, not as a bank payment / receipt.', NEW.voucher_no;
  END IF;

  SELECT account_name INTO v_name FROM public.ledger_accounts WHERE id = v_ledger;
  NEW.accounting_ledger_id   := v_ledger::TEXT;
  NEW.accounting_ledger_name := v_name;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.gl_post_bank_voucher(v public.bank_vouchers)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
  v_bank   UUID;
  v_ledger UUID;
  v_narr   TEXT;
BEGIN
  IF NOT public.gl_bank_voucher_postable(v) THEN RETURN; END IF;

  v_bank   := public.gl_bank_ledger(v.bank_account_id);
  v_ledger := v.accounting_ledger_id::UUID;
  v_narr   := v.voucher_no || ' - ' || COALESCE(v.party_name, '') || ' - ' || COALESCE(v.purpose, '');

  IF v.voucher_type = 'RECEIPT' THEN
    PERFORM public.gl_post_pair('bank_voucher', v.id, 'Bank Receipt', v.transaction_date, v_narr, v_bank, v_ledger, v.amount);
  ELSE
    PERFORM public.gl_post_pair('bank_voucher', v.id, 'Bank Payment', v.transaction_date, v_narr, v_ledger, v_bank, v.amount);
  END IF;
END;
$$;

-- AFTER trigger: (re)post
CREATE OR REPLACE FUNCTION public.trg_bank_voucher_gl() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.amount               IS NOT DISTINCT FROM OLD.amount
     AND NEW.transaction_date     IS NOT DISTINCT FROM OLD.transaction_date
     AND NEW.bank_account_id      IS NOT DISTINCT FROM OLD.bank_account_id
     AND NEW.voucher_type         IS NOT DISTINCT FROM OLD.voucher_type
     AND NEW.accounting_ledger_id IS NOT DISTINCT FROM OLD.accounting_ledger_id
     AND NEW.voucher_no           IS NOT DISTINCT FROM OLD.voucher_no
     AND public.gl_bank_voucher_postable(NEW) = public.gl_bank_voucher_postable(OLD) THEN
    RETURN NEW;   -- e.g. reconciliation details only
  END IF;

  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM public.gl_reverse_source('bank_voucher', OLD.id);
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM public.gl_post_bank_voucher(NEW);
    RETURN NEW;
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_bank_voucher_ledger ON public.bank_vouchers;
CREATE TRIGGER trg_bank_voucher_ledger
BEFORE INSERT OR UPDATE ON public.bank_vouchers
FOR EACH ROW EXECUTE FUNCTION public.trg_bank_voucher_ledger();

DROP TRIGGER IF EXISTS trg_bank_voucher_gl ON public.bank_vouchers;
CREATE TRIGGER trg_bank_voucher_gl
AFTER INSERT OR UPDATE OR DELETE ON public.bank_vouchers
FOR EACH ROW EXECUTE FUNCTION public.trg_bank_voucher_gl();


-- ---- Contra ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.gl_contra_postable(c public.contra_vouchers)
RETURNS BOOLEAN LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(c.status, 'Confirmed') NOT IN ('Cancelled', 'Draft') AND COALESCE(c.amount, 0) > 0;
$$;

CREATE OR REPLACE FUNCTION public.gl_post_contra(c public.contra_vouchers)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
  v_to   TEXT := NULLIF(c.destination_bank_id, '');
  v_from TEXT := NULLIF(c.source_bank_id, '');
  v_dr   UUID;
  v_cr   UUID;
  v_narr TEXT;
BEGIN
  IF NOT public.gl_contra_postable(c) THEN RETURN; END IF;

  IF v_to IS NULL AND v_from IS NULL THEN
    RAISE EXCEPTION 'Contra %: select a bank account.', c.contra_no;
  END IF;
  IF v_to IS NOT NULL AND v_to = v_from THEN
    RAISE EXCEPTION 'Contra %: from and to bank cannot be the same.', c.contra_no;
  END IF;

  -- money goes INTO v_to (Dr) and OUT OF v_from (Cr); the missing side is Cash in Hand
  v_dr := CASE WHEN v_to   IS NOT NULL THEN public.gl_bank_ledger(v_to)   ELSE public.gl_cash_ledger() END;
  v_cr := CASE WHEN v_from IS NOT NULL THEN public.gl_bank_ledger(v_from) ELSE public.gl_cash_ledger() END;

  v_narr := c.contra_no || ' - ' ||
            CASE WHEN v_to IS NOT NULL AND v_from IS NOT NULL THEN 'Bank transfer'
                 WHEN v_to IS NOT NULL THEN 'Cash deposited' ELSE 'Cash withdrawn' END
            || COALESCE(' - ' || NULLIF(COALESCE(c.purpose, c.remarks), ''), '');

  PERFORM public.gl_post_pair('contra_voucher', c.id, 'Contra', c.transaction_date, v_narr, v_dr, v_cr, c.amount);
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_contra_voucher_gl() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.amount              IS NOT DISTINCT FROM OLD.amount
     AND NEW.transaction_date    IS NOT DISTINCT FROM OLD.transaction_date
     AND NEW.source_bank_id      IS NOT DISTINCT FROM OLD.source_bank_id
     AND NEW.destination_bank_id IS NOT DISTINCT FROM OLD.destination_bank_id
     AND NEW.contra_no           IS NOT DISTINCT FROM OLD.contra_no
     AND public.gl_contra_postable(NEW) = public.gl_contra_postable(OLD) THEN
    RETURN NEW;
  END IF;

  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM public.gl_reverse_source('contra_voucher', OLD.id);
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM public.gl_post_contra(NEW);
    RETURN NEW;
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_contra_voucher_gl ON public.contra_vouchers;
CREATE TRIGGER trg_contra_voucher_gl
AFTER INSERT OR UPDATE OR DELETE ON public.contra_vouchers
FOR EACH ROW EXECUTE FUNCTION public.trg_contra_voucher_gl();


-- -----------------------------------------------------------------------------
-- 8. Bank book balance from the ledger
-- -----------------------------------------------------------------------------
-- book_balance is Debit-positive: money in a normal account is positive,
-- the amount owed on an OD / CC account is negative.
CREATE OR REPLACE VIEW public.bank_account_balances
WITH (security_invoker = on) AS
SELECT
  b.id                AS bank_id,
  l.id                AS ledger_account_id,
  l.account_code,
  l.account_name,
  l.sub_group         AS group_name,
  l.account_type,
  COALESCE(l.opening_balance, 0)    AS opening_balance,
  COALESCE(SUM(lb.total_debit), 0)  AS total_debit,
  COALESCE(SUM(lb.total_credit), 0) AS total_credit,
  (CASE WHEN l.account_type = 'Credit' THEN -COALESCE(l.opening_balance, 0) ELSE COALESCE(l.opening_balance, 0) END)
    + COALESCE(SUM(lb.total_debit), 0) - COALESCE(SUM(lb.total_credit), 0) AS book_balance
FROM public.bank_master b
JOIN public.ledger_accounts l ON l.id = b.ledger_account_id
LEFT JOIN public.ledger_balances lb ON lb.account_id = l.id
GROUP BY b.id, l.id, l.account_code, l.account_name, l.sub_group, l.account_type, l.opening_balance;

GRANT SELECT ON public.bank_account_balances TO authenticated;
