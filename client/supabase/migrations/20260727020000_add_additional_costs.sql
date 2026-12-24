-- Add additional_costs JSONB array to project_rate_analysis
ALTER TABLE public.project_rate_analysis 
ADD COLUMN additional_costs JSONB DEFAULT '[]'::jsonb;
