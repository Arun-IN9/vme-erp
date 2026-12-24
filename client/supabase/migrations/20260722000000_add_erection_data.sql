CREATE TABLE IF NOT EXISTS public.erection_entries (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    date DATE NOT NULL,
    floor TEXT NOT NULL,
    zone TEXT,
    element_type TEXT NOT NULL,
    elements_erected INTEGER NOT NULL DEFAULT 0,
    equipment_used TEXT,
    crew_name TEXT,
    shift TEXT,
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.floor_planned_elements (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    floor TEXT NOT NULL UNIQUE,
    total_planned INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- RLS Policies (assuming standard authenticated access)
ALTER TABLE public.erection_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.floor_planned_elements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow full access to authenticated users on erection_entries"
ON public.erection_entries FOR ALL TO authenticated
USING (true) WITH CHECK (true);

CREATE POLICY "Allow full access to authenticated users on floor_planned_elements"
ON public.floor_planned_elements FOR ALL TO authenticated
USING (true) WITH CHECK (true);
