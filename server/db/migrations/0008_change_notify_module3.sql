-- Live updates for the labour bill screens (module 3). Adds a trigger only; no data change.
-- nmr_labour_bills is a view of this table, so its screens are refreshed by the same message.
CREATE TRIGGER erp_notify_change AFTER INSERT OR UPDATE OR DELETE ON public.labour_bills_overall
FOR EACH ROW EXECUTE FUNCTION erp_support.notify_change();
