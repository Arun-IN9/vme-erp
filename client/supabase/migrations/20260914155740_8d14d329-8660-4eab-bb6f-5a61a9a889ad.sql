
-- Sales demo login role mapping
CREATE OR REPLACE FUNCTION public.auto_assign_demo_role()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  prefix text;
  mapped public.app_role;
BEGIN
  IF NEW.email IS NULL THEN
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
    WHEN 'site-engineer' THEN 'Site Engineer'
    WHEN 'accounts' THEN 'Accounts'
    WHEN 'sales' THEN 'Sales'
    ELSE NULL
  END::public.app_role;

  IF mapped IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, mapped)
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$function$;

-- 1. Employee data: remove public (unauthenticated) access
DROP POLICY IF EXISTS "Allow all access to blue_collar_employees" ON public.blue_collar_employees;
DROP POLICY IF EXISTS "Allow all access to vme_management" ON public.vme_management;
DROP POLICY IF EXISTS "Allow all access to vme_staff" ON public.vme_staff;
DROP POLICY IF EXISTS "Allow all access to subcontractor_labour" ON public.subcontractor_labour;

CREATE POLICY "Authenticated access blue_collar_employees" ON public.blue_collar_employees FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated access vme_management" ON public.vme_management FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated access vme_staff" ON public.vme_staff FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated access subcontractor_labour" ON public.subcontractor_labour FOR ALL TO authenticated USING (true) WITH CHECK (true);

REVOKE ALL ON public.blue_collar_employees FROM anon;
REVOKE ALL ON public.vme_management FROM anon;
REVOKE ALL ON public.vme_staff FROM anon;
REVOKE ALL ON public.subcontractor_labour FROM anon;

-- 2. project_elements: remove public write policy
DROP POLICY IF EXISTS "Allow insert and update on project_elements" ON public.project_elements;
REVOKE ALL ON public.project_elements FROM anon;

-- 3. element-drawings storage: restrict writes to engineering roles
DROP POLICY IF EXISTS "Authenticated can upload element-drawings" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated can update element-drawings" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated can delete element-drawings" ON storage.objects;

CREATE POLICY "Engineering can upload element-drawings" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'element-drawings' AND (
    public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'Design Team')
    OR public.has_role(auth.uid(), 'Planning Team') OR public.has_role(auth.uid(), 'Production Team')
    OR public.has_role(auth.uid(), 'QC Team') OR public.has_role(auth.uid(), 'Management')
  )
);

CREATE POLICY "Engineering can update element-drawings" ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'element-drawings' AND (
    public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'Design Team')
    OR public.has_role(auth.uid(), 'Planning Team') OR public.has_role(auth.uid(), 'Production Team')
    OR public.has_role(auth.uid(), 'QC Team') OR public.has_role(auth.uid(), 'Management')
  )
)
WITH CHECK (
  bucket_id = 'element-drawings' AND (
    public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'Design Team')
    OR public.has_role(auth.uid(), 'Planning Team') OR public.has_role(auth.uid(), 'Production Team')
    OR public.has_role(auth.uid(), 'QC Team') OR public.has_role(auth.uid(), 'Management')
  )
);

CREATE POLICY "Engineering can delete element-drawings" ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'element-drawings' AND (
    public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'Design Team')
    OR public.has_role(auth.uid(), 'Planning Team') OR public.has_role(auth.uid(), 'Management')
  )
);
