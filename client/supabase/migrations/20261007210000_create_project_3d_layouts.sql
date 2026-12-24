-- ============================================================================
-- Migration: Create project_3d_layouts table
-- Purpose: Persistent cloud database storage for 3D model layouts generated
--          in the Precast Configurator and linked to Project Master.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.project_3d_layouts (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    project_code TEXT NOT NULL UNIQUE,
    project_name TEXT,
    product_key TEXT,
    product_name TEXT,
    boxes JSONB NOT NULL DEFAULT '[]'::jsonb,
    rods JSONB DEFAULT '[]'::jsonb,
    inputs JSONB DEFAULT '{}'::jsonb,
    elements_count INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Index for high-performance lookup in Status Tracker
CREATE INDEX IF NOT EXISTS idx_project_3d_layouts_code ON public.project_3d_layouts (project_code);
CREATE INDEX IF NOT EXISTS idx_project_3d_layouts_name ON public.project_3d_layouts (project_name);

-- Enable Row Level Security (RLS)
ALTER TABLE public.project_3d_layouts ENABLE ROW LEVEL SECURITY;

-- Allow full access for authenticated and anonymous users
CREATE POLICY "Allow all operations on project_3d_layouts"
ON public.project_3d_layouts
FOR ALL
TO authenticated, anon
USING (true)
WITH CHECK (true);
