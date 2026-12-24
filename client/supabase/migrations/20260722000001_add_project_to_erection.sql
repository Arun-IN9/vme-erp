ALTER TABLE public.erection_entries 
ADD COLUMN IF NOT EXISTS project_code TEXT;

-- Create an index to speed up filtering by project_code
CREATE INDEX IF NOT EXISTS idx_erection_entries_project_code ON public.erection_entries(project_code);
