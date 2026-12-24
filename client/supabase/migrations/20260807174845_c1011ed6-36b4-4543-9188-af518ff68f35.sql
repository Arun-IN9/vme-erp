
DROP POLICY IF EXISTS "Enable read access for all users" ON public.hr_employees;
DROP POLICY IF EXISTS "Enable read access for all on hr_leave_requests" ON public.hr_leave_requests;
DROP POLICY IF EXISTS "Enable read access for all on hr_od_requests" ON public.hr_od_requests;

REVOKE SELECT ON public.hr_employees FROM anon;
REVOKE SELECT ON public.hr_leave_requests FROM anon;
REVOKE SELECT ON public.hr_od_requests FROM anon;
