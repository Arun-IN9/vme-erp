-- =============================================================================
-- Suppress audit logging for automated HR Active/Inactive background syncs
-- (sync_workforce_status_batch) and hide historical status-only HR sync rows
-- from /audit KPIs, table, and exports without deleting audit_events rows.
-- Safe to run in Supabase SQL Editor.
-- =============================================================================

-- 1. Helper to identify historical status-only HR employee sync rows
CREATE OR REPLACE FUNCTION public.audit_is_hr_status_noise(
  p_table_name text,
  p_action text,
  p_changes jsonb
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT p_table_name IN ('vme_staff', 'vme_management', 'blue_collar_employees', 'subcontractor_labour')
     AND p_action = 'UPDATE'
     AND p_changes IS NOT NULL
     AND p_changes ? 'status'
     AND (SELECT count(*) FROM jsonb_object_keys(p_changes)) = 1;
$$;

-- 2. Hide those status-only HR sync rows from audit_events RLS reads
DROP POLICY IF EXISTS "audit_events_read" ON public.audit_events;
CREATE POLICY "audit_events_read" ON public.audit_events
  FOR SELECT TO authenticated
  USING (
    (
      public.audit_can_view(module)
      OR (
        module = 'accounts'
        AND table_name = 'fiscal_periods'
        AND public.app_user_has_role(ARRAY['Accounts'])
      )
    )
    AND NOT public.audit_is_hr_status_noise(table_name, action, changes)
  );

-- 3. Exclude them from Step 1 & Step 2 KPI RPCs
CREATE OR REPLACE FUNCTION public.audit_action_counts()
RETURNS TABLE (
  action text,
  total bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT ae.action::text, count(*)::bigint AS total
  FROM public.audit_events ae
  WHERE public.audit_can_view(ae.module)
    AND NOT public.audit_is_hr_status_noise(ae.table_name, ae.action, ae.changes)
  GROUP BY ae.action;
$$;

REVOKE ALL ON FUNCTION public.audit_action_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.audit_action_counts() TO authenticated;

CREATE OR REPLACE FUNCTION public.audit_user_counts_by_action(p_action text DEFAULT 'ALL')
RETURNS TABLE (
  user_key text,
  user_id uuid,
  user_name text,
  user_email text,
  user_roles text[],
  events bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    coalesce(ae.user_id::text, 'system') AS user_key,
    ae.user_id,
    coalesce(max(ae.user_name), 'System / database') AS user_name,
    max(ae.user_email) AS user_email,
    max(ae.user_roles) AS user_roles,
    count(*)::bigint AS events
  FROM public.audit_events ae
  WHERE public.audit_can_view(ae.module)
    AND NOT public.audit_is_hr_status_noise(ae.table_name, ae.action, ae.changes)
    AND (p_action = 'ALL' OR ae.action = p_action)
  GROUP BY coalesce(ae.user_id::text, 'system'), ae.user_id
  ORDER BY count(*) DESC, user_name ASC;
$$;

REVOKE ALL ON FUNCTION public.audit_user_counts_by_action(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.audit_user_counts_by_action(text) TO authenticated;

-- 4. Update audit_row_change() to honour app.skip_audit = 'true'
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
  v_fallback TEXT[] := ARRAY['entry_no', 'voucher_no', 'contra_no', 'imprest_no',
                             'invoice_number', 'invoice_no', 'bill_no', 'note_no',
                             'period_name', 'year_name', 'account_name', 'bank_name',
                             'vendor_name', 'name', 'employee_name', 'username',
                             'emp_id', 'emp_code', 'employee_code', 'title'];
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
        v_label := left(trim(v_row ->> v_col), 120);
        EXIT;
      END IF;
    END LOOP;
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

-- 5. Batch RPC for automated HR Active/Inactive sync (Admin / HR Admin only, skips audit logging)
CREATE OR REPLACE FUNCTION public.sync_workforce_status_batch(
  p_staff_inactive text[] DEFAULT '{}',
  p_staff_active text[] DEFAULT '{}',
  p_bc_inactive text[] DEFAULT '{}',
  p_bc_active text[] DEFAULT '{}',
  p_mgmt_inactive text[] DEFAULT '{}',
  p_mgmt_active text[] DEFAULT '{}',
  p_subcon_inactive text[] DEFAULT '{}',
  p_subcon_active text[] DEFAULT '{}'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.app_user_has_role(ARRAY['Admin', 'HR Admin']) THEN
    RETURN;
  END IF;

  SET LOCAL app.skip_audit = 'true';

  IF coalesce(array_length(p_staff_inactive, 1), 0) > 0 THEN
    UPDATE public.vme_staff SET status = 'Inactive' WHERE emp_id = ANY(p_staff_inactive);
  END IF;
  IF coalesce(array_length(p_staff_active, 1), 0) > 0 THEN
    UPDATE public.vme_staff SET status = 'Active' WHERE emp_id = ANY(p_staff_active);
  END IF;

  IF coalesce(array_length(p_bc_inactive, 1), 0) > 0 THEN
    UPDATE public.blue_collar_employees SET status = 'Inactive' WHERE emp_id = ANY(p_bc_inactive);
  END IF;
  IF coalesce(array_length(p_bc_active, 1), 0) > 0 THEN
    UPDATE public.blue_collar_employees SET status = 'Active' WHERE emp_id = ANY(p_bc_active);
  END IF;

  IF coalesce(array_length(p_mgmt_inactive, 1), 0) > 0 THEN
    UPDATE public.vme_management SET status = 'Inactive' WHERE emp_id = ANY(p_mgmt_inactive);
  END IF;
  IF coalesce(array_length(p_mgmt_active, 1), 0) > 0 THEN
    UPDATE public.vme_management SET status = 'Active' WHERE emp_id = ANY(p_mgmt_active);
  END IF;

  IF coalesce(array_length(p_subcon_inactive, 1), 0) > 0 THEN
    UPDATE public.subcontractor_labour SET status = 'Inactive' WHERE employee_code = ANY(p_subcon_inactive);
  END IF;
  IF coalesce(array_length(p_subcon_active, 1), 0) > 0 THEN
    UPDATE public.subcontractor_labour SET status = 'Active' WHERE employee_code = ANY(p_subcon_active);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_workforce_status_batch(text[], text[], text[], text[], text[], text[], text[], text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_workforce_status_batch(text[], text[], text[], text[], text[], text[], text[], text[]) TO authenticated;

NOTIFY pgrst, 'reload schema';
