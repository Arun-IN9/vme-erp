-- Migration: Rename public.nmr -> public.labour_billing_login, rename columns, add last_sign_in_at, and update RPCs
-- Safe to run in Supabase SQL Editor.

-- 1. Rename table nmr -> labour_billing_login
ALTER TABLE IF EXISTS public.nmr RENAME TO labour_billing_login;

-- 2. Rename columns: username -> email FIRST, then department -> username
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'labour_billing_login' AND column_name = 'username'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'labour_billing_login' AND column_name = 'email'
  ) THEN
    ALTER TABLE public.labour_billing_login RENAME COLUMN username TO email;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'labour_billing_login' AND column_name = 'department'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'labour_billing_login' AND column_name = 'username'
  ) THEN
    ALTER TABLE public.labour_billing_login RENAME COLUMN department TO username;
  END IF;
END $$;

-- 3. Add last_sign_in_at column
ALTER TABLE public.labour_billing_login
  ADD COLUMN IF NOT EXISTS last_sign_in_at TIMESTAMPTZ;

-- 4. Update lookup RPC (matches either email or username)
DROP FUNCTION IF EXISTS public.nmr_login_lookup(text);
CREATE OR REPLACE FUNCTION public.nmr_login_lookup(_input text)
RETURNS TABLE (
  s_no integer,
  username text,
  email text,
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
    l.email::text,
    l.salt::text
  FROM public.labour_billing_login l
  WHERE lower(trim(l.email)) = lower(trim(_input))
     OR lower(trim(l.username)) = lower(trim(_input))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.nmr_login_lookup(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nmr_login_lookup(text) TO anon, authenticated;

-- 5. Update verify RPC (also records last_sign_in_at on success)
DROP FUNCTION IF EXISTS public.nmr_verify_hash(text, text);
CREATE OR REPLACE FUNCTION public.nmr_verify_hash(_username text, _hash text)
RETURNS TABLE (
  s_no integer,
  username text,
  email text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  matched RECORD;
BEGIN
  SELECT l.s_no, l.username, l.email
  INTO matched
  FROM public.labour_billing_login l
  WHERE (lower(trim(l.email)) = lower(trim(_username)) OR lower(trim(l.username)) = lower(trim(_username)))
    AND l.password_hash = _hash
  LIMIT 1;

  IF matched.s_no IS NOT NULL THEN
    UPDATE public.labour_billing_login AS lbl
    SET last_sign_in_at = now()
    WHERE lbl.s_no = matched.s_no;

    RETURN QUERY SELECT matched.s_no::integer, matched.username::text, matched.email::text;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.nmr_verify_hash(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nmr_verify_hash(text, text) TO anon, authenticated;

-- 6. Update password reset RPC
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
  WHERE lower(trim(email)) = lower(trim(_username))
     OR lower(trim(username)) = lower(trim(_username));

  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reset_nmr_password(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_reset_nmr_password(text, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
