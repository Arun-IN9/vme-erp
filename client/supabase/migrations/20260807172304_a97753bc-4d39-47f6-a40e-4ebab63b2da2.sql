ALTER TABLE public.designations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_bank_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_code ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_loan_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_salary_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_daily_inward_log ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.designations TO authenticated;
GRANT ALL ON public.designations TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.employee_bank_details TO authenticated;
GRANT ALL ON public.employee_bank_details TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.employee_code TO authenticated;
GRANT ALL ON public.employee_code TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.employee_loan_history TO authenticated;
GRANT ALL ON public.employee_loan_history TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.employee_salary_details TO authenticated;
GRANT ALL ON public.employee_salary_details TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ledger_accounts TO authenticated;
GRANT ALL ON public.ledger_accounts TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.site_daily_inward_log TO authenticated;
GRANT ALL ON public.site_daily_inward_log TO service_role;

CREATE POLICY "Authenticated users can view designations" ON public.designations FOR SELECT TO authenticated USING (true);
CREATE POLICY "HR admins manage designations" ON public.designations FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'HR Admin')) WITH CHECK (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'HR Admin'));

CREATE POLICY "Employees view own bank details" ON public.employee_bank_details FOR SELECT TO authenticated USING (lower(emp_code) = lower(split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1)) OR public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'HR Admin'));
CREATE POLICY "HR admins manage bank details" ON public.employee_bank_details FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'HR Admin')) WITH CHECK (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'HR Admin'));

CREATE POLICY "Employees view own employee code" ON public.employee_code FOR SELECT TO authenticated USING (lower(emp_code) = lower(split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1)) OR public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'HR Admin'));
CREATE POLICY "HR admins manage employee codes" ON public.employee_code FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'HR Admin')) WITH CHECK (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'HR Admin'));

CREATE POLICY "Employees view own loans" ON public.employee_loan_history FOR SELECT TO authenticated USING (lower(emp_code) = lower(split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1)) OR public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'HR Admin'));
CREATE POLICY "HR admins manage loans" ON public.employee_loan_history FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'HR Admin')) WITH CHECK (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'HR Admin'));

CREATE POLICY "Employees view own salary" ON public.employee_salary_details FOR SELECT TO authenticated USING (lower(emp_code) = lower(split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1)) OR public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'HR Admin'));
CREATE POLICY "HR admins manage salary" ON public.employee_salary_details FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'HR Admin')) WITH CHECK (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'HR Admin'));

CREATE POLICY "Finance roles view ledger accounts" ON public.ledger_accounts FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'Finance') OR public.has_role(auth.uid(), 'Accounts') OR public.has_role(auth.uid(), 'Management'));
CREATE POLICY "Finance roles manage ledger accounts" ON public.ledger_accounts FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'Finance') OR public.has_role(auth.uid(), 'Accounts')) WITH CHECK (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'Finance') OR public.has_role(auth.uid(), 'Accounts'));

CREATE POLICY "Site roles view inward logs" ON public.site_daily_inward_log FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'Site Engineer') OR public.has_role(auth.uid(), 'Store Team') OR public.has_role(auth.uid(), 'Management'));
CREATE POLICY "Site roles manage inward logs" ON public.site_daily_inward_log FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'Site Engineer') OR public.has_role(auth.uid(), 'Store Team')) WITH CHECK (public.has_role(auth.uid(), 'Admin') OR public.has_role(auth.uid(), 'Site Engineer') OR public.has_role(auth.uid(), 'Store Team'));

ALTER VIEW public.view_site_daily_cash_book SET (security_invoker = true);
ALTER VIEW public.view_site_daily_reports SET (security_invoker = true);