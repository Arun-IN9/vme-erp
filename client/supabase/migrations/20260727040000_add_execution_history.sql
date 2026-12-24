-- Add execution_history to project_rate_analysis
ALTER TABLE public.project_rate_analysis
ADD COLUMN IF NOT EXISTS execution_history JSONB DEFAULT '[]'::jsonb;
