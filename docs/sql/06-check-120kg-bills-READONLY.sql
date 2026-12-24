-- =============================================================================
-- 06  Past subcontractor bills that used the assumed 120 kg of steel. READ-ONLY.
-- Safe on live: the transaction is READ ONLY, so PostgreSQL refuses any write.
-- If the SQL editor shows only the last result, run Q1 and Q2 one at a time.
-- Results contain names and amounts: do not paste them in public places.
--
-- Why: the billing screen could not load the elements (docs/section-c-report.md,
-- item 10). When a steel log had no quantity, it billed 120 kg. For the same reason
-- it billed 2.8 m3 when a concrete log had no quantity, so both are listed.
--
-- finding:
--   ASSUMED  the work log has no quantity, so the billed figure is the assumption
--   CHECK    the work log no longer exists; compare with the paper record
-- Lines whose work log really says 120 (or 2.8) are left out.
-- recorded_qty is the element's design figure. It is a guide for checking, not a
-- corrected bill. Empty = nothing recorded, so 120 / 2.8 would be used even now.
-- Limit: a log whose quantity was filled in after billing is not listed.
-- =============================================================================
BEGIN TRANSACTION READ ONLY;

-- ---------- Q1. Every affected bill line ----------
WITH bill_lines AS (
  SELECT b.bill_no, b.bill_date, b.status, b.subcontractor_name, b.work_order_no,
         it.value ->> 'id' AS log_id,
         regexp_replace(it.value ->> 'description', ' - (Steel|Concrete)$', '') AS element_mark,
         CASE WHEN it.value ->> 'description' LIKE '%Steel%' THEN 'Steel' ELSE 'Concrete' END AS work,
         (it.value ->> 'qty')::numeric    AS billed_qty,
         (it.value ->> 'rate')::numeric   AS rate,
         (it.value ->> 'amount')::numeric AS billed_amount
    FROM public.labour_bills_overall b
   CROSS JOIN LATERAL jsonb_array_elements(
           CASE WHEN jsonb_typeof(b.items) = 'array' THEN b.items ELSE '[]'::jsonb END) AS it(value)
   WHERE b.department = 'Labour Billing Rate'
     AND (   (it.value ->> 'description' LIKE '%Steel%'    AND it.value ->> 'qty' ~ '^120(\.0+)?$')
          OR (it.value ->> 'description' LIKE '%Concrete%' AND it.value ->> 'qty' ~ '^2\.80*$'))
), judged AS (
  SELECT l.*, d.project_code, d.work_date,
         CASE WHEN d.id IS NULL THEN 'CHECK' ELSE 'ASSUMED' END AS finding
    FROM bill_lines l
    LEFT JOIN public.daily_progress_reports d ON d.id::text = l.log_id
   WHERE d.id IS NULL OR coalesce(d.quantity, 0) <= 0
)
SELECT j.finding, j.bill_no, j.bill_date, j.status, j.subcontractor_name,
       coalesce(j.project_code, j.work_order_no) AS project, j.element_mark, j.work_date, j.work,
       j.billed_qty, r.recorded_qty, j.rate, j.billed_amount,
       round(r.recorded_qty * j.rate, 2)                   AS amount_at_recorded_qty,
       round(r.recorded_qty * j.rate, 2) - j.billed_amount AS difference
  FROM judged j
  LEFT JOIN LATERAL (
    SELECT CASE j.work
             WHEN 'Steel' THEN round(coalesce(
               -- steel schedule: bar and strand sizes are in tonnes, welded mesh in kg
               (SELECT nullif(sum(m.value::numeric * CASE WHEN m.key = 'welded_mesh_tmt' THEN 1 ELSE 1000 END), 0)
                  FROM jsonb_each_text(CASE WHEN jsonb_typeof(e.steel_data::jsonb -> 'matValues') = 'object'
                                            THEN e.steel_data::jsonb -> 'matValues' ELSE '{}'::jsonb END) AS m
                 WHERE m.key ~ '^(steel_(06|08|10|12|16|20|25|32)|strands_(12_9|15_2|9_5)|3mm_3ply_wire|welded_mesh_tmt)$'
                   AND m.value ~ '^\d+(\.\d+)?$'),
               (SELECT v.txt::numeric
                  FROM unnest(ARRAY[e.steel_data::jsonb ->> 'totalWeightKg', e.steel_data::jsonb ->> 'total_weight_kg',
                                    e.mould_data::jsonb ->> 'steel_kg',      e.mould_data::jsonb ->> 'steel_weight',
                                    e.steel_data::jsonb ->> 'totalWeight',   e.steel_data::jsonb ->> 'total_steel'])
                       WITH ORDINALITY AS v(txt, n)
                 WHERE v.txt ~ '^\d+(\.\d+)?$' AND v.txt::numeric > 0 ORDER BY v.n LIMIT 1)), 2)
             ELSE (SELECT round(v.txt::numeric, 2)
                     FROM unnest(ARRAY[e.mould_data::jsonb #>> '{info,volume}',        e.mould_data::jsonb #>> '{dims,vol}',
                                       e.mould_data::jsonb #>> '{paramValues,volume}', e.mould_data::jsonb #>> '{matValues,concrete_volume}'])
                          WITH ORDINALITY AS v(txt, n)
                    WHERE v.txt ~ '^\d+(\.\d+)?$' AND v.txt::numeric > 0 ORDER BY v.n LIMIT 1)
           END AS recorded_qty
      FROM public.project_elements e
     WHERE e.mark = j.element_mark
       AND (j.project_code IS NULL OR upper(btrim(e.project_code)) = upper(btrim(j.project_code)))
     ORDER BY e.created_at DESC
     LIMIT 1
  ) r ON true
 ORDER BY j.finding, j.bill_date DESC, j.bill_no, j.element_mark;

-- ---------- Q2. Summary per bill ----------
WITH bill_lines AS (
  SELECT b.bill_no, b.bill_date, b.status, b.subcontractor_name, b.sub_total,
         it.value ->> 'id' AS log_id,
         CASE WHEN it.value ->> 'description' LIKE '%Steel%' THEN 'Steel' ELSE 'Concrete' END AS work,
         (it.value ->> 'amount')::numeric AS billed_amount
    FROM public.labour_bills_overall b
   CROSS JOIN LATERAL jsonb_array_elements(
           CASE WHEN jsonb_typeof(b.items) = 'array' THEN b.items ELSE '[]'::jsonb END) AS it(value)
   WHERE b.department = 'Labour Billing Rate'
     AND (   (it.value ->> 'description' LIKE '%Steel%'    AND it.value ->> 'qty' ~ '^120(\.0+)?$')
          OR (it.value ->> 'description' LIKE '%Concrete%' AND it.value ->> 'qty' ~ '^2\.80*$'))
)
SELECT l.bill_no, l.bill_date, l.status, l.subcontractor_name, l.sub_total AS bill_total,
       count(*) FILTER (WHERE l.work = 'Steel'    AND d.id IS NOT NULL) AS steel_lines_assumed,
       count(*) FILTER (WHERE l.work = 'Concrete' AND d.id IS NOT NULL) AS concrete_lines_assumed,
       count(*) FILTER (WHERE d.id IS NULL)                             AS lines_to_check,
       sum(l.billed_amount)                                             AS amount_on_these_lines
  FROM bill_lines l
  LEFT JOIN public.daily_progress_reports d ON d.id::text = l.log_id
 WHERE d.id IS NULL OR coalesce(d.quantity, 0) <= 0
 GROUP BY 1, 2, 3, 4, 5
 ORDER BY l.bill_date DESC, l.bill_no;

ROLLBACK;
