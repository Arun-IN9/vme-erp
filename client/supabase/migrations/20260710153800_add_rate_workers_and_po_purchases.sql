-- Add worker_id to site_daily_rate_reports table
ALTER TABLE public.site_daily_rate_reports
ADD COLUMN IF NOT EXISTS worker_id UUID REFERENCES public.site_daily_nmr_labour(id) ON DELETE SET NULL;

-- Add wo_id and wo_line_id to site_daily_purchases table
ALTER TABLE public.site_daily_purchases
ADD COLUMN IF NOT EXISTS wo_id UUID REFERENCES public.work_orders(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS wo_line_id UUID REFERENCES public.work_order_lines(id) ON DELETE SET NULL;

-- Recreate trigger function to handle site_daily_purchases as well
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
    pur_qty NUMERIC(15, 2) := 0;
    pur_val NUMERIC(15, 2) := 0;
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

        SELECT COALESCE(SUM(qty), 0), COALESCE(SUM(amount), 0)
        INTO pur_qty, pur_val
        FROM public.site_daily_purchases
        WHERE wo_line_id = OLD.wo_line_id;

        UPDATE public.work_order_lines
        SET used_qty = (nmr_qty + rate_qty + mach_qty + pur_qty),
            used_value = (nmr_val + rate_val + mach_val + pur_val)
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

        SELECT COALESCE(SUM(qty), 0), COALESCE(SUM(amount), 0)
        INTO pur_qty, pur_val
        FROM public.site_daily_purchases
        WHERE wo_line_id = target_wo_line_id;

        UPDATE public.work_order_lines
        SET used_qty = (nmr_qty + rate_qty + mach_qty + pur_qty),
            used_value = (nmr_val + rate_val + mach_val + pur_val)
        WHERE id = target_wo_line_id;
    END IF;

    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Recreate trigger on site_daily_purchases to sync usage to work_order_lines
DROP TRIGGER IF EXISTS trg_purchases_update_wo_usage ON public.site_daily_purchases;
CREATE TRIGGER trg_purchases_update_wo_usage
AFTER INSERT OR UPDATE OR DELETE ON public.site_daily_purchases
FOR EACH ROW EXECUTE FUNCTION public.update_work_order_line_usage_fn();
