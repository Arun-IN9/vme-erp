-- Create trigger function to automatically update work_order_lines used_qty and used_value
CREATE OR REPLACE FUNCTION public.update_work_order_line_usage_fn()
RETURNS TRIGGER AS $$
DECLARE
    target_wo_line_id UUID;
    nmr_qty NUMERIC(15, 2) := 0;
    nmr_val NUMERIC(15, 2) := 0;
    rate_qty NUMERIC(15, 2) := 0;
    rate_val NUMERIC(15, 2) := 0;
    mach_qty NUMERIC(15, 2) := 0;
    mach_val NUMERIC(15, 2) := 0;
BEGIN
    -- Determine the target wo_line_id to update
    IF TG_OP = 'DELETE' THEN
        target_wo_line_id := OLD.wo_line_id;
    ELSE
        target_wo_line_id := NEW.wo_line_id;
    END IF;

    -- If the work order line changed during an update, we should update both the old and new lines
    IF TG_OP = 'UPDATE' AND OLD.wo_line_id IS DISTINCT FROM NEW.wo_line_id AND OLD.wo_line_id IS NOT NULL THEN
        -- Recalculate usage for OLD.wo_line_id
        SELECT COALESCE(SUM(qty), 0), COALESCE(SUM(amount), 0)
        INTO nmr_qty, nmr_val
        FROM public.site_daily_nmr_reports
        WHERE wo_line_id = OLD.wo_line_id;

        SELECT COALESCE(SUM(qty), 0), COALESCE(SUM(amount), 0)
        INTO rate_qty, rate_val
        FROM public.site_daily_rate_reports
        WHERE wo_line_id = OLD.wo_line_id;

        SELECT COALESCE(SUM(qty), 0), COALESCE(SUM(amount), 0)
        INTO mach_qty, mach_val
        FROM public.site_daily_machinery_logs
        WHERE wo_line_id = OLD.wo_line_id;

        UPDATE public.work_order_lines
        SET used_qty = (nmr_qty + rate_qty + mach_qty),
            used_value = (nmr_val + rate_val + mach_val)
        WHERE id = OLD.wo_line_id;
    END IF;

    -- Update target_wo_line_id usage
    IF target_wo_line_id IS NOT NULL THEN
        SELECT COALESCE(SUM(qty), 0), COALESCE(SUM(amount), 0)
        INTO nmr_qty, nmr_val
        FROM public.site_daily_nmr_reports
        WHERE wo_line_id = target_wo_line_id;

        SELECT COALESCE(SUM(qty), 0), COALESCE(SUM(amount), 0)
        INTO rate_qty, rate_val
        FROM public.site_daily_rate_reports
        WHERE wo_line_id = target_wo_line_id;

        SELECT COALESCE(SUM(qty), 0), COALESCE(SUM(amount), 0)
        INTO mach_qty, mach_val
        FROM public.site_daily_machinery_logs
        WHERE wo_line_id = target_wo_line_id;

        UPDATE public.work_order_lines
        SET used_qty = (nmr_qty + rate_qty + mach_qty),
            used_value = (nmr_val + rate_val + mach_val)
        WHERE id = target_wo_line_id;
    END IF;

    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Trigger for NMR reports
DROP TRIGGER IF EXISTS trg_nmr_update_wo_usage ON public.site_daily_nmr_reports;
CREATE TRIGGER trg_nmr_update_wo_usage
AFTER INSERT OR UPDATE OR DELETE ON public.site_daily_nmr_reports
FOR EACH ROW EXECUTE FUNCTION public.update_work_order_line_usage_fn();

-- Trigger for Rate reports
DROP TRIGGER IF EXISTS trg_rate_update_wo_usage ON public.site_daily_rate_reports;
CREATE TRIGGER trg_rate_update_wo_usage
AFTER INSERT OR UPDATE OR DELETE ON public.site_daily_rate_reports
FOR EACH ROW EXECUTE FUNCTION public.update_work_order_line_usage_fn();

-- Trigger for Machinery logs
DROP TRIGGER IF EXISTS trg_machinery_update_wo_usage ON public.site_daily_machinery_logs;
CREATE TRIGGER trg_machinery_update_wo_usage
AFTER INSERT OR UPDATE OR DELETE ON public.site_daily_machinery_logs
FOR EACH ROW EXECUTE FUNCTION public.update_work_order_line_usage_fn();
