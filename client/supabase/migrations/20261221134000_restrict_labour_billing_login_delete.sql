-- =============================================================================
-- Restrict DELETE on public.labour_billing_login to Admin role only.
-- Uses a RESTRICTIVE policy so non-Admin roles cannot delete rows even if a
-- permissive policy exists on the table.
-- =============================================================================

ALTER TABLE public.labour_billing_login ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "labour_billing_login_delete_admin_only" ON public.labour_billing_login;
CREATE POLICY "labour_billing_login_delete_admin_only"
  ON public.labour_billing_login
  AS RESTRICTIVE
  FOR DELETE
  TO anon, authenticated
  USING (public.app_user_has_role(ARRAY['Admin']));

REVOKE DELETE ON public.labour_billing_login FROM anon;

NOTIFY pgrst, 'reload schema';
