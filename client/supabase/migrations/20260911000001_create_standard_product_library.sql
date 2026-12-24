-- Migration: Create standard_product_library table for Standard Precast Products (Tanks, Drains, Compound Walls, Chambers)
CREATE TABLE IF NOT EXISTS public.standard_product_library (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  sub_category TEXT,
  price NUMERIC NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'unit',
  rate_type TEXT DEFAULT 'per_unit',
  capacity_litres NUMERIC,
  dimensions TEXT,
  concrete_grade TEXT DEFAULT 'M40',
  volume NUMERIC,
  steel_weight NUMERIC,
  weight TEXT,
  surface_area NUMERIC,
  load_rating TEXT,
  features TEXT,
  hsn_sac TEXT DEFAULT '68109100',
  default_description TEXT,
  specs JSONB DEFAULT '{}'::jsonb,
  mould_data JSONB DEFAULT '{}'::jsonb,
  steel_data JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable Row Level Security (RLS)
ALTER TABLE public.standard_product_library ENABLE ROW LEVEL SECURITY;

-- Allow read/write access for ERP users
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'standard_product_library' AND policyname = 'Allow all access to standard_product_library'
  ) THEN
    CREATE POLICY "Allow all access to standard_product_library"
      ON public.standard_product_library
      FOR ALL
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_std_prod_lib_category ON public.standard_product_library(category);
CREATE INDEX IF NOT EXISTS idx_std_prod_lib_code ON public.standard_product_library(code);
