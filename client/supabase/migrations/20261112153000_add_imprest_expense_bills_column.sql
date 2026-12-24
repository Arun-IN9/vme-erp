-- Migration: Add expense_bills and project tracking columns to accounts_imprest
ALTER TABLE public.accounts_imprest 
ADD COLUMN IF NOT EXISTS expense_bills JSONB DEFAULT '[]'::jsonb,
ADD COLUMN IF NOT EXISTS project_id TEXT,
ADD COLUMN IF NOT EXISTS project_code TEXT,
ADD COLUMN IF NOT EXISTS project_name TEXT;

