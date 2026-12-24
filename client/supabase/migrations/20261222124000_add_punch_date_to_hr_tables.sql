-- =============================================================================
-- Add punch_date (TIMESTAMPTZ) to all 4 HR employee tables and create a
-- monotonic batch sync RPC (never overwrites a newer timestamp with older/NULL).
-- Runs with app.skip_audit = 'true' so daily punch updates do not spam /audit.
-- =============================================================================

ALTER TABLE public.vme_staff ADD COLUMN IF NOT EXISTS punch_date TIMESTAMPTZ;
ALTER TABLE public.vme_management ADD COLUMN IF NOT EXISTS punch_date TIMESTAMPTZ;
ALTER TABLE public.blue_collar_employees ADD COLUMN IF NOT EXISTS punch_date TIMESTAMPTZ;
ALTER TABLE public.subcontractor_labour ADD COLUMN IF NOT EXISTS punch_date TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.sync_employee_punch_dates(p_records jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  updated_total integer := 0;
  step_rows integer := 0;
BEGIN
  IF NOT public.app_user_has_role(ARRAY['Admin', 'HR Admin']) THEN
    RETURN 0;
  END IF;

  IF p_records IS NULL OR jsonb_typeof(p_records) <> 'array' OR jsonb_array_length(p_records) = 0 THEN
    RETURN 0;
  END IF;

  SET LOCAL app.skip_audit = 'true';

  CREATE TEMP TABLE IF NOT EXISTS _tmp_punch_sync (
    norm_code text PRIMARY KEY,
    punch_ts timestamptz NOT NULL
  ) ON COMMIT DROP;
  TRUNCATE _tmp_punch_sync;

  INSERT INTO _tmp_punch_sync (norm_code, punch_ts)
  SELECT
    upper(trim(r.emp_code)) AS norm_code,
    max((r.punch_date)::timestamptz) AS punch_ts
  FROM jsonb_to_recordset(p_records) AS r(emp_code text, punch_date text)
  WHERE NULLIF(trim(coalesce(r.emp_code, '')), '') IS NOT NULL
    AND NULLIF(trim(coalesce(r.punch_date, '')), '') IS NOT NULL
  GROUP BY upper(trim(r.emp_code));

  -- 1. vme_staff
  UPDATE public.vme_staff s
  SET punch_date = GREATEST(coalesce(s.punch_date, t.punch_ts), t.punch_ts)
  FROM _tmp_punch_sync t
  WHERE upper(trim(s.emp_id)) = t.norm_code
    AND (s.punch_date IS NULL OR t.punch_ts > s.punch_date);
  GET DIAGNOSTICS step_rows = ROW_COUNT;
  updated_total := updated_total + step_rows;

  -- 2. vme_management
  UPDATE public.vme_management m
  SET punch_date = GREATEST(coalesce(m.punch_date, t.punch_ts), t.punch_ts)
  FROM _tmp_punch_sync t
  WHERE upper(trim(m.emp_id)) = t.norm_code
    AND (m.punch_date IS NULL OR t.punch_ts > m.punch_date);
  GET DIAGNOSTICS step_rows = ROW_COUNT;
  updated_total := updated_total + step_rows;

  -- 3. blue_collar_employees
  UPDATE public.blue_collar_employees b
  SET punch_date = GREATEST(coalesce(b.punch_date, t.punch_ts), t.punch_ts)
  FROM _tmp_punch_sync t
  WHERE upper(trim(b.emp_id)) = t.norm_code
    AND (b.punch_date IS NULL OR t.punch_ts > b.punch_date);
  GET DIAGNOSTICS step_rows = ROW_COUNT;
  updated_total := updated_total + step_rows;

  -- 4. subcontractor_labour
  UPDATE public.subcontractor_labour sl
  SET punch_date = GREATEST(coalesce(sl.punch_date, t.punch_ts), t.punch_ts)
  FROM _tmp_punch_sync t
  WHERE upper(trim(sl.employee_code)) = t.norm_code
    AND (sl.punch_date IS NULL OR t.punch_ts > sl.punch_date);
  GET DIAGNOSTICS step_rows = ROW_COUNT;
  updated_total := updated_total + step_rows;

  RETURN updated_total;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_employee_punch_dates(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_employee_punch_dates(jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';
