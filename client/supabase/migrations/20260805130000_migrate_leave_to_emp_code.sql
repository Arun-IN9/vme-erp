-- Ensure any mapped employee_code exists
INSERT INTO employee_code (emp_code, password)
SELECT DISTINCT employee_id, employee_id FROM hr_employees
WHERE employee_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- 1. hr_leave_requests
ALTER TABLE hr_leave_requests DROP CONSTRAINT IF EXISTS hr_leave_requests_employee_id_fkey;
ALTER TABLE hr_leave_requests
  ALTER COLUMN employee_id TYPE TEXT USING (
    COALESCE(
      (SELECT e.employee_id FROM hr_employees e WHERE e.id = hr_leave_requests.employee_id::uuid),
      '00534'
    )
  );
ALTER TABLE hr_leave_requests ADD CONSTRAINT hr_leave_requests_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employee_code(emp_code);

-- 2. hr_permission_requests
ALTER TABLE hr_permission_requests DROP CONSTRAINT IF EXISTS hr_permission_requests_employee_id_fkey;
ALTER TABLE hr_permission_requests
  ALTER COLUMN employee_id TYPE TEXT USING (
    COALESCE(
      (SELECT e.employee_id FROM hr_employees e WHERE e.id = hr_permission_requests.employee_id::uuid),
      '00534'
    )
  );
ALTER TABLE hr_permission_requests ADD CONSTRAINT hr_permission_requests_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employee_code(emp_code);

-- 3. hr_od_requests
ALTER TABLE hr_od_requests DROP CONSTRAINT IF EXISTS hr_od_requests_employee_id_fkey;
ALTER TABLE hr_od_requests
  ALTER COLUMN employee_id TYPE TEXT USING (
    COALESCE(
      (SELECT e.employee_id FROM hr_employees e WHERE e.id = hr_od_requests.employee_id::uuid),
      '00534'
    )
  );
ALTER TABLE hr_od_requests ADD CONSTRAINT hr_od_requests_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employee_code(emp_code);

-- 4. hr_leave_balances
ALTER TABLE hr_leave_balances DROP CONSTRAINT IF EXISTS hr_leave_balances_employee_id_fkey;
ALTER TABLE hr_leave_balances
  ALTER COLUMN employee_id TYPE TEXT USING (
    COALESCE(
      (SELECT e.employee_id FROM hr_employees e WHERE e.id = hr_leave_balances.employee_id::uuid),
      '00534'
    )
  );
ALTER TABLE hr_leave_balances ADD CONSTRAINT hr_leave_balances_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES employee_code(emp_code);
