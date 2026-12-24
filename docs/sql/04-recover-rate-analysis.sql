-- =============================================================================
-- 04  Partly recover Rate Analysis from project_rate_revisions
-- STATUS: NOT APPLIED. Run only after 01 and the code fix are live, a fresh
-- backup exists, and the team has checked the preview (Step 1).
-- =============================================================================
-- Restores ONLY revised rates, revised margin and additional costs. The base rates,
-- grade and densities were never logged: they come back as 0 / empty and must be
-- entered again on the screen.
-- Only adds rows that are missing. Never updates or deletes an existing row.
-- For each element it takes the newest log entry that has a real value, skipping
-- the all-zero entries the old save created.
-- Side effect: an existing trigger logs one new revision per restored row.
-- =============================================================================

-- Step 1: PREVIEW (read-only). Check these values with the costing team.
SELECT DISTINCT ON (v.project_id, upper(btrim(v.element_name)))
       p.project_code, upper(btrim(v.element_name)) AS element, v.effective_date,
       v.concrete_revised, v.steel_revised, v.strands_revised, v.labour_revised, v.hcs_labour_revised,
       v.consumables_revised, v.plant_machinery_revised, v.hcs_machinery_revised, v.margin_revised, v.additional_costs
  FROM public.project_rate_revisions v
  JOIN public.project_master p ON p.id = v.project_id
 WHERE greatest(v.concrete_revised, v.steel_revised, v.strands_revised, v.labour_revised, v.hcs_labour_revised,
                v.consumables_revised, v.plant_machinery_revised, v.hcs_machinery_revised, v.margin_revised, 0) > 0
    OR coalesce(v.additional_costs, '[]'::jsonb) NOT IN ('[]'::jsonb, 'null'::jsonb)
 ORDER BY v.project_id, upper(btrim(v.element_name)), v.effective_date DESC, v.created_at DESC;

-- Step 2: RESTORE. It ends with ROLLBACK, so running it as it is changes nothing.
-- When the listed rows are right, change ROLLBACK to COMMIT and run it again.
BEGIN;

INSERT INTO public.project_rate_analysis (
  project_id, element_name,
  concrete_revised, steel_revised, strands_revised, labour_revised, hcs_labour_revised,
  consumables_revised, plant_machinery_revised, hcs_machinery_revised, margin_revised, additional_costs)
SELECT DISTINCT ON (v.project_id, upper(btrim(v.element_name)))
       v.project_id, upper(btrim(v.element_name)),
       v.concrete_revised, v.steel_revised, v.strands_revised, v.labour_revised, v.hcs_labour_revised,
       v.consumables_revised, v.plant_machinery_revised, v.hcs_machinery_revised, v.margin_revised,
       coalesce(v.additional_costs, '[]'::jsonb)
  FROM public.project_rate_revisions v
 WHERE (greatest(v.concrete_revised, v.steel_revised, v.strands_revised, v.labour_revised, v.hcs_labour_revised,
                 v.consumables_revised, v.plant_machinery_revised, v.hcs_machinery_revised, v.margin_revised, 0) > 0
        OR coalesce(v.additional_costs, '[]'::jsonb) NOT IN ('[]'::jsonb, 'null'::jsonb))
   AND NOT EXISTS (SELECT 1 FROM public.project_rate_analysis a
                    WHERE a.project_id = v.project_id
                      AND upper(btrim(a.element_name)) = upper(btrim(v.element_name)))
 ORDER BY v.project_id, upper(btrim(v.element_name)), v.effective_date DESC, v.created_at DESC
RETURNING project_id, element_name, concrete_revised, steel_revised, labour_revised, margin_revised;

ROLLBACK;
