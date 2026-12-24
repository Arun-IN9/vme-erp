-- Live updates for the new server: after a change to a table the screens watch, tell the API
-- which table changed (the name only, never row data). Replaces Supabase realtime. No data change.
CREATE FUNCTION erp_support.notify_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('erp_change', TG_TABLE_NAME);
  RETURN NULL;
END
$$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'vme_staff', 'vme_management', 'blue_collar_employees', 'subcontractor_labour',
    'hr_leave_requests', 'hr_permission_requests', 'hr_od_requests', 'hr_missing_punch_requests',
    'hr_el_gain_requests', 'hr_reactivation_requests', 'hr_notifications'
  ] LOOP
    EXECUTE format('CREATE TRIGGER erp_notify_change AFTER INSERT OR UPDATE OR DELETE ON public.%I
                    FOR EACH STATEMENT EXECUTE FUNCTION erp_support.notify_change()', t);
  END LOOP;
END
$$;
