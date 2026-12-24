-- 1. Tender Element Types
CREATE TABLE IF NOT EXISTS public.tender_element_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL, -- e.g., "Precast Column", "Precast Beam", "HCS Slab"
  grade TEXT NOT NULL DEFAULT 'M40',
  concrete_rate_per_m3 NUMERIC NOT NULL DEFAULT 0,
  rebar_density_kg_per_m3 NUMERIC NOT NULL DEFAULT 0,
  strand_density_kg_per_m3 NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Tender Rate Cards (dated history of rates)
CREATE TABLE IF NOT EXISTS public.tender_rate_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID REFERENCES public.project_master(id) ON DELETE CASCADE, -- Null means Global/Default Card
  effective_date DATE NOT NULL DEFAULT CURRENT_DATE,
  cement_rate_per_tn NUMERIC NOT NULL DEFAULT 0,
  steel_rate_per_tn NUMERIC NOT NULL DEFAULT 0,
  rcc_labour_rate_per_m3 NUMERIC NOT NULL DEFAULT 0,
  hcs_labour_rate_per_m3 NUMERIC NOT NULL DEFAULT 0,
  admixture_rate_per_ltr NUMERIC NOT NULL DEFAULT 0,
  aggregate_125mm_rate_per_tn NUMERIC NOT NULL DEFAULT 0,
  aggregate_20mm_rate_per_tn NUMERIC NOT NULL DEFAULT 0,
  flyash_rate_per_tn NUMERIC NOT NULL DEFAULT 0,
  metal_sand_rate_per_tn NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Tender Elements (Project Baseline)
CREATE TABLE IF NOT EXISTS public.tender_elements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.project_master(id) ON DELETE CASCADE,
  element_id TEXT NOT NULL, -- Mark/ID from Revit/PDF (e.g., PC-01-01)
  element_type_id UUID REFERENCES public.tender_element_types(id) ON DELETE SET NULL,
  description TEXT,
  qty NUMERIC NOT NULL DEFAULT 1,
  unit TEXT NOT NULL DEFAULT 'Nos',
  estimated_concrete_m3 NUMERIC NOT NULL DEFAULT 0,
  estimated_steel_kg NUMERIC NOT NULL DEFAULT 0,
  source_pdf_filename TEXT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (project_id, element_id)
);

-- 4. Actual Casting Records logged by site engineers
CREATE TABLE IF NOT EXISTS public.tender_actual_castings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tender_element_id UUID NOT NULL REFERENCES public.tender_elements(id) ON DELETE CASCADE,
  cast_date DATE NOT NULL DEFAULT CURRENT_DATE,
  actual_concrete_m3 NUMERIC NOT NULL DEFAULT 0,
  actual_steel_kg NUMERIC NOT NULL DEFAULT 0,
  logged_by TEXT NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS & create permissive policies for Authenticated Users
ALTER TABLE public.tender_element_types ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated manage tender_element_types" ON public.tender_element_types;
CREATE POLICY "Authenticated manage tender_element_types" ON public.tender_element_types FOR ALL TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

ALTER TABLE public.tender_rate_cards ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated manage tender_rate_cards" ON public.tender_rate_cards;
CREATE POLICY "Authenticated manage tender_rate_cards" ON public.tender_rate_cards FOR ALL TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

ALTER TABLE public.tender_elements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated manage tender_elements" ON public.tender_elements;
CREATE POLICY "Authenticated manage tender_elements" ON public.tender_elements FOR ALL TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

ALTER TABLE public.tender_actual_castings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated manage tender_actual_castings" ON public.tender_actual_castings;
CREATE POLICY "Authenticated manage tender_actual_castings" ON public.tender_actual_castings FOR ALL TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
