-- The labour bill screens patch their list from the changed row (Supabase realtime sends it). Tell the API the
-- kind of change and the row's id, never the row itself: the browser reads it under its own access rules.
CREATE FUNCTION erp_support.notify_row_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('erp_change', TG_TABLE_NAME || ':' || TG_OP || ':' || CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END);
  RETURN NULL;
END
$$;

DROP TRIGGER erp_notify_change ON public.labour_bills_overall;
CREATE TRIGGER erp_notify_change AFTER INSERT OR UPDATE OR DELETE ON public.labour_bills_overall
FOR EACH ROW EXECUTE FUNCTION erp_support.notify_row_change();
