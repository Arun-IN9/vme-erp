-- Migration: Create enquiry_topography_surveys table to store boundary survey & topography data per enquiry
CREATE TABLE IF NOT EXISTS public.enquiry_topography_surveys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_id TEXT NOT NULL,
  enquiry_no TEXT,
  customer_name TEXT,
  project_name TEXT,
  product_type TEXT DEFAULT 'Compound Wall',
  sides JSONB NOT NULL DEFAULT '[]'::jsonb,
  generated_bays JSONB DEFAULT '[]'::jsonb,
  total_length_m NUMERIC(10,2) DEFAULT 0,
  standard_slab_m NUMERIC(10,2) DEFAULT 7.0,
  total_bays INTEGER DEFAULT 0,
  survey_date DATE DEFAULT CURRENT_DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for fast lookups
CREATE INDEX IF NOT EXISTS idx_enquiry_topography_surveys_enquiry_id ON public.enquiry_topography_surveys(enquiry_id);
CREATE INDEX IF NOT EXISTS idx_enquiry_topography_surveys_enquiry_no ON public.enquiry_topography_surveys(enquiry_no);
CREATE INDEX IF NOT EXISTS idx_enquiry_topography_surveys_updated_at ON public.enquiry_topography_surveys(updated_at DESC);

-- Enable Row Level Security (RLS)
ALTER TABLE public.enquiry_topography_surveys ENABLE ROW LEVEL SECURITY;

-- Allow full access for authenticated and public/anon users
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'enquiry_topography_surveys' AND policyname = 'Allow all access to enquiry_topography_surveys'
  ) THEN
    CREATE POLICY "Allow all access to enquiry_topography_surveys"
      ON public.enquiry_topography_surveys
      FOR ALL
      TO public, anon, authenticated
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

GRANT ALL ON public.enquiry_topography_surveys TO authenticated, anon, public;
