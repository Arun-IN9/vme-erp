-- Case B: Backfill clean sequential numeric codes for manually added
-- subcontractor_master rows that have NULL/empty code (preserving all UUID ids and FKs).
WITH max_num AS (
  SELECT COALESCE(MAX(code::INT), 0) AS m
  FROM public.subcontractor_master
  WHERE code ~ '^\d+$'
),
missing AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY created_at NULLS LAST, company_name) AS rn
  FROM public.subcontractor_master
  WHERE code IS NULL OR trim(code) = ''
)
UPDATE public.subcontractor_master sm
   SET code = (max_num.m + missing.rn)::TEXT
  FROM missing, max_num
 WHERE sm.id = missing.id;
