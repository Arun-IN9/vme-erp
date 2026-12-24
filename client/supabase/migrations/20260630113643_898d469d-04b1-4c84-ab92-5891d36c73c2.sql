
-- hr_employees: restrict to Admin / HR Admin
DROP POLICY IF EXISTS "auth manage hr_employees" ON public.hr_employees;
CREATE POLICY "hr admin manage employees" ON public.hr_employees FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'HR Admin'))
  WITH CHECK (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'HR Admin'));
-- Allow employees to read their own row (linked via user_id)
CREATE POLICY "employee read own profile" ON public.hr_employees FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- hr_payroll_runs: read-all authenticated, write Admin/HR Admin only
DROP POLICY IF EXISTS "auth manage hr_payroll_runs" ON public.hr_payroll_runs;
CREATE POLICY "auth read payroll runs" ON public.hr_payroll_runs FOR SELECT
  TO authenticated USING (true);
CREATE POLICY "hr admin write payroll runs" ON public.hr_payroll_runs FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'HR Admin'));
CREATE POLICY "hr admin update payroll runs" ON public.hr_payroll_runs FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'HR Admin'))
  WITH CHECK (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'HR Admin'));
CREATE POLICY "hr admin delete payroll runs" ON public.hr_payroll_runs FOR DELETE
  TO authenticated
  USING (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'HR Admin'));

-- hr_payslips: own-row read for employee, full access for Admin/HR Admin
DROP POLICY IF EXISTS "auth manage hr_payslips" ON public.hr_payslips;
CREATE POLICY "hr admin manage payslips" ON public.hr_payslips FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'HR Admin'))
  WITH CHECK (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'HR Admin'));
CREATE POLICY "employee read own payslip" ON public.hr_payslips FOR SELECT
  TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.hr_employees e
    WHERE e.id = hr_payslips.employee_id AND e.user_id = auth.uid()
  ));
