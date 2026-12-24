CREATE TABLE public.project_elements (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    project_code TEXT NOT NULL,
    mark TEXT NOT NULL, -- This stores the Element ID
    type TEXT,
    floor TEXT,
    status TEXT DEFAULT 'Planned',
    wo TEXT,
    sub_type TEXT,
    element_group TEXT, -- Using 'element_group' since 'group' is a SQL reserved keyword
    type_val TEXT,
    zone TEXT,
    elevation TEXT,
    direction TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Index to quickly query elements for a project
CREATE INDEX idx_project_elements_project_code ON public.project_elements(project_code);
