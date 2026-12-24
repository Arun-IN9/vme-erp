-- =============================================================================
-- 01  Rate Analysis: save everything in one transaction
-- STATUS: NOT APPLIED. For the Lovable team to review and run on live.
-- Apply this BEFORE releasing the code change in docs/live-bugs.md (Bug 1).
-- Adds one function. Does not change or delete any table, column or row.
-- =============================================================================
-- A PostgreSQL function runs inside one transaction: if any step fails,
-- everything is undone and the old rates stay as they were.
--
--  * p_rows        the rows on the screen
--  * p_loaded_ids  ids of the rows the screen loaded. Only these can be removed,
--                  so rows the user never saw are never deleted.
--
-- Existing rows are UPDATED, not deleted and re-created, so the *_revised rates
-- and execution_history are kept (the old save reset them to 0).
-- SECURITY INVOKER: the caller's own row-level security still applies.
-- =============================================================================
BEGIN;

CREATE OR REPLACE FUNCTION public.save_project_rate_analysis(
  p_project_id uuid,
  p_rows       jsonb,
  p_loaded_ids uuid[] DEFAULT '{}'
) RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_names text[];
  v_saved integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in first.';
  END IF;
  IF p_project_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.project_master WHERE id = p_project_id) THEN
    RAISE EXCEPTION 'Project not found. Nothing was changed.';
  END IF;
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows) = 0 THEN
    RAISE EXCEPTION 'There are no rates to save. The existing rates were kept.';
  END IF;

  SELECT array_agg(upper(btrim(coalesce(r ->> 'element_name', ''))))
    INTO v_names
    FROM jsonb_array_elements(p_rows) AS r;

  IF '' = ANY (v_names) THEN
    RAISE EXCEPTION 'Every row needs an element name. Nothing was changed.';
  END IF;
  IF cardinality(v_names) <> (SELECT count(DISTINCT n) FROM unnest(v_names) AS n) THEN
    RAISE EXCEPTION 'The same element appears twice. Nothing was changed.';
  END IF;

  -- Two people saving the same project wait for each other.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_project_id::text, 0));

  -- Older rows may be stored as "Wall" or "WALL "; bring them to the form the
  -- screen uses so they are updated below instead of duplicated.
  UPDATE public.project_rate_analysis a
     SET element_name = upper(btrim(a.element_name))
   WHERE a.project_id = p_project_id
     AND a.element_name <> upper(btrim(a.element_name))
     AND upper(btrim(a.element_name)) = ANY (v_names);

  INSERT INTO public.project_rate_analysis AS a (
    project_id, element_name, grade, rebar_density, strands_density,
    concrete, steel, strands, labour, hcs_labour,
    consumables, plant_machinery, hcs_machinery, margin, additional_costs)
  SELECT p_project_id, upper(btrim(r.element_name)), r.grade,
         coalesce(r.rebar_density, 0), coalesce(r.strands_density, 0),
         coalesce(r.concrete, 0), coalesce(r.steel, 0), coalesce(r.strands, 0),
         coalesce(r.labour, 0), coalesce(r.hcs_labour, 0),
         coalesce(r.consumables, 0), coalesce(r.plant_machinery, 0), coalesce(r.hcs_machinery, 0),
         coalesce(r.margin, 0), coalesce(r.additional_costs, '[]'::jsonb)
    FROM jsonb_to_recordset(p_rows) AS r(
         element_name text, grade text, rebar_density numeric, strands_density numeric,
         concrete numeric, steel numeric, strands numeric, labour numeric, hcs_labour numeric,
         consumables numeric, plant_machinery numeric, hcs_machinery numeric,
         margin numeric, additional_costs jsonb)
  ON CONFLICT (project_id, element_name) DO UPDATE SET
    grade            = EXCLUDED.grade,
    rebar_density    = EXCLUDED.rebar_density,
    strands_density  = EXCLUDED.strands_density,
    concrete         = EXCLUDED.concrete,
    steel            = EXCLUDED.steel,
    strands          = EXCLUDED.strands,
    labour           = EXCLUDED.labour,
    hcs_labour       = EXCLUDED.hcs_labour,
    consumables      = EXCLUDED.consumables,
    plant_machinery  = EXCLUDED.plant_machinery,
    hcs_machinery    = EXCLUDED.hcs_machinery,
    margin           = EXCLUDED.margin,
    additional_costs = EXCLUDED.additional_costs;

  GET DIAGNOSTICS v_saved = ROW_COUNT;
  IF v_saved <> cardinality(v_names) THEN
    RAISE EXCEPTION 'Only % of % rates could be saved. Nothing was changed.', v_saved, cardinality(v_names);
  END IF;

  -- Last step: remove rows the user removed on the screen.
  DELETE FROM public.project_rate_analysis a
   WHERE a.project_id = p_project_id
     AND a.id = ANY (coalesce(p_loaded_ids, '{}'))
     AND a.element_name <> ALL (v_names);

  RETURN v_saved;
END;
$$;

REVOKE ALL ON FUNCTION public.save_project_rate_analysis(uuid, jsonb, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_project_rate_analysis(uuid, jsonb, uuid[]) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
