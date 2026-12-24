-- Add margin columns to project_rate_analysis
ALTER TABLE public.project_rate_analysis 
ADD COLUMN margin NUMERIC DEFAULT 0,
ADD COLUMN margin_revised NUMERIC DEFAULT 0;
