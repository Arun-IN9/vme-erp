
-- Restrict sensitive HR/subcontractor tables to admin roles (+ self-read for salary).

-- hr_salary_structures
DROP POLICY IF EXISTS "auth manage hr_salary" ON public.hr_salary_structures;
CREATE POLICY "HR admins manage hr_salary" ON public.hr_salary_structures
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'HR Admin') OR public.has_role(auth.uid(), 'Admin'))
  WITH CHECK (public.has_role(auth.uid(), 'HR Admin') OR public.has_role(auth.uid(), 'Admin'));
CREATE POLICY "Employees can view own salary" ON public.hr_salary_structures
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.hr_employees e WHERE e.id = hr_salary_structures.employee_id AND e.user_id = auth.uid()));

-- hr_sub_contractor_workers
DROP POLICY IF EXISTS "auth manage hr_workers" ON public.hr_sub_contractor_workers;
CREATE POLICY "HR admins manage hr_workers" ON public.hr_sub_contractor_workers
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'HR Admin') OR public.has_role(auth.uid(), 'Admin'))
  WITH CHECK (public.has_role(auth.uid(), 'HR Admin') OR public.has_role(auth.uid(), 'Admin'));

-- subcontractor_master
DROP POLICY IF EXISTS "Authenticated can manage subcontractor master" ON public.subcontractor_master;
CREATE POLICY "Admins manage subcontractor master" ON public.subcontractor_master
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'HR Admin') OR public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'Billing Team'))
  WITH CHECK (public.has_role(auth.uid(), 'HR Admin') OR public.has_role(auth.uid(), 'Admin'));
