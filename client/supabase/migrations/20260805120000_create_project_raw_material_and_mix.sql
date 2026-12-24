-- Migration for Project Raw Material Rates & Design Mix Matrix per Project

CREATE TABLE IF NOT EXISTS public.project_raw_material_rates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_code TEXT NOT NULL,
    item TEXT NOT NULL,
    unit TEXT NOT NULL,
    rate NUMERIC DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(project_code, item)
);

CREATE TABLE IF NOT EXISTS public.project_design_mix_proportions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_code TEXT NOT NULL,
    item TEXT NOT NULL,
    unit TEXT NOT NULL,
    m30 NUMERIC DEFAULT 0,
    m40 NUMERIC DEFAULT 0,
    m50 NUMERIC DEFAULT 0,
    m50_hcs NUMERIC DEFAULT 0,
    m60 NUMERIC DEFAULT 0,
    m80 NUMERIC DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(project_code, item)
);

-- Enable Row Level Security
ALTER TABLE public.project_raw_material_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_design_mix_proportions ENABLE ROW LEVEL SECURITY;

-- Create policies for read and write access
CREATE POLICY "Allow authenticated read project_raw_material_rates" ON public.project_raw_material_rates FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated write project_raw_material_rates" ON public.project_raw_material_rates FOR ALL TO authenticated USING (true);

CREATE POLICY "Allow authenticated read project_design_mix_proportions" ON public.project_design_mix_proportions FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated write project_design_mix_proportions" ON public.project_design_mix_proportions FOR ALL TO authenticated USING (true);
