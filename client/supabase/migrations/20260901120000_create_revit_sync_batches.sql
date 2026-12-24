-- Migration: Create revit_sync_batches table for staged Revit BIM element sync & review
CREATE TABLE IF NOT EXISTS public.revit_sync_batches (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    model_name TEXT NOT NULL,
    designer_name TEXT,
    revit_version TEXT,
    revision TEXT DEFAULT 'R1',
    total_elements INT DEFAULT 0,
    total_volume_m3 NUMERIC DEFAULT 0,
    total_weight_ton NUMERIC DEFAULT 0,
    status TEXT DEFAULT 'Pending Review', -- 'Pending Review' | 'Approved' | 'Rejected'
    target_project_code TEXT,
    element_payload JSONB NOT NULL,
    approved_by TEXT,
    approved_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable RLS
ALTER TABLE public.revit_sync_batches ENABLE ROW LEVEL SECURITY;

-- Policies for authenticated and anon users
CREATE POLICY "Allow read access to revit_sync_batches"
    ON public.revit_sync_batches FOR SELECT
    USING (true);

CREATE POLICY "Allow insert access to revit_sync_batches"
    ON public.revit_sync_batches FOR INSERT
    WITH CHECK (true);

CREATE POLICY "Allow update access to revit_sync_batches"
    ON public.revit_sync_batches FOR UPDATE
    USING (true);

-- Indices for rapid querying and filtering
CREATE INDEX IF NOT EXISTS idx_revit_sync_batches_status ON public.revit_sync_batches(status);
CREATE INDEX IF NOT EXISTS idx_revit_sync_batches_created_at ON public.revit_sync_batches(created_at DESC);
