-- Migration: Fix permissions and RLS policies for project_elements and production_order_elements
-- Allows the ERP Desktop Sync / Revit Plugin (connecting via anon / authenticated key) to sync elements.

-- 1. Table Grants for project_elements
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_elements TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_elements TO authenticated;
GRANT ALL ON public.project_elements TO service_role;

-- 2. RLS Policies for project_elements
ALTER TABLE public.project_elements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow anon full access to project_elements" ON public.project_elements;
CREATE POLICY "Allow anon full access to project_elements"
ON public.project_elements
FOR ALL
TO anon
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "Allow authenticated full access to project_elements" ON public.project_elements;
CREATE POLICY "Allow authenticated full access to project_elements"
ON public.project_elements
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- 3. Table Grants for production_order_elements
GRANT SELECT, INSERT, UPDATE, DELETE ON public.production_order_elements TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.production_order_elements TO authenticated;
GRANT ALL ON public.production_order_elements TO service_role;

-- 4. RLS Policies for production_order_elements
ALTER TABLE public.production_order_elements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow anon full access to production_order_elements" ON public.production_order_elements;
CREATE POLICY "Allow anon full access to production_order_elements"
ON public.production_order_elements
FOR ALL
TO anon
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "Allow authenticated full access to production_order_elements" ON public.production_order_elements;
CREATE POLICY "Allow authenticated full access to production_order_elements"
ON public.production_order_elements
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);
