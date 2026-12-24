CREATE TABLE public.project_master (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    project_code TEXT UNIQUE NOT NULL,
    project_name TEXT NOT NULL,
    factory_costcentre TEXT,
    site_costcentre TEXT,
    status TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);
