-- Allow authenticated users to link to an existing employee profile if user_id is null
CREATE POLICY "employee link own profile" ON public.hr_employees FOR UPDATE
  TO authenticated
  USING (user_id IS NULL OR user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Allow authenticated users to insert their own employee profile if it doesn't exist
CREATE POLICY "employee insert own profile" ON public.hr_employees FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

-- Allow authenticated users to read profiles (needed for the linking process to find their profile by employee_id)
-- Note: You might want to restrict this more in production, but for now we allow reading to find unlinked profiles.
DROP POLICY IF EXISTS "employee read unlinked profile" ON public.hr_employees;
CREATE POLICY "employee read unlinked profile" ON public.hr_employees FOR SELECT
  TO authenticated
  USING (user_id IS NULL OR user_id = auth.uid());
