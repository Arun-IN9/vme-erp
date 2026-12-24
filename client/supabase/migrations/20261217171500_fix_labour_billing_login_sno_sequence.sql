-- Migration: Sync or attach auto-increment sequence on public.labour_billing_login.s_no
-- Safe to run in Supabase SQL Editor.

DO $$
DECLARE
  seq_name text;
  next_val bigint;
BEGIN
  SELECT coalesce(max(s_no), 0) + 1 INTO next_val FROM public.labour_billing_login;
  seq_name := pg_get_serial_sequence('public.labour_billing_login', 's_no');

  IF seq_name IS NULL THEN
    CREATE SEQUENCE IF NOT EXISTS public.labour_billing_login_s_no_seq;
    ALTER TABLE public.labour_billing_login
      ALTER COLUMN s_no SET DEFAULT nextval('public.labour_billing_login_s_no_seq');
    ALTER SEQUENCE public.labour_billing_login_s_no_seq
      OWNED BY public.labour_billing_login.s_no;
    seq_name := 'public.labour_billing_login_s_no_seq';
  END IF;

  PERFORM setval(seq_name, next_val, false);
END $$;
