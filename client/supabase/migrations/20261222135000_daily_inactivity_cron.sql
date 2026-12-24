-- =============================================================================
-- Daily automatic 10-day inactivity check using punch_date (TIMESTAMPTZ)
-- across all 4 HR tables: vme_staff, vme_management, blue_collar_employees,
-- subcontractor_labour. Runs daily at 18:35 UTC (12:05 AM IST) via pg_cron.
-- Safe to run in Supabase SQL Editor.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.mark_inactive_by_punch_date()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  updated_total integer := 0;
  step_rows integer := 0;
BEGIN
  SET LOCAL app.skip_audit = 'true';

  UPDATE public.vme_staff
  SET status = 'Inactive'
  WHERE coalesce(status, 'Active') <> 'Inactive'
    AND punch_date IS NOT NULL
    AND punch_date < now() - interval '10 days';
  GET DIAGNOSTICS step_rows = ROW_COUNT;
  updated_total := updated_total + step_rows;

  UPDATE public.vme_management
  SET status = 'Inactive'
  WHERE coalesce(status, 'Active') <> 'Inactive'
    AND punch_date IS NOT NULL
    AND punch_date < now() - interval '10 days';
  GET DIAGNOSTICS step_rows = ROW_COUNT;
  updated_total := updated_total + step_rows;

  UPDATE public.blue_collar_employees
  SET status = 'Inactive'
  WHERE coalesce(status, 'Active') <> 'Inactive'
    AND punch_date IS NOT NULL
    AND punch_date < now() - interval '10 days';
  GET DIAGNOSTICS step_rows = ROW_COUNT;
  updated_total := updated_total + step_rows;

  UPDATE public.subcontractor_labour
  SET status = 'Inactive'
  WHERE coalesce(status, 'Active') <> 'Inactive'
    AND punch_date IS NOT NULL
    AND punch_date < now() - interval '10 days';
  GET DIAGNOSTICS step_rows = ROW_COUNT;
  updated_total := updated_total + step_rows;

  RETURN updated_total;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_inactive_by_punch_date() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_inactive_by_punch_date() TO authenticated;

-- Schedule daily at 18:35 UTC (12:05 AM IST) if pg_cron is enabled
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
    PERFORM cron.unschedule('daily_mark_inactive_by_punch_date')
    WHERE EXISTS (
      SELECT 1 FROM cron.job WHERE jobname = 'daily_mark_inactive_by_punch_date'
    );
    PERFORM cron.schedule(
      'daily_mark_inactive_by_punch_date',
      '35 18 * * *',
      'SELECT public.mark_inactive_by_punch_date();'
    );
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
