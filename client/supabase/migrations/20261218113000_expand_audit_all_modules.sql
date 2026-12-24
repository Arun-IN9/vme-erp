-- =============================================================================
-- Expand Audit Log to all ERP modules, all user roles, password masking,
-- multi-PK record_id support, and fast KPI summary RPCs.
-- Safe to run in Supabase SQL Editor.
-- =============================================================================

-- 1. Allow all ERP module categories in audit_tables
ALTER TABLE public.audit_tables DROP CONSTRAINT IF EXISTS audit_tables_module_check;
ALTER TABLE public.audit_tables ADD CONSTRAINT audit_tables_module_check
  CHECK (module IN (
    'overview', 'design', 'planning_costing', 'production', 'inventory_logistics',
    'sales', 'billing', 'site_daily', 'accounts', 'purchase', 'masters',
    'system', 'hr', 'payroll', 'administration', 'self_service'
  ));

-- 2. Expand app_user_roles() to cover all roles (user_roles table + demo emails + user_metadata fallback)
CREATE OR REPLACE FUNCTION public.app_user_roles(p_uid UUID DEFAULT auth.uid())
RETURNS TEXT[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
DECLARE
  v_roles TEXT[];
  v_email TEXT;
  v_meta_role TEXT;
BEGIN
  IF p_uid IS NULL THEN
    RETURN ARRAY[]::TEXT[];
  END IF;

  IF to_regclass('public.user_roles') IS NOT NULL THEN
    EXECUTE 'SELECT array_agg(DISTINCT role::text) FROM public.user_roles WHERE user_id = $1'
      INTO v_roles USING p_uid;
  END IF;
  IF v_roles IS NOT NULL AND cardinality(v_roles) > 0 THEN
    RETURN v_roles;
  END IF;

  SELECT lower(email), NULLIF(trim(raw_user_meta_data ->> 'role'), '')
    INTO v_email, v_meta_role
    FROM auth.users
   WHERE id = p_uid;

  IF v_meta_role IS NOT NULL THEN
    RETURN ARRAY[v_meta_role];
  END IF;

  RETURN CASE v_email
    WHEN 'admin@precast.erp'           THEN ARRAY['Admin']
    WHEN 'accounts@precast.erp'        THEN ARRAY['Accounts']
    WHEN 'management@precast.erp'      THEN ARRAY['Management']
    WHEN 'hr-admin@precast.erp'        THEN ARRAY['HR Admin']
    WHEN 'hr.admin@precast.erp'        THEN ARRAY['HR Admin']
    WHEN 'design-team@precast.erp'     THEN ARRAY['Design Team']
    WHEN 'production-team@precast.erp' THEN ARRAY['Production Team']
    WHEN 'qc-team@precast.erp'         THEN ARRAY['QC Team']
    WHEN 'store-team@precast.erp'      THEN ARRAY['Store Team']
    WHEN 'billing-team@precast.erp'    THEN ARRAY['Billing Team']
    WHEN 'planning-team@precast.erp'   THEN ARRAY['Planning Team']
    WHEN 'sales@precast.erp'           THEN ARRAY['Sales']
    WHEN 'site-engineer@precast.erp'   THEN ARRAY['Site Engineer']
    ELSE ARRAY[]::TEXT[]
  END;
END;
$$;

-- 3. Restrict audit_can_view: only Admin can view the main /audit Log;
--    Accounts can only read fiscal_periods rows for Fiscal Calendar's "Last status change".
CREATE OR REPLACE FUNCTION public.audit_can_view(p_module TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.app_user_has_role(ARRAY['Admin']);
$$;

DROP POLICY IF EXISTS "audit_events_read" ON public.audit_events;
CREATE POLICY "audit_events_read" ON public.audit_events
  FOR SELECT TO authenticated
  USING (
    public.audit_can_view(module)
    OR (
      module = 'accounts'
      AND table_name = 'fiscal_periods'
      AND public.app_user_has_role(ARRAY['Accounts'])
    )
  );

-- 4. Upgrade audit_row_change(): mask password/salt as '••••••••', support non-id PKs, resolve username
CREATE OR REPLACE FUNCTION public.audit_mask_or_trim(p_key TEXT, p_val JSONB)
RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_val IS NULL THEN NULL
    WHEN lower(p_key) IN ('password', 'password_hash', 'salt', 'encrypted_password')
      AND NULLIF(trim(p_val #>> '{}'), '') IS NOT NULL
      THEN to_jsonb('••••••••'::text)
    ELSE public.audit_trim_value(p_val)
  END;
$$;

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

  -- Multi-PK record_id fallback
  v_rec_id := COALESCE(
    NULLIF(trim(v_row ->> 'id'), ''),
    NULLIF(trim(v_row ->> 'emp_id'), ''),
    NULLIF(trim(v_row ->> 'employee_code'), ''),
    NULLIF(trim(v_row ->> 'emp_code'), ''),
    NULLIF(trim(v_row ->> 's_no'), ''),
    NULLIF(trim(v_row ->> 'code'), ''),
    NULLIF(trim(v_row ->> 'user_id'), '')
  );

  -- Record label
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

-- 5. Enable auditing across ALL ERP modules & sub-modules (skips any table that doesn't exist)
-- Overview & Projects
SELECT public.audit_enable_table('projects', 'overview', 'Project', ARRAY['name', 'project_code']);
-- Design
SELECT public.audit_enable_table('standard_products', 'design', 'Standard Product', ARRAY['name', 'code']);
SELECT public.audit_enable_table('project_elements', 'design', 'Project Element', ARRAY['element_name', 'element_code']);
SELECT public.audit_enable_table('bbs_entries', 'design', 'Bar Bending Schedule', ARRAY['bar_mark', 'element_name']);
-- Planning & Costing
SELECT public.audit_enable_table('planning_projects', 'planning_costing', 'Planning Project', ARRAY['project_name', 'project_code']);
SELECT public.audit_enable_table('tender_estimates', 'planning_costing', 'Tender Estimate', ARRAY['title', 'tender_no']);
SELECT public.audit_enable_table('production_orders', 'planning_costing', 'Production Order', ARRAY['order_no', 'project_name']);
SELECT public.audit_enable_table('tank_units', 'planning_costing', 'Tank Unit', ARRAY['unit_code', 'order_no']);
SELECT public.audit_enable_table('tank_unit_pieces', 'planning_costing', 'Tank Unit Piece', ARRAY['piece_code', 'piece_type']);
-- Production & QC
SELECT public.audit_enable_table('production_tracking', 'production', 'Production Tracking', ARRAY['element_code', 'stage']);
SELECT public.audit_enable_table('erection_data', 'production', 'Erection Data', ARRAY['element_code', 'site_name']);
SELECT public.audit_enable_table('factory_daily_entries', 'production', 'Factory Daily Entry', ARRAY['entry_date', 'shift']);
SELECT public.audit_enable_table('qc_inspections', 'production', 'Quality Control', ARRAY['element_code', 'status']);
-- Inventory & Logistics
SELECT public.audit_enable_table('inventory_items', 'inventory_logistics', 'Inventory Item', ARRAY['item_name', 'sku']);
SELECT public.audit_enable_table('inventory_transactions', 'inventory_logistics', 'Inventory Transaction', ARRAY['voucher_no', 'txn_type']);
SELECT public.audit_enable_table('stock_transfers', 'inventory_logistics', 'Stock Transfer', ARRAY['transfer_no', 'lot_no']);
SELECT public.audit_enable_table('yard_stacks', 'inventory_logistics', 'Yard Stack', ARRAY['stack_code', 'element_code']);
SELECT public.audit_enable_table('dispatch_records', 'inventory_logistics', 'Dispatch', ARRAY['challan_no', 'vehicle_no']);
-- Sales & Billing
SELECT public.audit_enable_table('sales_enquiries', 'sales', 'Enquiry', ARRAY['enquiry_no', 'client_name']);
SELECT public.audit_enable_table('sales_quotes', 'sales', 'Quotation', ARRAY['quote_no', 'client_name']);
SELECT public.audit_enable_table('sales_orders', 'sales', 'Sales Order', ARRAY['order_no', 'client_name']);
SELECT public.audit_enable_table('delivery_challans', 'sales', 'Delivery Challan', ARRAY['challan_no', 'client_name']);
SELECT public.audit_enable_table('client_billing', 'billing', 'Client Billing', ARRAY['bill_no', 'client_name']);
-- Site Daily
SELECT public.audit_enable_table('site_daily_entries', 'site_daily', 'Site Daily Entry', ARRAY['entry_date', 'site_name']);
-- Masters
SELECT public.audit_enable_table('project_master', 'masters', 'Project Master', ARRAY['project_name', 'project_code']);
SELECT public.audit_enable_table('item_master', 'masters', 'Item Master', ARRAY['item_name', 'item_code']);
SELECT public.audit_enable_table('vendor_master', 'masters', 'Vendor Master', ARRAY['vendor_name', 'vendor_code']);
SELECT public.audit_enable_table('work_orders', 'masters', 'Purchase / Service Order', ARRAY['wo_no', 'vendor_name']);
SELECT public.audit_enable_table('rate_masters', 'masters', 'Rate Master', ARRAY['item_name', 'rate']);
-- Human Resources & Payroll
SELECT public.audit_enable_table('vme_staff', 'hr', 'Staff Employee', ARRAY['emp_id', 'name']);
SELECT public.audit_enable_table('vme_management', 'hr', 'Management Employee', ARRAY['emp_id', 'name']);
SELECT public.audit_enable_table('blue_collar_employees', 'hr', 'Blue Collar Employee', ARRAY['emp_id', 'name']);
SELECT public.audit_enable_table('subcontractor_labour', 'hr', 'Subcontractor Labour', ARRAY['employee_code', 'employee_name']);
SELECT public.audit_enable_table('departments', 'hr', 'Department', ARRAY['department_name', 'name']);
SELECT public.audit_enable_table('hr_leave_requests', 'hr', 'Leave / Permission Request', ARRAY['employee_id', 'leave_type']);
SELECT public.audit_enable_table('hr_missing_punch_requests', 'hr', 'Missing Punch Request', ARRAY['employee_id', 'punch_date']);
SELECT public.audit_enable_table('hr_reactivation_requests', 'hr', 'Reactivation Request', ARRAY['emp_code', 'emp_name']);
SELECT public.audit_enable_table('hr_holidays', 'hr', 'Holiday', ARRAY['name', 'holiday_date']);
SELECT public.audit_enable_table('hr_payroll_runs', 'payroll', 'Payroll Run', ARRAY['month', 'status']);
SELECT public.audit_enable_table('hr_payroll_records', 'payroll', 'Payroll Record', ARRAY['emp_id', 'month']);
SELECT public.audit_enable_table('employee_loans', 'payroll', 'Employee Loan', ARRAY['emp_id', 'status']);
-- Administration
SELECT public.audit_enable_table('user_roles', 'administration', 'User Role', ARRAY['username', 'role']);
SELECT public.audit_enable_table('user_module_permissions', 'administration', 'Module Permission', ARRAY['emp_code', 'module_key']);
SELECT public.audit_enable_table('labour_billing_login', 'administration', 'Labour Billing Login', ARRAY['username']);

-- 6. Fast KPI summary RPCs for Step 1 (CRUD cards) and Step 2 (User cards)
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
    AND (p_action = 'ALL' OR ae.action = p_action)
  GROUP BY coalesce(ae.user_id::text, 'system'), ae.user_id
  ORDER BY count(*) DESC, user_name ASC;
$$;

REVOKE ALL ON FUNCTION public.audit_user_counts_by_action(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.audit_user_counts_by_action(text) TO authenticated;

NOTIFY pgrst, 'reload schema';
