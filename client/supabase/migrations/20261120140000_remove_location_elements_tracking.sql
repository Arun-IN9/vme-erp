-- ============================================================================
-- REMOVE LOCATION ELEMENTS TRACKING FROM PROJECT_ELEMENTS & PRODUCTION_ORDERS
-- ============================================================================

-- 1. Drop index on project_elements location columns if it exists
DROP INDEX IF EXISTS public.idx_project_elements_locations;

-- 2. Drop location tracking columns from project_elements
ALTER TABLE public.project_elements
  DROP COLUMN IF EXISTS production_location,
  DROP COLUMN IF EXISTS current_location,
  DROP COLUMN IF EXISTS destination_location;

-- 3. Drop production_location from production_orders
ALTER TABLE public.production_orders
  DROP COLUMN IF EXISTS production_location;
