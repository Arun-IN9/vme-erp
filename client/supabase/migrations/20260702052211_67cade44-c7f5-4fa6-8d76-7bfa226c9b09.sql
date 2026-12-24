DROP POLICY IF EXISTS "HR admins manage attendance logs" ON public.hr_attendance_logs;
DROP POLICY IF EXISTS "HR admins manage HR document metadata" ON public.hr_documents;
DROP POLICY IF EXISTS "HR admins manage emergency contacts" ON public.hr_employee_emergency_contacts;
DROP POLICY IF EXISTS "hr admin manage employees" ON public.hr_employees;
DROP POLICY IF EXISTS "hr admin delete payroll runs" ON public.hr_payroll_runs;
DROP POLICY IF EXISTS "hr admin update payroll runs" ON public.hr_payroll_runs;
DROP POLICY IF EXISTS "hr admin write payroll runs" ON public.hr_payroll_runs;
DROP POLICY IF EXISTS "hr admin manage payslips" ON public.hr_payslips;
DROP POLICY IF EXISTS "Employees read own HR document files" ON storage.objects;
DROP POLICY IF EXISTS "HR admins upload HR document files" ON storage.objects;
DROP POLICY IF EXISTS "HR admins update HR document files" ON storage.objects;
DROP POLICY IF EXISTS "HR admins delete HR document files" ON storage.objects;

CREATE POLICY "HR admins manage attendance logs"
ON public.hr_attendance_logs
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('Admin'::public.app_role, 'HR Admin'::public.app_role)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('Admin'::public.app_role, 'HR Admin'::public.app_role)
  )
);

CREATE POLICY "HR admins manage HR document metadata"
ON public.hr_documents
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('Admin'::public.app_role, 'HR Admin'::public.app_role)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('Admin'::public.app_role, 'HR Admin'::public.app_role)
  )
);

CREATE POLICY "HR admins manage emergency contacts"
ON public.hr_employee_emergency_contacts
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('Admin'::public.app_role, 'HR Admin'::public.app_role)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('Admin'::public.app_role, 'HR Admin'::public.app_role)
  )
);

CREATE POLICY "hr admin manage employees"
ON public.hr_employees
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('Admin'::public.app_role, 'HR Admin'::public.app_role)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('Admin'::public.app_role, 'HR Admin'::public.app_role)
  )
);

CREATE POLICY "hr admin write payroll runs"
ON public.hr_payroll_runs
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('Admin'::public.app_role, 'HR Admin'::public.app_role)
  )
);

CREATE POLICY "hr admin update payroll runs"
ON public.hr_payroll_runs
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('Admin'::public.app_role, 'HR Admin'::public.app_role)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('Admin'::public.app_role, 'HR Admin'::public.app_role)
  )
);

CREATE POLICY "hr admin delete payroll runs"
ON public.hr_payroll_runs
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('Admin'::public.app_role, 'HR Admin'::public.app_role)
  )
);

CREATE POLICY "hr admin manage payslips"
ON public.hr_payslips
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('Admin'::public.app_role, 'HR Admin'::public.app_role)
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('Admin'::public.app_role, 'HR Admin'::public.app_role)
  )
);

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
        OR EXISTS (
          SELECT 1 FROM public.user_roles ur
          WHERE ur.user_id = auth.uid()
            AND ur.role IN ('Admin'::public.app_role, 'HR Admin'::public.app_role)
        )
      )
  )
);

CREATE POLICY "HR admins upload HR document files"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'hr-documents'
  AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('Admin'::public.app_role, 'HR Admin'::public.app_role)
  )
);

CREATE POLICY "HR admins update HR document files"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'hr-documents'
  AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('Admin'::public.app_role, 'HR Admin'::public.app_role)
  )
)
WITH CHECK (
  bucket_id = 'hr-documents'
  AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('Admin'::public.app_role, 'HR Admin'::public.app_role)
  )
);

CREATE POLICY "HR admins delete HR document files"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'hr-documents'
  AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('Admin'::public.app_role, 'HR Admin'::public.app_role)
  )
);