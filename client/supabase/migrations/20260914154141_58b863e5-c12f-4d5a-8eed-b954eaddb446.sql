
-- 1. NMR department login accounts: remove public access
DROP POLICY IF EXISTS "Allow public access to nmr" ON public.nmr;
ALTER TABLE public.nmr ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.nmr FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nmr TO authenticated;
GRANT ALL ON public.nmr TO service_role;
CREATE POLICY "Admins manage nmr logins" ON public.nmr
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'Admin'::app_role) OR has_role(auth.uid(), 'HR Admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'Admin'::app_role) OR has_role(auth.uid(), 'HR Admin'::app_role));

-- Secure login helpers (salt is not secret; password hash never leaves the server)
CREATE OR REPLACE FUNCTION public.nmr_login_lookup(_input text)
RETURNS TABLE(s_no bigint, department text, username text, salt text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT n.s_no::bigint, n.department, n.username, n.salt
  FROM public.nmr n
  WHERE lower(n.username) = lower(trim(_input)) OR lower(n.department) = lower(trim(_input))
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.nmr_verify_hash(_username text, _hash text)
RETURNS TABLE(s_no bigint, department text, username text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT n.s_no::bigint, n.department, n.username
  FROM public.nmr n
  WHERE lower(n.username) = lower(trim(_username)) AND n.password_hash = _hash
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.admin_reset_nmr_password(_username text, _password_hash text, _salt text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (has_role(auth.uid(), 'Admin'::app_role) OR has_role(auth.uid(), 'HR Admin'::app_role)) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  UPDATE public.nmr
     SET password_hash = _password_hash, salt = _salt, updated_at = now()
   WHERE lower(username) = lower(trim(_username));
  RETURN FOUND;
END $$;

REVOKE ALL ON FUNCTION public.nmr_login_lookup(text) FROM public;
REVOKE ALL ON FUNCTION public.nmr_verify_hash(text, text) FROM public;
REVOKE ALL ON FUNCTION public.admin_reset_nmr_password(text, text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.nmr_login_lookup(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nmr_verify_hash(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reset_nmr_password(text, text, text) TO authenticated;

-- 2. Overtime / billing / attendance tables: signed-in staff only
DROP POLICY IF EXISTS "Allow public all access on blue_collar_employees_ot" ON public.blue_collar_employees_ot;
DROP POLICY IF EXISTS "Enable all operations for all users on blue_collar_employees_ot" ON public.blue_collar_employees_ot;
ALTER TABLE public.blue_collar_employees_ot ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.blue_collar_employees_ot FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.blue_collar_employees_ot TO authenticated;
GRANT ALL ON public.blue_collar_employees_ot TO service_role;
CREATE POLICY "Authenticated staff manage blue collar OT" ON public.blue_collar_employees_ot
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all on blue_collar_employees_ot_billing" ON public.blue_collar_employees_ot_billing;
ALTER TABLE public.blue_collar_employees_ot_billing ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.blue_collar_employees_ot_billing FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.blue_collar_employees_ot_billing TO authenticated;
GRANT ALL ON public.blue_collar_employees_ot_billing TO service_role;
CREATE POLICY "Authenticated staff manage blue collar OT billing" ON public.blue_collar_employees_ot_billing
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public access to nmr_attendance" ON public.nmr_attendance;
ALTER TABLE public.nmr_attendance ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.nmr_attendance FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nmr_attendance TO authenticated;
GRANT ALL ON public.nmr_attendance TO service_role;
CREATE POLICY "Authenticated staff manage nmr attendance" ON public.nmr_attendance
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 3. Product enquiries: no public access (server routes use the service role)
DROP POLICY IF EXISTS "Allow all access to product_enquiries" ON public.product_enquiries;
ALTER TABLE public.product_enquiries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_enquiries FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_enquiries TO authenticated;
GRANT ALL ON public.product_enquiries TO service_role;
CREATE POLICY "Authenticated staff manage product enquiries" ON public.product_enquiries
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 4. Admins can view and manage role assignments
DROP POLICY IF EXISTS "Admins manage user roles" ON public.user_roles;
CREATE POLICY "Admins manage user roles" ON public.user_roles
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'Admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'Admin'::app_role));
