-- Switch Cash Master & Cash Vouchers access control from per-box Custodian /
-- Allowed Users to User Management / Roles & Permissions (user_module_permissions).
-- Safe to run multiple times (idempotent).

CREATE OR REPLACE FUNCTION public.cash_is_manager()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.app_user_has_role(ARRAY['Admin', 'Accounts'])
      OR public.has_module_permission(
           auth.uid(),
           ARRAY['cash-master', 'accounts-cash-vouchers', 'accounts-cash-vouchers:approvals']
         );
$$;

CREATE OR REPLACE FUNCTION public.cash_box_allowed(p_box UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND (
       public.cash_is_manager()
    OR public.has_module_permission(
         auth.uid(),
         ARRAY[
           'cash-master',
           'accounts-cash-vouchers',
           'accounts-cash-vouchers:receipt',
           'accounts-cash-vouchers:payment',
           'accounts-cash-vouchers:approvals',
           'accounts-cash-vouchers:book'
         ]
       )
  );
$$;

DROP POLICY IF EXISTS "cash_master_read" ON public.cash_master;
CREATE POLICY "cash_master_read" ON public.cash_master
  FOR SELECT TO authenticated
  USING (public.cash_box_allowed(id));

DROP POLICY IF EXISTS "cash_vouchers_read" ON public.cash_vouchers;
CREATE POLICY "cash_vouchers_read" ON public.cash_vouchers
  FOR SELECT TO authenticated
  USING (public.cash_box_allowed(cash_box_id));

NOTIFY pgrst, 'reload schema';
