DROP POLICY IF EXISTS "auth manage hr_attendance" ON public.hr_attendance_logs;
DROP POLICY IF EXISTS "auth manage hr_documents" ON public.hr_documents;
DROP POLICY IF EXISTS "auth manage hr_employee_emergency_contacts" ON public.hr_employee_emergency_contacts;

CREATE POLICY "Employees read own attendance logs"
ON public.hr_attendance_logs
FOR SELECT
TO authenticated
USING (
  employee_id IN (
    SELECT e.id FROM public.hr_employees e WHERE e.user_id = auth.uid()
  )
);

CREATE POLICY "HR admins manage attendance logs"
ON public.hr_attendance_logs
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'Admin'::public.app_role)
  OR public.has_role(auth.uid(), 'HR Admin'::public.app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'Admin'::public.app_role)
  OR public.has_role(auth.uid(), 'HR Admin'::public.app_role)
);

CREATE POLICY "Employees read own HR document metadata"
ON public.hr_documents
FOR SELECT
TO authenticated
USING (
  employee_id IN (
    SELECT e.id FROM public.hr_employees e WHERE e.user_id = auth.uid()
  )
  OR uploaded_by = auth.uid()
);

CREATE POLICY "HR admins manage HR document metadata"
ON public.hr_documents
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'Admin'::public.app_role)
  OR public.has_role(auth.uid(), 'HR Admin'::public.app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'Admin'::public.app_role)
  OR public.has_role(auth.uid(), 'HR Admin'::public.app_role)
);

CREATE POLICY "Employees read own emergency contacts"
ON public.hr_employee_emergency_contacts
FOR SELECT
TO authenticated
USING (
  employee_id IN (
    SELECT e.id FROM public.hr_employees e WHERE e.user_id = auth.uid()
  )
);

CREATE POLICY "HR admins manage emergency contacts"
ON public.hr_employee_emergency_contacts
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'Admin'::public.app_role)
  OR public.has_role(auth.uid(), 'HR Admin'::public.app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'Admin'::public.app_role)
  OR public.has_role(auth.uid(), 'HR Admin'::public.app_role)
);

DROP POLICY IF EXISTS "auth read hr buckets" ON storage.objects;
DROP POLICY IF EXISTS "auth update hr buckets" ON storage.objects;
DROP POLICY IF EXISTS "auth delete hr buckets" ON storage.objects;
DROP POLICY IF EXISTS "auth write hr buckets" ON storage.objects;

CREATE POLICY "Authenticated can read payslips and employee photos"
ON storage.objects
FOR SELECT
TO authenticated
USING (bucket_id = ANY (ARRAY['payslips'::text, 'employee-photos'::text]));

CREATE POLICY "Authenticated can upload payslips and employee photos"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (bucket_id = ANY (ARRAY['payslips'::text, 'employee-photos'::text]));

CREATE POLICY "Authenticated can update payslips and employee photos"
ON storage.objects
FOR UPDATE
TO authenticated
USING (bucket_id = ANY (ARRAY['payslips'::text, 'employee-photos'::text]))
WITH CHECK (bucket_id = ANY (ARRAY['payslips'::text, 'employee-photos'::text]));

CREATE POLICY "Authenticated can delete payslips and employee photos"
ON storage.objects
FOR DELETE
TO authenticated
USING (bucket_id = ANY (ARRAY['payslips'::text, 'employee-photos'::text]));

CREATE POLICY "Employees read own HR document files"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'hr-documents'
  AND EXISTS (
    SELECT 1
    FROM public.hr_documents d
    LEFT JOIN public.hr_employees e ON e.id = d.employee_id
    WHERE d.storage_path = storage.objects.name
      AND (
        d.uploaded_by = auth.uid()
        OR e.user_id = auth.uid()
        OR public.has_role(auth.uid(), 'Admin'::public.app_role)
        OR public.has_role(auth.uid(), 'HR Admin'::public.app_role)
      )
  )
);

CREATE POLICY "HR admins upload HR document files"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'hr-documents'
  AND (
    public.has_role(auth.uid(), 'Admin'::public.app_role)
    OR public.has_role(auth.uid(), 'HR Admin'::public.app_role)
  )
);

CREATE POLICY "HR admins update HR document files"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'hr-documents'
  AND (
    public.has_role(auth.uid(), 'Admin'::public.app_role)
    OR public.has_role(auth.uid(), 'HR Admin'::public.app_role)
  )
)
WITH CHECK (
  bucket_id = 'hr-documents'
  AND (
    public.has_role(auth.uid(), 'Admin'::public.app_role)
    OR public.has_role(auth.uid(), 'HR Admin'::public.app_role)
  )
);

CREATE POLICY "HR admins delete HR document files"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'hr-documents'
  AND (
    public.has_role(auth.uid(), 'Admin'::public.app_role)
    OR public.has_role(auth.uid(), 'HR Admin'::public.app_role)
  )
);