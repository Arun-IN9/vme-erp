-- =============================================================================
-- Ensure ERP data tables do not allow unauthenticated (anon) writes, so every
-- app mutation runs under an authenticated Supabase Auth session (auth.uid()).
-- Pre-login auth RPCs (verify_employee_code, nmr_login_lookup, etc.) are untouched.
-- =============================================================================

DO $$
DECLARE
  tbl text;
  pol record;
  erp_tables text[] := ARRAY[
    'ledger_accounts',
    'project_elements',
    'production_order_elements',
    'vendor_master',
    'site_daily_suppliers',
    'accounts_imprest',
    'contra_vouchers',
    'purchase_invoices',
    'project_production_rates',
    'hr_reactivation_requests'
  ];
BEGIN
  FOREACH tbl IN ARRAY erp_tables LOOP
    IF to_regclass('public.' || tbl) IS NULL THEN
      CONTINUE;
    END IF;

    -- Revoke direct write privileges from anon
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON public.%I FROM anon', tbl);

    -- Drop any RLS policy that grants access to anon/public on this table
    FOR pol IN
      SELECT policyname
      FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = tbl
        AND ('anon' = ANY (roles) OR 'public' = ANY (roles))
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, tbl);
    END LOOP;

    -- Ensure authenticated users still have full manage policy
    IF NOT EXISTS (
      SELECT 1
      FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = tbl
        AND 'authenticated' = ANY (roles)
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true)',
        'Authenticated can manage ' || tbl,
        tbl
      );
    END IF;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
