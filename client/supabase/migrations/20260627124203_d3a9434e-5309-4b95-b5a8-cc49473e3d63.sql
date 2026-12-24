
-- 1. user_roles table + has_role function
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM ('Admin','Design Team','Planning Team','Production Team','QC Team','Store Team','Billing Team','Management');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own roles" ON public.user_roles;
CREATE POLICY "Users can read own roles" ON public.user_roles
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

-- Seed demo roles for the demo accounts (idempotent)
INSERT INTO public.user_roles (user_id, role)
SELECT u.id, r.role::public.app_role
FROM auth.users u
JOIN (VALUES
  ('admin@precast.erp','Admin'),
  ('design-team@precast.erp','Design Team'),
  ('planning-team@precast.erp','Planning Team'),
  ('production-team@precast.erp','Production Team'),
  ('qc-team@precast.erp','QC Team'),
  ('store-team@precast.erp','Store Team'),
  ('billing-team@precast.erp','Billing Team'),
  ('management@precast.erp','Management')
) AS r(email,role) ON u.email = r.email
ON CONFLICT (user_id, role) DO NOTHING;

-- 2. RLS on previously-unprotected tables
ALTER TABLE public.production_orders ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.production_orders TO authenticated;
GRANT ALL ON public.production_orders TO service_role;
DROP POLICY IF EXISTS "Authenticated can manage production_orders" ON public.production_orders;
CREATE POLICY "Authenticated can manage production_orders" ON public.production_orders
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.project_elements ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_elements TO authenticated;
GRANT ALL ON public.project_elements TO service_role;
DROP POLICY IF EXISTS "Authenticated can manage project_elements" ON public.project_elements;
CREATE POLICY "Authenticated can manage project_elements" ON public.project_elements
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.project_master ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_master TO authenticated;
GRANT ALL ON public.project_master TO service_role;
DROP POLICY IF EXISTS "Authenticated can manage project_master" ON public.project_master;
CREATE POLICY "Authenticated can manage project_master" ON public.project_master
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 3. Tighten production_order_elements (remove anon)
DROP POLICY IF EXISTS "Allow all operations for authenticated users" ON public.production_order_elements;
ALTER TABLE public.production_order_elements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.production_order_elements FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.production_order_elements TO authenticated;
GRANT ALL ON public.production_order_elements TO service_role;
CREATE POLICY "Authenticated can manage production_order_elements" ON public.production_order_elements
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 4. Storage policies for element-drawings (private bucket)
DROP POLICY IF EXISTS "Authenticated can read element-drawings" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated can upload element-drawings" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated can update element-drawings" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated can delete element-drawings" ON storage.objects;

CREATE POLICY "Authenticated can read element-drawings" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'element-drawings');
CREATE POLICY "Authenticated can upload element-drawings" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'element-drawings');
CREATE POLICY "Authenticated can update element-drawings" ON storage.objects
  FOR UPDATE TO authenticated USING (bucket_id = 'element-drawings') WITH CHECK (bucket_id = 'element-drawings');
CREATE POLICY "Authenticated can delete element-drawings" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'element-drawings');
