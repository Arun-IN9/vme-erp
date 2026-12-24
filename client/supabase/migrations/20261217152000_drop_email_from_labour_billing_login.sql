-- Migration: Remove email column from public.labour_billing_login and update RPCs to use username only
-- Safe to run in Supabase SQL Editor.

-- 1. Drop email column
ALTER TABLE public.labour_billing_login DROP COLUMN IF EXISTS email;

-- 2. Ensure username is unique for upsert onConflict: "username"
CREATE UNIQUE INDEX IF NOT EXISTS idx_labour_billing_login_username_unique
  ON public.labour_billing_login (username);

-- 3. Update lookup RPC
DROP FUNCTION IF EXISTS public.nmr_login_lookup(text);
CREATE OR REPLACE FUNCTION public.nmr_login_lookup(_input text)
RETURNS TABLE (
  s_no integer,
  username text,
  salt text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    l.s_no::integer,
    l.username::text,
    l.salt::text
  FROM public.labour_billing_login l
  WHERE lower(trim(l.username)) = lower(trim(_input))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.nmr_login_lookup(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nmr_login_lookup(text) TO anon, authenticated;

-- 4. Update verify RPC (records last_sign_in_at on success)
DROP FUNCTION IF EXISTS public.nmr_verify_hash(text, text);
CREATE OR REPLACE FUNCTION public.nmr_verify_hash(_username text, _hash text)
RETURNS TABLE (
  s_no integer,
  username text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  matched RECORD;
BEGIN
  SELECT l.s_no, l.username
  INTO matched
  FROM public.labour_billing_login l
  WHERE lower(trim(l.username)) = lower(trim(_username))
    AND l.password_hash = _hash
  LIMIT 1;

  IF matched.s_no IS NOT NULL THEN
    UPDATE public.labour_billing_login AS lbl
    SET last_sign_in_at = now()
    WHERE lbl.s_no = matched.s_no;

    RETURN QUERY SELECT matched.s_no::integer, matched.username::text;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.nmr_verify_hash(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nmr_verify_hash(text, text) TO anon, authenticated;

-- 5. Update password reset RPC
CREATE OR REPLACE FUNCTION public.admin_reset_nmr_password(
  _username text,
  _password_hash text,
  _salt text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  affected int := 0;
BEGIN
  UPDATE public.labour_billing_login
  SET
    password_hash = _password_hash,
    salt = _salt,
    updated_at = now()
  WHERE lower(trim(username)) = lower(trim(_username));

  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reset_nmr_password(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_reset_nmr_password(text, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
