DROP POLICY IF EXISTS "auth manage hr_sub_contractors" ON public.hr_sub_contractors;
CREATE POLICY "HR roles manage hr_sub_contractors" ON public.hr_sub_contractors
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'Admin') OR public.has_role(auth.uid(),'Management') OR public.has_role(auth.uid(),'HR Admin'))
  WITH CHECK (public.has_role(auth.uid(),'Admin') OR public.has_role(auth.uid(),'Management') OR public.has_role(auth.uid(),'HR Admin'));
REVOKE ALL ON public.hr_sub_contractors FROM anon;

DROP POLICY IF EXISTS "Authenticated access cost_ledger_entries" ON public.cost_ledger_entries;
CREATE POLICY "Finance roles manage cost_ledger_entries" ON public.cost_ledger_entries
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'Admin') OR public.has_role(auth.uid(),'Accounts') OR public.has_role(auth.uid(),'Management'))
  WITH CHECK (public.has_role(auth.uid(),'Admin') OR public.has_role(auth.uid(),'Accounts') OR public.has_role(auth.uid(),'Management'));
REVOKE ALL ON public.cost_ledger_entries FROM anon;

CREATE OR REPLACE FUNCTION public.initialize_monthly_payroll(p_month integer, p_year integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE
  v_emp     RECORD;
  v_struct  RECORD;
  v_count   INT     := 0;
  v_gross   NUMERIC := 0;
  v_basic   NUMERIC := 0;
  v_hra     NUMERIC := 0;
  v_pf      NUMERIC := 0;
  v_net     NUMERIC := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'Admin') OR public.has_role(auth.uid(),'HR Admin')) THEN
    RAISE EXCEPTION 'Not authorized to initialize payroll' USING ERRCODE = '42501';
  END IF;

  IF to_regclass('public.hr_employees') IS NULL THEN
    RETURN 0;
  END IF;

  FOR v_emp IN
    SELECT e.id, e.category FROM public.hr_employees e WHERE e.status = 'active'
  LOOP
    IF EXISTS (
      SELECT 1 FROM public.salary_records
      WHERE employee_id = v_emp.id AND month = p_month AND year = p_year
    ) THEN
      CONTINUE;
    END IF;

    v_basic := 0; v_hra := 0; v_gross := 0; v_pf := 0; v_struct := NULL;

    SELECT s.basic, s.hra, s.allowances INTO v_struct
      FROM public.hr_salary_structures s
     WHERE s.employee_id = v_emp.id AND s.is_active = true
     ORDER BY s.effective_from DESC
     LIMIT 1;

    IF FOUND THEN
      v_basic := COALESCE(v_struct.basic, 0);
      v_hra   := COALESCE(v_struct.hra, 0);
      BEGIN
        SELECT v_basic + v_hra + COALESCE(SUM(val::NUMERIC), 0) INTO v_gross
          FROM jsonb_each_text(COALESCE(v_struct.allowances::jsonb, '{}'::jsonb)) AS kv(key, val);
      EXCEPTION WHEN OTHERS THEN
        v_gross := v_basic + v_hra;
      END;
    END IF;

    IF v_emp.category::text = 'staff' THEN
      v_pf := ROUND(v_basic * 0.12, 2);
    END IF;

    v_net := GREATEST(0, v_gross - v_pf);

    INSERT INTO public.salary_records (
      employee_id, month, year, gross_salary, basic, hra,
      pf_amount, tax_amount, leave_deduction, other_deductions,
      net_salary, status, employee_type, earnings_snapshot, deductions_snapshot
    ) VALUES (
      v_emp.id, p_month, p_year, v_gross, v_basic, v_hra,
      v_pf, 0, 0, 0, v_net, 'PENDING',
      CASE WHEN v_emp.category::text = 'rathinam' THEN 'rathinam' ELSE 'staff' END,
      CASE WHEN v_basic > 0 OR v_hra > 0 THEN jsonb_build_object('Basic', v_basic, 'HRA', v_hra) ELSE '{}'::jsonb END,
      jsonb_build_object('PF', v_pf)
    );

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.initialize_monthly_payroll(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.initialize_monthly_payroll(integer, integer) TO authenticated;