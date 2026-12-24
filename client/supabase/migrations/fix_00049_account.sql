-- This script forcefully resets the 00049 employee account to its factory defaults.
-- It fixes the deadlock where the auth.users password got out of sync with the employee_code table,
-- and it auto-confirms the email to bypass Supabase's email confirmation requirement.

-- 1. Reset the database password back to '00049'
UPDATE public.employee_code 
SET password = extensions.crypt('00049', extensions.gen_salt('bf'))
WHERE emp_code = '00049';

-- 2. Forcefully reset the hidden Supabase Auth password to the required dummy password
-- and forcefully confirm the email so you can log in immediately.
UPDATE auth.users 
SET 
  encrypted_password = extensions.crypt('00049#SecureEmployee2026!', extensions.gen_salt('bf')),
  email_confirmed_at = coalesce(email_confirmed_at, now())
WHERE email = '00049@employee.precast.erp';
