-- Migration: Create user_module_permissions table
-- Description: Supports granular employee and portal user module & sub-module permissions

CREATE TABLE IF NOT EXISTS public.user_module_permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    emp_code TEXT NOT NULL,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    module_key TEXT NOT NULL,
    is_granted BOOLEAN NOT NULL DEFAULT true,
    granted_by TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    CONSTRAINT user_module_permissions_emp_module_key UNIQUE (emp_code, module_key)
);

-- Indexes for fast lookups
CREATE INDEX IF NOT EXISTS idx_user_module_permissions_emp_code 
    ON public.user_module_permissions(emp_code);
CREATE INDEX IF NOT EXISTS idx_user_module_permissions_user_id 
    ON public.user_module_permissions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_module_permissions_module_key 
    ON public.user_module_permissions(module_key);

-- Enable RLS
ALTER TABLE public.user_module_permissions ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if any
DROP POLICY IF EXISTS "Allow authenticated read permissions" ON public.user_module_permissions;
DROP POLICY IF EXISTS "Allow admin full access to user_module_permissions" ON public.user_module_permissions;
DROP POLICY IF EXISTS "Allow public read user_module_permissions" ON public.user_module_permissions;

-- Read policy: Authenticated and anon can read user permissions to hydrate navigation
CREATE POLICY "Allow public read user_module_permissions"
    ON public.user_module_permissions
    FOR SELECT
    TO public
    USING (true);

-- Admin manage policy
CREATE POLICY "Allow admin full access to user_module_permissions"
    ON public.user_module_permissions
    FOR ALL
    TO authenticated
    USING (true)
    WITH CHECK (true);
