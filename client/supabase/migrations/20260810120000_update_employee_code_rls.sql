-- Drop the existing manage policy if it exists
DROP POLICY IF EXISTS "HR admins manage employee codes" ON public.employee_code;

-- Create a more inclusive manage policy for HR, HR Admin, and Admin
CREATE POLICY "HR admins manage employee codes" 
ON public.employee_code 
FOR ALL 
TO authenticated 
USING (
  public.has_role(auth.uid(), 'Admin') OR 
  public.has_role(auth.uid(), 'HR Admin')
) 
WITH CHECK (
  public.has_role(auth.uid(), 'Admin') OR 
  public.has_role(auth.uid(), 'HR Admin')
);

-- Allow employees to update their own employee_code row (for password changes)
DROP POLICY IF EXISTS "Employees update own employee code" ON public.employee_code;

CREATE POLICY "Employees update own employee code" 
ON public.employee_code 
FOR UPDATE 
TO authenticated 
USING (
  lower(emp_code) = lower(split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1))
) 
WITH CHECK (
  lower(emp_code) = lower(split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1))
);
