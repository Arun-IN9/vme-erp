-- Phase 3: General Ledger & Journal Entry Engine

-- 1. Drop old general_ledger_entries since we are replacing it
DROP TABLE IF EXISTS public.posted_daily_entries; -- dependent table
DROP TABLE IF EXISTS public.general_ledger_entries;

-- 2. Create journal_entries table
CREATE TABLE IF NOT EXISTS public.journal_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entry_date DATE NOT NULL,
    period_id UUID REFERENCES public.fiscal_periods(id) ON DELETE RESTRICT,
    entry_type TEXT NOT NULL, -- e.g., 'Manual', 'Sales', 'Purchase', 'Production', 'Costing'
    source_document_type TEXT,
    source_document_id TEXT,
    narration TEXT,
    created_by UUID REFERENCES auth.users(id),
    status TEXT NOT NULL DEFAULT 'Posted' CHECK (status IN ('Draft', 'Posted', 'Reversed')),
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 3. Create journal_lines table
CREATE TABLE IF NOT EXISTS public.journal_lines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    journal_entry_id UUID NOT NULL REFERENCES public.journal_entries(id) ON DELETE CASCADE,
    account_id UUID NOT NULL REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
    debit_amount NUMERIC(15, 2) NOT NULL DEFAULT 0,
    credit_amount NUMERIC(15, 2) NOT NULL DEFAULT 0,
    cost_center_id UUID REFERENCES public.cost_centre_master(id) ON DELETE SET NULL,
    production_order_id UUID, -- Will link to production orders in Phase 8
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    CHECK (debit_amount >= 0 AND credit_amount >= 0),
    CHECK (debit_amount > 0 OR credit_amount > 0)
);

-- 4. Create ledger_balances summary table
CREATE TABLE IF NOT EXISTS public.ledger_balances (
    account_id UUID NOT NULL REFERENCES public.ledger_accounts(id) ON DELETE CASCADE,
    period_id UUID NOT NULL REFERENCES public.fiscal_periods(id) ON DELETE CASCADE,
    opening_balance NUMERIC(15, 2) NOT NULL DEFAULT 0,
    total_debit NUMERIC(15, 2) NOT NULL DEFAULT 0,
    total_credit NUMERIC(15, 2) NOT NULL DEFAULT 0,
    closing_balance NUMERIC(15, 2) NOT NULL DEFAULT 0,
    PRIMARY KEY (account_id, period_id)
);

-- RLS
ALTER TABLE public.journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journal_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_balances ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Auth manage journal_entries" ON public.journal_entries FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Auth manage journal_lines" ON public.journal_lines FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Auth manage ledger_balances" ON public.ledger_balances FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 5. Trigger Functions

-- A. Enforce Balanced Journal Entry
CREATE OR REPLACE FUNCTION check_journal_balance() RETURNS TRIGGER AS $$
DECLARE
    total_dr NUMERIC;
    total_cr NUMERIC;
BEGIN
    SELECT COALESCE(SUM(debit_amount), 0), COALESCE(SUM(credit_amount), 0)
    INTO total_dr, total_cr
    FROM public.journal_lines
    WHERE journal_entry_id = NEW.id;

    IF total_dr <> total_cr THEN
        RAISE EXCEPTION 'Journal Entry % is unbalanced. Debits: %, Credits: %', NEW.id, total_dr, total_cr;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- We defer the check to the end of the transaction so lines can be inserted first
CREATE CONSTRAINT TRIGGER ensure_balanced_journal
AFTER INSERT OR UPDATE ON public.journal_entries
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION check_journal_balance();


-- B. Enforce Closed Period Rule
CREATE OR REPLACE FUNCTION check_fiscal_period() RETURNS TRIGGER AS $$
DECLARE
    p_status TEXT;
BEGIN
    SELECT status INTO p_status FROM public.fiscal_periods WHERE id = NEW.period_id;
    IF p_status = 'Closed' THEN
        RAISE EXCEPTION 'Cannot post to a closed fiscal period';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER enforce_open_period
BEFORE INSERT OR UPDATE ON public.journal_entries
FOR EACH ROW EXECUTE FUNCTION check_fiscal_period();


-- C. Enforce Control Account Rules
CREATE OR REPLACE FUNCTION check_control_account_journal() RETURNS TRIGGER AS $$
DECLARE
    acct_is_control BOOLEAN;
    acct_allow_manual BOOLEAN;
    j_type TEXT;
BEGIN
    SELECT is_control_account, allow_manual_journal INTO acct_is_control, acct_allow_manual
    FROM public.ledger_accounts WHERE id = NEW.account_id;
    
    SELECT entry_type INTO j_type FROM public.journal_entries WHERE id = NEW.journal_entry_id;

    IF acct_is_control AND j_type = 'Manual' THEN
        RAISE EXCEPTION 'Cannot post a Manual journal entry to a Control Account';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER enforce_control_account
BEFORE INSERT ON public.journal_lines
FOR EACH ROW EXECUTE FUNCTION check_control_account_journal();


-- D. Auto-update Ledger Balances
CREATE OR REPLACE FUNCTION update_ledger_balances() RETURNS TRIGGER AS $$
DECLARE
    j_period UUID;
    j_status TEXT;
    acct_type TEXT;
    multiplier INT;
BEGIN
    SELECT period_id, status INTO j_period, j_status FROM public.journal_entries WHERE id = NEW.journal_entry_id;
    SELECT account_type INTO acct_type FROM public.ledger_accounts WHERE id = NEW.account_id;

    -- Only update if the entry is Posted
    IF j_status = 'Posted' THEN
        -- Upsert balance record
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
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_ledger_balances
AFTER INSERT ON public.journal_lines
FOR EACH ROW EXECUTE FUNCTION update_ledger_balances();
