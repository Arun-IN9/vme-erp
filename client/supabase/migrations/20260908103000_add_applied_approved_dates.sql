-- Migration: Ensure Applied Date (created_at) and Approved Date (approved_at) exist on all approval tables

-- 1. hr_leave_requests
ALTER TABLE public.hr_leave_requests 
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMP WITH TIME ZONE;

-- 2. hr_permission_requests
ALTER TABLE public.hr_permission_requests 
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMP WITH TIME ZONE;

-- 3. hr_od_requests
ALTER TABLE public.hr_od_requests 
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMP WITH TIME ZONE;

-- 4. hr_missing_punch_requests
ALTER TABLE public.hr_missing_punch_requests 
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMP WITH TIME ZONE;

-- Backfill approved_at for already approved requests if null
UPDATE public.hr_leave_requests SET approved_at = updated_at WHERE status IN ('approved', 'rejected') AND approved_at IS NULL;
UPDATE public.hr_permission_requests SET approved_at = updated_at WHERE status IN ('approved', 'rejected') AND approved_at IS NULL;
UPDATE public.hr_od_requests SET approved_at = updated_at WHERE status IN ('approved', 'rejected') AND approved_at IS NULL;
UPDATE public.hr_missing_punch_requests SET approved_at = updated_at WHERE status IN ('approved', 'rejected') AND approved_at IS NULL;
