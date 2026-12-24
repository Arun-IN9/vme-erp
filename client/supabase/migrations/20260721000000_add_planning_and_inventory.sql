ALTER TABLE public.item_master ADD COLUMN current_stock NUMERIC DEFAULT 0;
ALTER TABLE public.item_master ADD COLUMN min_level NUMERIC DEFAULT 0;
ALTER TABLE public.project_elements ADD COLUMN planned_cast_date DATE;

