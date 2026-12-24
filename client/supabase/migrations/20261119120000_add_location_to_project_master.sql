-- Migration: Add location column to project_master for physical yard/plant assignment
-- Connects projects to public.locations for inventory casting deductions and stock outwards

ALTER TABLE public.project_master 
ADD COLUMN IF NOT EXISTS location TEXT;

CREATE INDEX IF NOT EXISTS idx_project_master_location ON public.project_master(location);

COMMENT ON COLUMN public.project_master.location IS 'Plant or Storage Location from public.locations for inventory stock operations';
