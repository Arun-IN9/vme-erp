-- Create Project Rate Analysis Table
CREATE TABLE public.project_rate_analysis (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID REFERENCES public.project_master(id) ON DELETE CASCADE,
    element_name TEXT NOT NULL,
    grade TEXT,
    rebar_density NUMERIC DEFAULT 0,
    strands_density NUMERIC DEFAULT 0,
    concrete NUMERIC DEFAULT 0,
    steel NUMERIC DEFAULT 0,
    strands NUMERIC DEFAULT 0,
    labour NUMERIC DEFAULT 0,
    hcs_labour NUMERIC DEFAULT 0,
    consumables NUMERIC DEFAULT 0,
    plant_machinery NUMERIC DEFAULT 0,
    hcs_machinery NUMERIC DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(project_id, element_name)
);

-- Enable RLS
ALTER TABLE public.project_rate_analysis ENABLE ROW LEVEL SECURITY;

-- Allow authenticated reads and writes
CREATE POLICY "Allow authenticated read project_rate_analysis" ON public.project_rate_analysis FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated write project_rate_analysis" ON public.project_rate_analysis FOR ALL TO authenticated USING (true);
