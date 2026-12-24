-- =============================================================================
-- Create public.company_settings (single-row Precast ERP company profile)
-- and the public company-assets Storage bucket for logo & signature uploads.
-- Safe to run in Supabase SQL Editor.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.company_settings (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  is_primary            boolean NOT NULL DEFAULT true,

  -- Identity & Branding
  company_name          text NOT NULL,
  trade_name            text,
  tagline               text,
  logo_url              text,
  signature_url         text,

  -- Tax & Statutory Compliance (India / Precast)
  gstin                 text,
  pan                   text,
  state_name            text,
  state_code            text,

  -- Registered / Corporate Office Address
  reg_address_line1     text,
  reg_address_line2     text,
  reg_city              text,
  reg_state             text,
  reg_pincode           text,

  -- Factory / Casting Yard Address
  factory_address_line1 text,
  factory_address_line2 text,
  factory_city          text,
  factory_state         text,
  factory_pincode       text,

  -- Contact Details
  phone                 text,
  secondary_phone       text,
  email                 text,
  website               text,

  -- Meta
  updated_by            uuid,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

-- Enforce a single primary company settings row
CREATE UNIQUE INDEX IF NOT EXISTS uq_company_settings_primary
  ON public.company_settings (is_primary)
  WHERE is_primary = true;

-- Permissions & RLS
GRANT SELECT ON public.company_settings TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.company_settings TO authenticated;
GRANT ALL ON public.company_settings TO service_role;

ALTER TABLE public.company_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "company_settings_select_authenticated" ON public.company_settings;
CREATE POLICY "company_settings_select_authenticated"
  ON public.company_settings
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "company_settings_insert_admin" ON public.company_settings;
CREATE POLICY "company_settings_insert_admin"
  ON public.company_settings
  FOR INSERT
  TO authenticated
  WITH CHECK (public.app_user_has_role(ARRAY['Admin']));

DROP POLICY IF EXISTS "company_settings_update_admin" ON public.company_settings;
CREATE POLICY "company_settings_update_admin"
  ON public.company_settings
  FOR UPDATE
  TO authenticated
  USING (public.app_user_has_role(ARRAY['Admin']))
  WITH CHECK (public.app_user_has_role(ARRAY['Admin']));

DROP POLICY IF EXISTS "company_settings_delete_admin" ON public.company_settings;
CREATE POLICY "company_settings_delete_admin"
  ON public.company_settings
  FOR DELETE
  TO authenticated
  USING (public.app_user_has_role(ARRAY['Admin']));

-- Enable Audit Log tracking if audit_enable_table exists
DO $$
BEGIN
  IF to_regprocedure('public.audit_enable_table(text,text,text,text[])') IS NOT NULL THEN
    PERFORM public.audit_enable_table(
      'company_settings',
      'administration',
      'Company Settings',
      ARRAY['company_name', 'gstin']
    );
  END IF;
END $$;

-- Storage bucket for company logo & signature uploads
INSERT INTO storage.buckets (id, name, public)
VALUES ('company-assets', 'company-assets', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "company_assets_public_read" ON storage.objects;
CREATE POLICY "company_assets_public_read"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'company-assets');

DROP POLICY IF EXISTS "company_assets_admin_insert" ON storage.objects;
CREATE POLICY "company_assets_admin_insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'company-assets' AND public.app_user_has_role(ARRAY['Admin']));

DROP POLICY IF EXISTS "company_assets_admin_update" ON storage.objects;
CREATE POLICY "company_assets_admin_update"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (bucket_id = 'company-assets' AND public.app_user_has_role(ARRAY['Admin']))
  WITH CHECK (bucket_id = 'company-assets' AND public.app_user_has_role(ARRAY['Admin']));

DROP POLICY IF EXISTS "company_assets_admin_delete" ON storage.objects;
CREATE POLICY "company_assets_admin_delete"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (bucket_id = 'company-assets' AND public.app_user_has_role(ARRAY['Admin']));

NOTIFY pgrst, 'reload schema';
