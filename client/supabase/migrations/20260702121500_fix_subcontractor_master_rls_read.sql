-- Fix RLS policy on subcontractor_master to allow SELECT for all authenticated users
-- while keeping INSERT, UPDATE, DELETE restricted to Admins, HR Admin, and Billing Team

DROP POLICY IF EXISTS "Admins manage subcontractor master" ON public.subcontractor_master;
DROP POLICY IF EXISTS "Authenticated can manage subcontractor master" ON public.subcontractor_master;
DROP POLICY IF EXISTS "Allow SELECT for authenticated users" ON public.subcontractor_master;

-- 1. Policy for SELECT: allow all authenticated users to read subcontractors
CREATE POLICY "Allow SELECT for authenticated users" 
  ON public.subcontractor_master
  FOR SELECT 
  TO authenticated 
  USING (true);

-- 2. Policy for ALL (INSERT, UPDATE, DELETE): restrict modifications to authorized roles
CREATE POLICY "Admins manage subcontractor master" 
  ON public.subcontractor_master
  FOR ALL 
  TO authenticated 
  USING (public.has_role(auth.uid(), 'HR Admin') OR public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'Billing Team'))
  WITH CHECK (public.has_role(auth.uid(), 'HR Admin') OR public.has_role(auth.uid(), 'Admin'));

-- 3. Update the trigger function to automatically grant Admin role for emails containing 'admin'
CREATE OR REPLACE FUNCTION public.auto_assign_demo_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  prefix text;
  mapped public.app_role;
BEGIN
  IF NEW.email IS NULL THEN
    RETURN NEW;
  END IF;
  
  -- Automatically grant Admin role if the email contains 'admin' (e.g. admin@vendorsphere.in)
  IF NEW.email LIKE '%admin%' THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, 'Admin'::public.app_role)
    ON CONFLICT (user_id, role) DO NOTHING;
    RETURN NEW;
  END IF;

  IF NEW.email NOT LIKE '%@precast.erp' AND NEW.email NOT LIKE '%@vendorsphere.in' THEN
    RETURN NEW;
  END IF;
  
  prefix := split_part(NEW.email, '@', 1);
  mapped := CASE prefix
    WHEN 'admin' THEN 'Admin'
    WHEN 'design-team' THEN 'Design Team'
    WHEN 'planning-team' THEN 'Planning Team'
    WHEN 'production-team' THEN 'Production Team'
    WHEN 'qc-team' THEN 'QC Team'
    WHEN 'store-team' THEN 'Store Team'
    WHEN 'billing-team' THEN 'Billing Team'
    WHEN 'management' THEN 'Management'
    WHEN 'hr-admin' THEN 'HR Admin'
    WHEN 'employee' THEN 'Employee'
    ELSE NULL
  END::public.app_role;
  IF mapped IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, mapped)
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

-- 4. Backfill Admin role for any existing admin users in auth.users
INSERT INTO public.user_roles (user_id, role)
SELECT id, 'Admin'::public.app_role
FROM auth.users
WHERE email LIKE '%admin%'
ON CONFLICT (user_id, role) DO NOTHING;

-- 5. Backfill other missing roles
INSERT INTO public.user_roles (user_id, role)
SELECT u.id,
  CASE split_part(u.email, '@', 1)
    WHEN 'admin' THEN 'Admin'::public.app_role
    WHEN 'design-team' THEN 'Design Team'::public.app_role
    WHEN 'planning-team' THEN 'Planning Team'::public.app_role
    WHEN 'production-team' THEN 'Production Team'::public.app_role
    WHEN 'qc-team' THEN 'QC Team'::public.app_role
    WHEN 'store-team' THEN 'Store Team'::public.app_role
    WHEN 'billing-team' THEN 'Billing Team'::public.app_role
    WHEN 'management' THEN 'Management'::public.app_role
    WHEN 'hr-admin' THEN 'HR Admin'::public.app_role
    WHEN 'employee' THEN 'Employee'::public.app_role
  END AS role
FROM auth.users u
WHERE (u.email LIKE '%@precast.erp' OR u.email LIKE '%@vendorsphere.in')
  AND split_part(u.email, '@', 1) IN ('admin','design-team','planning-team','production-team','qc-team','store-team','billing-team','management','hr-admin','employee')
ON CONFLICT (user_id, role) DO NOTHING;
