-- =============================================================================
-- 03  What was lost? READ-ONLY checks for live
-- Safe to run: the transaction is READ ONLY, so PostgreSQL refuses any write.
-- If the SQL editor shows only the last result, run the queries one at a time.
-- Results contain project and challan details: do not paste them in public places.
-- =============================================================================
BEGIN TRANSACTION READ ONLY;

-- ---------- Bug 1: Rate Analysis ----------

-- R1. How many rates exist now, per project. rate_rows = 0 with revision_rows > 0
--     means the project had rates and they are gone.
SELECT p.project_code, p.project_name,
       (SELECT count(*) FROM public.project_rate_analysis a WHERE a.project_id = p.id)  AS rate_rows,
       (SELECT count(*) FROM public.project_rate_revisions v WHERE v.project_id = p.id) AS revision_rows,
       (SELECT max(v.created_at) FROM public.project_rate_revisions v WHERE v.project_id = p.id) AS last_revision
  FROM public.project_master p
 ORDER BY revision_rows DESC, p.project_code;

-- R2. Database counters: rows ever inserted / deleted in the rates table since the
--     counters were last reset. Deleted > 0 with 0 rows left confirms the loss.
SELECT s.n_tup_ins AS inserted, s.n_tup_upd AS updated, s.n_tup_del AS deleted, s.n_live_tup AS approx_rows_now,
       (SELECT stats_reset FROM pg_stat_database WHERE datname = current_database()) AS counting_since
  FROM pg_stat_user_tables s
 WHERE s.schemaname = 'public' AND s.relname = 'project_rate_analysis';

-- R3. Elements known from the revision log but missing from the rates table.
--     has_real_values = true can be partly recovered (file 04); false = name only.
SELECT p.project_code, upper(btrim(v.element_name)) AS element,
       bool_or(greatest(v.concrete_revised, v.steel_revised, v.strands_revised, v.labour_revised,
                        v.hcs_labour_revised, v.consumables_revised, v.plant_machinery_revised,
                        v.hcs_machinery_revised, v.margin_revised, 0) > 0
               OR coalesce(v.additional_costs, '[]'::jsonb) NOT IN ('[]'::jsonb, 'null'::jsonb)) AS has_real_values,
       count(*) AS log_rows, max(v.created_at) AS last_logged
  FROM public.project_rate_revisions v
  JOIN public.project_master p ON p.id = v.project_id
 WHERE NOT EXISTS (SELECT 1 FROM public.project_rate_analysis a
                    WHERE a.project_id = v.project_id
                      AND upper(btrim(a.element_name)) = upper(btrim(v.element_name)))
 GROUP BY 1, 2
 ORDER BY 1, 3 DESC, 2;

-- ---------- Bug 2: Delivery Challan ----------

-- D1. Where the stored challans came from. The Sales screen creates ids that start
--     with "dc-"; no such row means none of its challans was ever saved.
SELECT CASE WHEN id LIKE 'dc-%' THEN 'Sales > Delivery Challan' ELSE 'Dispatch page or other' END AS created_from,
       count(*) AS challans, min(created_at) AS first_created, max(created_at) AS last_created
  FROM public.delivery_challans
 GROUP BY 1;

-- D2. Elements marked Dispatched that are on no stored challan. The old code marked
--     elements even when the challan failed, so these are the best clue to lost ones.
--     (Some may have been marked Dispatched another way; check before acting.)
SELECT e.project_code, e.mark, e.id AS element_id
  FROM public.project_elements e
 WHERE e.status = 'Dispatched'
   AND NOT EXISTS (
     SELECT 1 FROM public.delivery_challans c
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(c.items) = 'array' THEN c.items ELSE '[]'::jsonb END) AS i
      WHERE e.id::text IN (i ->> 'element_id', i ->> 'id')
         OR (c.project_code = e.project_code
             AND e.mark IN (i ->> 'element_mark', i ->> 'mark', i ->> 'element')))
 ORDER BY 1, 2;

-- D3. When and by whom elements were marked Dispatched (audit log, from 16 Dec 2026 only).
SELECT occurred_at, user_name, record_label, record_id
  FROM public.audit_events
 WHERE table_name = 'project_elements' AND action = 'UPDATE'
   AND changes -> 'status' ->> 'new' = 'Dispatched'
 ORDER BY occurred_at;

-- D4. Stored DC numbers, to compare with the paper DC book.
SELECT dc_number, dc_date, status FROM public.delivery_challans ORDER BY dc_date, dc_number;

ROLLBACK;
