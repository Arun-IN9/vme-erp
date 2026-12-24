-- =============================================================================
-- Improve human-readable record_label generation across all ERP modules.
-- Safe to run in Supabase SQL Editor.
-- =============================================================================

-- 1. Update label_columns for tables whose actual columns differ
UPDATE public.audit_tables
SET label_columns = ARRAY['reference_no', 'material_name', 'batch_lot_no']
WHERE table_name = 'inventory_transactions';

UPDATE public.audit_tables
SET label_columns = ARRAY['transfer_no', 'material_name', 'lot_no']
WHERE table_name = 'stock_transfers';

UPDATE public.audit_tables
SET label_columns = ARRAY['challan_no', 'vehicle_no', 'client_name']
WHERE table_name = 'dispatch_records';

UPDATE public.audit_tables
SET label_columns = ARRAY['emp_name', 'employee_name', 'employee_id', 'leave_type']
WHERE table_name = 'hr_leave_requests';

UPDATE public.audit_tables
SET label_columns = ARRAY['emp_name', 'employee_name', 'employee_id', 'punch_date']
WHERE table_name = 'hr_missing_punch_requests';

-- 2. Expand v_fallback in audit_row_change() so any future table without
--    matching label_columns still gets a meaningful human-readable label.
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

NOTIFY pgrst, 'reload schema';
