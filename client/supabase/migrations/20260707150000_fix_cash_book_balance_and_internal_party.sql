-- Fix cash book: add internal_party_ref and fix closing balance formula

-- 1. Add internal_party_ref column to store "Head Office" or a site_id for internal transfers
ALTER TABLE public.site_daily_cash_book
  ADD COLUMN IF NOT EXISTS internal_party_ref TEXT;

-- 2. Recreate the view with:
--    a) internal_party_ref exposed
--    b) FIXED balance: credit (Cr) INCREASES balance, debit (Dt) DECREASES balance
--       Balance = SUM(amount_cr - amount_dt) cumulative per site
DROP VIEW IF EXISTS public.view_site_daily_cash_book CASCADE;

CREATE OR REPLACE VIEW public.view_site_daily_cash_book AS
SELECT
  id,
  site_id,
  date,
  contractor_id,
  supplier_id,
  internal_party_ref,
  accounting_head_id,
  amount_dt,
  amount_cr,
  voucher_no,
  remarks,
  created_at,
  SUM(amount_cr - amount_dt) OVER (
    PARTITION BY site_id
    ORDER BY date ASC, created_at ASC
  )::NUMERIC AS closing_balance
FROM public.site_daily_cash_book;

-- 3. Re-grant select on the view (views inherit table RLS but need explicit grants)
GRANT SELECT ON public.view_site_daily_cash_book TO authenticated;
GRANT SELECT ON public.view_site_daily_cash_book TO service_role;
