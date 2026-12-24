-- Ensure public.item_master exists and copy all raw materials from inventory_raw_materials
-- into item_master (leaving hsn_code NULL so it can be edited later).
-- Safe to run multiple times (idempotent).

CREATE TABLE IF NOT EXISTS public.item_master (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  item_no TEXT NOT NULL,
  item_name TEXT NOT NULL,
  item_type TEXT,
  item_sub_type TEXT,
  item_category TEXT,
  item_uom TEXT,
  hsn_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.item_master TO authenticated;
GRANT ALL ON public.item_master TO service_role;
ALTER TABLE public.item_master ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'item_master'
      AND policyname = 'Authenticated can manage items'
  ) THEN
    CREATE POLICY "Authenticated can manage items"
      ON public.item_master
      FOR ALL
      TO authenticated
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

-- Copy all active raw materials from inventory_raw_materials that are not already in item_master
INSERT INTO public.item_master (
  item_no,
  item_name,
  item_type,
  item_sub_type,
  item_category,
  item_uom,
  hsn_code
)
SELECT
  LPAD((COALESCE((SELECT COUNT(*) FROM public.item_master), 0) + ROW_NUMBER() OVER (ORDER BY src.material_name))::TEXT, 2, '0') AS item_no,
  src.material_name AS item_name,
  'Raw Material' AS item_type,
  NULLIF(TRIM(src.category), '') AS item_sub_type,
  NULLIF(TRIM(src.category), '') AS item_category,
  NULLIF(TRIM(src.uom), '') AS item_uom,
  NULL AS hsn_code
FROM (
  SELECT DISTINCT ON (LOWER(TRIM(material_name)))
    TRIM(material_name) AS material_name,
    category,
    uom
  FROM public.inventory_raw_materials
  WHERE COALESCE(is_active, true) = true
    AND NULLIF(TRIM(material_name), '') IS NOT NULL
  ORDER BY LOWER(TRIM(material_name)), created_at ASC
) src
WHERE NOT EXISTS (
  SELECT 1
  FROM public.item_master im
  WHERE LOWER(TRIM(im.item_name)) = LOWER(TRIM(src.material_name))
);

-- Renumber all existing item_master rows sequentially starting from 01
WITH numbered AS (
  SELECT id, LPAD(ROW_NUMBER() OVER (ORDER BY LOWER(TRIM(item_name)), created_at ASC)::TEXT, 2, '0') AS new_no
  FROM public.item_master
)
UPDATE public.item_master im
SET item_no = n.new_no
FROM numbered n
WHERE im.id = n.id
  AND im.item_no IS DISTINCT FROM n.new_no;

NOTIFY pgrst, 'reload schema';
