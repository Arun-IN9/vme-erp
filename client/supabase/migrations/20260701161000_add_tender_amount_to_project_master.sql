-- Add tender_amount column to project_master table
ALTER TABLE public.project_master ADD COLUMN IF NOT EXISTS tender_amount NUMERIC NOT NULL DEFAULT 0;
