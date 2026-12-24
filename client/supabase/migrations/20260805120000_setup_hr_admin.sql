-- Insert the 00534 user into the employee_code table
INSERT INTO employee_code (emp_code, password) 
VALUES ('00534', '00534') 
ON CONFLICT (emp_code) DO NOTHING;

-- Note: In the application logic (src/routes/auth.tsx and src/lib/roles.ts), 
-- any login with emp_code '00534' will automatically be mapped to the 'HR Admin' role.
-- No explicit user_roles row is strictly necessary for this to work due to the code overrides.
