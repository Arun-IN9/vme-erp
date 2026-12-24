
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
  IF NEW.email IS NULL OR NEW.email NOT LIKE '%@precast.erp' THEN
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

REVOKE EXECUTE ON FUNCTION public.auto_assign_demo_role() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS auto_assign_demo_role_trg ON auth.users;
CREATE TRIGGER auto_assign_demo_role_trg
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.auto_assign_demo_role();

-- Backfill missing demo roles
INSERT INTO public.user_roles (user_id, role)
SELECT u.id,
  CASE split_part(u.email, '@', 1)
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
  END::public.app_role AS role
FROM auth.users u
WHERE u.email LIKE '%@precast.erp'
  AND split_part(u.email, '@', 1) IN ('admin','design-team','planning-team','production-team','qc-team','store-team','billing-team','management','hr-admin','employee')
ON CONFLICT (user_id, role) DO NOTHING;
