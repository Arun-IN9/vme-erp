-- 1. Subcontractor Master Table
CREATE TABLE IF NOT EXISTS public.subcontractor_master (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  company_name TEXT NOT NULL,
  contractor_name TEXT,
  contact_person TEXT,
  mobile TEXT,
  alternate_mobile TEXT,
  email TEXT,
  address TEXT,
  city TEXT,
  state TEXT,
  pincode TEXT,
  status TEXT DEFAULT 'Active',
  gst TEXT,
  pan TEXT,
  msme TEXT,
  labour_license TEXT,
  license_expiry DATE,
  contract_no TEXT,
  contract_start DATE,
  contract_end DATE,
  contract_type TEXT,
  billing_method TEXT,
  payment_terms TEXT,
  currency TEXT DEFAULT 'INR',
  work_scope JSONB,
  total_labour INTEGER DEFAULT 0,
  skilled_labour INTEGER DEFAULT 0,
  semi_skilled_labour INTEGER DEFAULT 0,
  helpers INTEGER DEFAULT 0,
  labour_availability BOOLEAN DEFAULT true,
  bank_name TEXT,
  account_holder TEXT,
  account_number TEXT,
  ifsc TEXT,
  branch_name TEXT,
  upi_id TEXT,
  default_labour_rate NUMERIC DEFAULT 0,
  tds_applicable BOOLEAN DEFAULT true,
  gst_applicable BOOLEAN DEFAULT true,
  bonus_percent NUMERIC DEFAULT 0,
  penalty_percent NUMERIC DEFAULT 0,
  remarks TEXT,
  
  -- Rate cards for billing
  concrete_rate_per_m3 NUMERIC DEFAULT 0,
  steel_rate_per_kg NUMERIC DEFAULT 0,
  mould_rate_per_sqm NUMERIC DEFAULT 0,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Daily Progress Reports (DPR) / Activity Logs
CREATE TABLE IF NOT EXISTS public.daily_progress_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_code TEXT NOT NULL,
  element_id TEXT NOT NULL, -- references mark in project_elements
  activity_type TEXT NOT NULL, -- 'Mould_Prep', 'Steel_Tied', 'Casted'
  subcontractor_id UUID REFERENCES public.subcontractor_master(id) ON DELETE SET NULL,
  quantity NUMERIC NOT NULL DEFAULT 1,
  unit TEXT NOT NULL, -- 'm3', 'kg', 'nos'
  work_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT DEFAULT 'Approved',
  logged_by TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- RLS for subcontractor_master
ALTER TABLE public.subcontractor_master ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated manage subcontractor_master" ON public.subcontractor_master;
CREATE POLICY "Authenticated manage subcontractor_master" ON public.subcontractor_master FOR ALL TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

-- RLS for daily_progress_reports
ALTER TABLE public.daily_progress_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated manage daily_progress_reports" ON public.daily_progress_reports;
CREATE POLICY "Authenticated manage daily_progress_reports" ON public.daily_progress_reports FOR ALL TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
