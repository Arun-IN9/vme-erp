-- Remove open public policies from sensitive HR employee/personnel tables
DROP POLICY IF EXISTS "Enable read access for all users" ON public.hr_employees;
DROP POLICY IF EXISTS "Enable insert access for all users" ON public.hr_employees;
DROP POLICY IF EXISTS "Enable update access for all users" ON public.hr_employees;
DROP POLICY IF EXISTS "Enable delete access for all users" ON public.hr_employees;

DROP POLICY IF EXISTS "Enable read access for all users" ON public.hr_employee_documents;
DROP POLICY IF EXISTS "Enable insert access for all users" ON public.hr_employee_documents;
DROP POLICY IF EXISTS "Enable update access for all users" ON public.hr_employee_documents;
DROP POLICY IF EXISTS "Enable delete access for all users" ON public.hr_employee_documents;

-- Ensure sensitive HR tables are reachable only through authenticated, policy-scoped access
REVOKE ALL ON public.hr_employees FROM anon;
REVOKE ALL ON public.hr_employee_documents FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_employees TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_employee_documents TO authenticated;
GRANT ALL ON public.hr_employees TO service_role;
GRANT ALL ON public.hr_employee_documents TO service_role;

-- Scoped employee document metadata policies
CREATE POLICY "HR admins manage employee document metadata"
ON public.hr_employee_documents
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role = ANY (ARRAY['Admin'::public.app_role, 'HR Admin'::public.app_role])
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role = ANY (ARRAY['Admin'::public.app_role, 'HR Admin'::public.app_role])
  )
);

CREATE POLICY "Employees read own employee document metadata"
ON public.hr_employee_documents
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.hr_employees e
    WHERE e.id = hr_employee_documents.employee_id
      AND e.user_id = auth.uid()
  )
);

-- Replace broad storage access for payslips and employee photos
DROP POLICY IF EXISTS "Authenticated can read payslips and employee photos" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated can upload payslips and employee photos" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated can update payslips and employee photos" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated can delete payslips and employee photos" ON storage.objects;

-- HR/Admin can manage employee photo files
CREATE POLICY "HR admins manage employee photos"
ON storage.objects
FOR ALL
TO authenticated
USING (
  bucket_id = 'employee-photos'
  AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role = ANY (ARRAY['Admin'::public.app_role, 'HR Admin'::public.app_role])
  )
)
WITH CHECK (
  bucket_id = 'employee-photos'
  AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role = ANY (ARRAY['Admin'::public.app_role, 'HR Admin'::public.app_role])
  )
);

-- Employees can read their own photo when stored under their employee id, or when hr_employees.photo_url stores the object name
CREATE POLICY "Employees read own employee photo"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'employee-photos'
  AND EXISTS (
    SELECT 1 FROM public.hr_employees e
    WHERE e.user_id = auth.uid()
      AND (
        e.id::text = (storage.foldername(name))[1]
        OR e.photo_url = name
        OR e.photo_url LIKE ('%' || name)
      )
  )
);

-- Employees can upload/update/delete only their own photo path; HR/Admin policy above handles HR uploads
CREATE POLICY "Employees upload own employee photo"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'employee-photos'
  AND EXISTS (
    SELECT 1 FROM public.hr_employees e
    WHERE e.user_id = auth.uid()
      AND e.id::text = (storage.foldername(name))[1]
  )
);

CREATE POLICY "Employees update own employee photo"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'employee-photos'
  AND EXISTS (
    SELECT 1 FROM public.hr_employees e
    WHERE e.user_id = auth.uid()
      AND e.id::text = (storage.foldername(name))[1]
  )
)
WITH CHECK (
  bucket_id = 'employee-photos'
  AND EXISTS (
    SELECT 1 FROM public.hr_employees e
    WHERE e.user_id = auth.uid()
      AND e.id::text = (storage.foldername(name))[1]
  )
);

CREATE POLICY "Employees delete own employee photo"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'employee-photos'
  AND EXISTS (
    SELECT 1 FROM public.hr_employees e
    WHERE e.user_id = auth.uid()
      AND e.id::text = (storage.foldername(name))[1]
  )
);

-- HR/Admin can manage all payslip files
CREATE POLICY "HR admins manage payslip files"
ON storage.objects
FOR ALL
TO authenticated
USING (
  bucket_id = 'payslips'
  AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role = ANY (ARRAY['Admin'::public.app_role, 'HR Admin'::public.app_role])
  )
)
WITH CHECK (
  bucket_id = 'payslips'
  AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role = ANY (ARRAY['Admin'::public.app_role, 'HR Admin'::public.app_role])
  )
);

-- Employees can read only their own payslip files, linked either by hr_payslips.pdf_path or by first folder = employee id
CREATE POLICY "Employees read own payslip files"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'payslips'
  AND EXISTS (
    SELECT 1
    FROM public.hr_payslips ps
    JOIN public.hr_employees e ON e.id = ps.employee_id
    WHERE e.user_id = auth.uid()
      AND (
        ps.pdf_path = name
        OR ps.employee_id::text = (storage.foldername(name))[1]
      )
  )
);

-- Employees may upload/update/delete only their own payslip path if self-service export stores a copy
CREATE POLICY "Employees upload own payslip files"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'payslips'
  AND EXISTS (
    SELECT 1 FROM public.hr_employees e
    WHERE e.user_id = auth.uid()
      AND e.id::text = (storage.foldername(name))[1]
  )
);

CREATE POLICY "Employees update own payslip files"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'payslips'
  AND EXISTS (
    SELECT 1 FROM public.hr_employees e
    WHERE e.user_id = auth.uid()
      AND e.id::text = (storage.foldername(name))[1]
  )
)
WITH CHECK (
  bucket_id = 'payslips'
  AND EXISTS (
    SELECT 1 FROM public.hr_employees e
    WHERE e.user_id = auth.uid()
      AND e.id::text = (storage.foldername(name))[1]
  )
);

CREATE POLICY "Employees delete own payslip files"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'payslips'
  AND EXISTS (
    SELECT 1 FROM public.hr_employees e
    WHERE e.user_id = auth.uid()
      AND e.id::text = (storage.foldername(name))[1]
  )
);