-- Create Tender Analysis Table
CREATE TABLE public.tender_analysis (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID REFERENCES public.project_master(id) ON DELETE CASCADE,
    element_type TEXT NOT NULL,
    estimated_qty NUMERIC NOT NULL DEFAULT 0,
    production_est_rate NUMERIC NOT NULL DEFAULT 0,
    transport_est_rate NUMERIC NOT NULL DEFAULT 0,
    erection_est_rate NUMERIC NOT NULL DEFAULT 0,
    quoted_billing_amount NUMERIC NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(project_id, element_type)
);

-- Create Element Actuals Log Table
CREATE TABLE public.element_actuals_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID REFERENCES public.project_master(id) ON DELETE CASCADE,
    element_id TEXT NOT NULL,
    element_type TEXT NOT NULL,
    actual_concrete_vol NUMERIC DEFAULT 0,
    actual_steel_wt NUMERIC DEFAULT 0,
    actual_production_cost NUMERIC DEFAULT 0,
    actual_transport_cost NUMERIC DEFAULT 0,
    actual_erection_cost NUMERIC DEFAULT 0,
    date_completed DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(project_id, element_id)
);

-- Enable RLS
ALTER TABLE public.tender_analysis ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.element_actuals_log ENABLE ROW LEVEL SECURITY;

-- Allow authenticated reads and writes
CREATE POLICY "Allow authenticated read tender_analysis" ON public.tender_analysis FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated write tender_analysis" ON public.tender_analysis FOR ALL TO authenticated USING (true);

CREATE POLICY "Allow authenticated read element_actuals_log" ON public.element_actuals_log FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated write element_actuals_log" ON public.element_actuals_log FOR ALL TO authenticated USING (true);
