-- 0006 told listeners about every statement, even one that changed no row. Screens that update statuses
-- while loading then reloaded themselves again and again. Supabase reports changed rows only, so do the same.
-- (PostgreSQL sends identical notifications of one transaction once, so a large update is still one message.)
DO $$
DECLARE
  t text;
BEGIN
  FOR t IN SELECT c.relname FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid WHERE g.tgname = 'erp_notify_change' LOOP
    EXECUTE format('DROP TRIGGER erp_notify_change ON public.%I', t);
    EXECUTE format('CREATE TRIGGER erp_notify_change AFTER INSERT OR UPDATE OR DELETE ON public.%I
                    FOR EACH ROW EXECUTE FUNCTION erp_support.notify_change()', t);
  END LOOP;
END
$$;
