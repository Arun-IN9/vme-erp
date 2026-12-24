-- =============================================================================
-- 1. Provision per-account Supabase Auth users (<slug>@labour.precast.erp) for
--    Labour Billing Logins so Audit Log records the real Labour Billing username
--    (e.g. "Wall Panel") instead of "production-team".
-- 2. Exclude noisy last_sign_in_at-only updates on labour_billing_login from
--    audit_events and /audit UI.
-- =============================================================================

-- 1. Update audit_is_hr_status_noise to also hide labour_billing_login last_sign_in_at-only rows
CREATE OR REPLACE FUNCTION public.audit_is_hr_status_noise(
  p_table_name text,
  p_action text,
  p_changes jsonb
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT (
    p_table_name IN ('vme_staff', 'vme_management', 'blue_collar_employees', 'subcontractor_labour')
    AND p_action = 'UPDATE'
    AND p_changes IS NOT NULL
    AND p_changes ? 'status'
    AND (SELECT count(*) FROM jsonb_object_keys(p_changes)) = 1
  )
  OR (
    p_table_name = 'labour_billing_login'
    AND p_action = 'UPDATE'
    AND p_changes IS NOT NULL
    AND p_changes ? 'last_sign_in_at'
    AND (SELECT count(*) FROM jsonb_object_keys(p_changes)) = 1
  );
$$;

-- 2. Skip logging last_sign_in_at-only updates on labour_billing_login in audit_row_change()
CREATE OR REPLACE FUNCTION public.audit_row_change() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
DECLARE
  cfg       public.audit_tables%ROWTYPE;
  v_old     JSONB;
  v_new     JSONB;
  v_row     JSONB;
  v_changes JSONB := '{}'::JSONB;
  v_data    JSONB;
  v_key     TEXT;
  v_col     TEXT;
  v_parts   TEXT[] := ARRAY[]::TEXT[];
  v_label   TEXT;
  v_rec_id  TEXT;
  v_uid     UUID := auth.uid();
  v_name    TEXT;
  v_email   TEXT;
  v_ignore  TEXT[] := ARRAY['updated_at', 'created_at', 'modified_at', 'last_updated',
                            'last_modified', 'audit_trail', 'search_vector'];
  v_fallback TEXT[] := ARRAY['reference_no', 'entry_no', 'voucher_no', 'contra_no', 'imprest_no',
                             'invoice_number', 'invoice_no', 'bill_no', 'note_no', 'order_no',
                             'quote_no', 'enquiry_no', 'challan_no', 'wo_no', 'transfer_no',
                             'document_no', 'period_name', 'year_name', 'project_code',
                             'project_name', 'element_code', 'element_name', 'material_name',
                             'item_name', 'account_name', 'bank_name', 'vendor_name',
                             'client_name', 'employee_name', 'emp_name', 'name', 'username',
                             'emp_id', 'emp_code', 'employee_code', 'batch_lot_no', 'lot_no',
                             'title'];
BEGIN
  IF current_setting('app.skip_audit', true) = 'true' THEN
    RETURN NULL;
  END IF;

  SELECT * INTO cfg FROM public.audit_tables WHERE table_name = TG_TABLE_NAME;
  IF NOT FOUND OR NOT cfg.is_enabled THEN
    RETURN NULL;
  END IF;

  IF TG_OP IN ('UPDATE', 'DELETE') THEN v_old := to_jsonb(OLD); END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN v_new := to_jsonb(NEW); END IF;
  v_row := COALESCE(v_new, v_old);

  IF TG_OP = 'UPDATE' THEN
    FOR v_key IN SELECT jsonb_object_keys(v_new) LOOP
      CONTINUE WHEN v_key = ANY (v_ignore);
      IF (v_old -> v_key) IS DISTINCT FROM (v_new -> v_key) THEN
        v_changes := v_changes || jsonb_build_object(
          v_key, jsonb_build_object(
            'old', public.audit_mask_or_trim(v_key, v_old -> v_key),
            'new', public.audit_mask_or_trim(v_key, v_new -> v_key)
          )
        );
      END IF;
    END LOOP;
    IF v_changes = '{}'::JSONB THEN
      RETURN NULL;
    END IF;
    IF TG_TABLE_NAME = 'labour_billing_login'
       AND v_changes ? 'last_sign_in_at'
       AND (SELECT count(*) FROM jsonb_object_keys(v_changes)) = 1 THEN
      RETURN NULL;
    END IF;
  ELSE
    SELECT jsonb_object_agg(key, public.audit_mask_or_trim(key, value))
      INTO v_data
      FROM jsonb_each(v_row);
  END IF;

  v_rec_id := COALESCE(
    NULLIF(trim(v_row ->> 'id'), ''),
    NULLIF(trim(v_row ->> 'emp_id'), ''),
    NULLIF(trim(v_row ->> 'employee_code'), ''),
    NULLIF(trim(v_row ->> 'emp_code'), ''),
    NULLIF(trim(v_row ->> 's_no'), ''),
    NULLIF(trim(v_row ->> 'code'), ''),
    NULLIF(trim(v_row ->> 'user_id'), '')
  );

  FOREACH v_col IN ARRAY cfg.label_columns LOOP
    IF NULLIF(trim(v_row ->> v_col), '') IS NOT NULL AND cardinality(v_parts) < 2 THEN
      v_parts := v_parts || left(trim(v_row ->> v_col), 120);
    END IF;
  END LOOP;
  IF cardinality(v_parts) > 0 THEN
    v_label := array_to_string(v_parts, ' · ');
  ELSE
    FOREACH v_col IN ARRAY v_fallback LOOP
      IF NULLIF(trim(v_row ->> v_col), '') IS NOT NULL THEN
        v_parts := v_parts || left(trim(v_row ->> v_col), 120);
        EXIT WHEN cardinality(v_parts) >= 2;
      END IF;
    END LOOP;
    IF cardinality(v_parts) > 0 THEN
      v_label := array_to_string(v_parts, ' · ');
    END IF;
  END IF;

  IF v_uid IS NOT NULL THEN
    SELECT u.email,
           COALESCE(
             (SELECT NULLIF(trim(ur.username), '') FROM public.user_roles ur WHERE ur.user_id = u.id LIMIT 1),
             NULLIF(trim(u.raw_user_meta_data ->> 'username'), ''),
             NULLIF(trim(u.raw_user_meta_data ->> 'full_name'), ''),
             NULLIF(trim(u.raw_user_meta_data ->> 'name'), ''),
             NULLIF(trim(u.raw_user_meta_data ->> 'emp_code'), ''),
             u.email
           )
      INTO v_email, v_name
      FROM auth.users u
     WHERE u.id = v_uid;
  END IF;

  INSERT INTO public.audit_events (
    user_id, user_name, user_email, user_roles, module, table_name,
    record_id, record_label, action, changes, row_data, reason
  ) VALUES (
    v_uid,
    COALESCE(v_name, CASE WHEN v_uid IS NULL THEN 'System / database' ELSE 'Unknown user' END),
    v_email,
    public.app_user_roles(v_uid),
    cfg.module,
    TG_TABLE_NAME,
    v_rec_id,
    v_label,
    TG_OP,
    CASE WHEN TG_OP = 'UPDATE' THEN v_changes END,
    CASE WHEN TG_OP <> 'UPDATE' THEN v_data END,
    COALESCE(
      NULLIF(trim(COALESCE(current_setting('app.audit_reason', true), '')), ''),
      CASE
        WHEN TG_TABLE_NAME = 'hr_reactivation_requests' AND TG_OP = 'INSERT'
          THEN 'Auto-detected (HR Attendance Sync)'
        WHEN TG_TABLE_NAME = 'hr_reactivation_requests' AND TG_OP = 'DELETE'
          THEN 'Auto-cleanup (HR Reactivation Sync)'
        ELSE NULL
      END
    )
  );
  RETURN NULL;
END;
$$;

-- 3. Ensure a dedicated auth.users identity exists for a Labour Billing Login
CREATE OR REPLACE FUNCTION public.ensure_labour_billing_auth_user(p_username text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  clean_name text := trim(coalesce(p_username, ''));
  slug text;
  labour_email text;
  internal_pwd text;
  new_user_id uuid;
BEGIN
  IF clean_name = '' THEN
    RETURN NULL;
  END IF;

  slug := trim(both '_' from regexp_replace(lower(clean_name), '[^a-z0-9]+', '_', 'g'));
  IF slug = '' THEN
    slug := 'labour_user';
  END IF;

  labour_email := slug || '@labour.precast.erp';
  internal_pwd := slug || '#LabourBilling2026!';

  IF EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = labour_email) THEN
    UPDATE auth.users
    SET
      email_confirmed_at = coalesce(email_confirmed_at, now()),
      encrypted_password = extensions.crypt(internal_pwd, extensions.gen_salt('bf')),
      raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) ||
        jsonb_build_object('username', clean_name, 'role', 'Labour Billing')
    WHERE lower(email) = labour_email;
  ELSE
    new_user_id := gen_random_uuid();

    INSERT INTO auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, is_super_admin, created_at, updated_at
    ) VALUES (
      '00000000-0000-0000-0000-000000000000',
      new_user_id,
      'authenticated',
      'authenticated',
      labour_email,
      extensions.crypt(internal_pwd, extensions.gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('username', clean_name, 'role', 'Labour Billing'),
      FALSE,
      now(),
      now()
    );

    INSERT INTO auth.identities (
      id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
    ) VALUES (
      new_user_id,
      new_user_id,
      json_build_object('sub', new_user_id::text, 'email', labour_email)::jsonb,
      'email',
      new_user_id::text,
      NULL,
      now(),
      now()
    ) ON CONFLICT DO NOTHING;
  END IF;

  RETURN labour_email;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_labour_billing_auth_user(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ensure_labour_billing_auth_user(text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
