-- =============================================================================
-- Fast Step 1 Overview Analytics RPCs for /audit:
--   1. audit_daily_trend(p_days)     -> 14-day stacked CRUD volume
--   2. audit_module_breakdown()      -> ERP module activity & delete counts
-- Both respect audit_can_view() and exclude HR auto-sync status noise.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.audit_daily_trend(p_days int DEFAULT 14)
RETURNS TABLE (
  day date,
  inserts bigint,
  updates bigint,
  deletes bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH days AS (
    SELECT generate_series(
      (current_date - GREATEST(1, COALESCE(p_days, 14)) + 1)::date,
      current_date,
      interval '1 day'
    )::date AS d
  ),
  agg AS (
    SELECT
      (ae.occurred_at AT TIME ZONE 'Asia/Kolkata')::date AS d,
      count(*) FILTER (WHERE ae.action = 'INSERT')::bigint AS inserts,
      count(*) FILTER (WHERE ae.action = 'UPDATE')::bigint AS updates,
      count(*) FILTER (WHERE ae.action = 'DELETE')::bigint AS deletes
    FROM public.audit_events ae
    WHERE public.audit_can_view(ae.module)
      AND NOT public.audit_is_hr_status_noise(ae.table_name, ae.action, ae.changes)
      AND (ae.occurred_at AT TIME ZONE 'Asia/Kolkata')::date >= (current_date - GREATEST(1, COALESCE(p_days, 14)) + 1)::date
    GROUP BY 1
  )
  SELECT
    days.d AS day,
    coalesce(agg.inserts, 0)::bigint AS inserts,
    coalesce(agg.updates, 0)::bigint AS updates,
    coalesce(agg.deletes, 0)::bigint AS deletes
  FROM days
  LEFT JOIN agg ON agg.d = days.d
  ORDER BY days.d ASC;
$$;

REVOKE ALL ON FUNCTION public.audit_daily_trend(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.audit_daily_trend(int) TO authenticated;

CREATE OR REPLACE FUNCTION public.audit_module_breakdown()
RETURNS TABLE (
  module text,
  total bigint,
  inserts bigint,
  updates bigint,
  deletes bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    ae.module::text,
    count(*)::bigint AS total,
    count(*) FILTER (WHERE ae.action = 'INSERT')::bigint AS inserts,
    count(*) FILTER (WHERE ae.action = 'UPDATE')::bigint AS updates,
    count(*) FILTER (WHERE ae.action = 'DELETE')::bigint AS deletes
  FROM public.audit_events ae
  WHERE public.audit_can_view(ae.module)
    AND NOT public.audit_is_hr_status_noise(ae.table_name, ae.action, ae.changes)
  GROUP BY ae.module
  ORDER BY count(*) DESC, ae.module ASC;
$$;

REVOKE ALL ON FUNCTION public.audit_module_breakdown() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.audit_module_breakdown() TO authenticated;

NOTIFY pgrst, 'reload schema';
