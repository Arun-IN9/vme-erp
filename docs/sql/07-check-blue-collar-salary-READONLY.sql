-- =============================================================================
-- 07  Blue-collar salaries that were only half saved. READ-ONLY, safe on live.
-- Until the section C fix, Salary Master stored the new salary in the history
-- table but not on the employee record, and still said "saved". This lists every
-- employee whose two figures differ. HR decides which one is right, then saves
-- it again in Salary Master. Results are confidential.
-- =============================================================================
BEGIN TRANSACTION READ ONLY;
SELECT b.emp_id, b.name,
       b.fixed_salary   AS on_employee_record,
       s.fixed_salary   AS in_salary_history,
       s.fixed_salary - coalesce(b.fixed_salary, 0) AS difference,
       s.effective_from,
       s.updated_at::date AS history_saved_on
  FROM public.blue_collar_employees b
  JOIN LATERAL (
        SELECT d.* FROM public.employee_salary_details d
         WHERE upper(d.emp_code) = upper(b.emp_id) AND d.is_active
         ORDER BY d.id DESC LIMIT 1) s ON true
 WHERE s.fixed_salary IS DISTINCT FROM b.fixed_salary
 ORDER BY abs(s.fixed_salary - coalesce(b.fixed_salary, 0)) DESC NULLS LAST;
ROLLBACK;
