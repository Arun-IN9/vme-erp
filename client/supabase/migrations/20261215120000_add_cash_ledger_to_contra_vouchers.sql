-- Add Cash-in-Hand COA ledger reference to contra_vouchers
ALTER TABLE public.contra_vouchers
  ADD COLUMN IF NOT EXISTS cash_ledger_id UUID REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS cash_ledger_name TEXT;

-- Update gl_post_contra to use selected cash_ledger_id when present
CREATE OR REPLACE FUNCTION public.gl_post_contra(c public.contra_vouchers)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
  v_to   TEXT := NULLIF(c.destination_bank_id, '');
  v_from TEXT := NULLIF(c.source_bank_id, '');
  v_cash UUID := COALESCE(c.cash_ledger_id, public.gl_cash_ledger());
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

  -- Money goes INTO v_to (Dr) and OUT OF v_from (Cr); missing side is the selected Cash-in-Hand ledger
  v_dr := CASE WHEN v_to   IS NOT NULL THEN public.gl_bank_ledger(v_to)   ELSE v_cash END;
  v_cr := CASE WHEN v_from IS NOT NULL THEN public.gl_bank_ledger(v_from) ELSE v_cash END;

  v_narr := c.contra_no || ' - ' ||
            CASE WHEN v_to IS NOT NULL AND v_from IS NOT NULL THEN 'Bank transfer'
                 WHEN v_to IS NOT NULL THEN 'Cash deposited' ELSE 'Cash withdrawn' END
            || COALESCE(' - ' || NULLIF(COALESCE(c.purpose, c.remarks), ''), '');

  PERFORM public.gl_post_pair('contra_voucher', c.id, 'Contra', c.transaction_date, v_narr, v_dr, v_cr, c.amount);
END;
$$;

-- Ensure trg_contra_voucher_gl also re-posts if cash_ledger_id changes on edit
CREATE OR REPLACE FUNCTION public.trg_contra_voucher_gl() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.amount              IS NOT DISTINCT FROM OLD.amount
     AND NEW.transaction_date    IS NOT DISTINCT FROM OLD.transaction_date
     AND NEW.source_bank_id      IS NOT DISTINCT FROM OLD.source_bank_id
     AND NEW.destination_bank_id IS NOT DISTINCT FROM OLD.destination_bank_id
     AND NEW.cash_ledger_id      IS NOT DISTINCT FROM OLD.cash_ledger_id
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

-- 4. Grant execute on GL helper functions to authenticated role so triggers work for logged-in users
GRANT EXECUTE ON FUNCTION
  public.gl_period_for_date(DATE),
  public.gl_cash_ledger(),
  public.gl_bank_ledger(TEXT),
  public.gl_reverse_source(TEXT, TEXT),
  public.gl_post_pair(TEXT, TEXT, TEXT, DATE, TEXT, UUID, UUID, NUMERIC),
  public.gl_contra_postable(public.contra_vouchers),
  public.gl_post_contra(public.contra_vouchers),
  public.gl_bank_voucher_postable(public.bank_vouchers),
  public.gl_post_bank_voucher(public.bank_vouchers)
TO authenticated;
