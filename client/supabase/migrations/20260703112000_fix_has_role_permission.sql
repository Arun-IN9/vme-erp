-- Grant EXECUTE privilege on the has_role function to authenticated users.
-- Although has_role is defined as SECURITY DEFINER, the querying user (authenticated role)
-- still needs EXECUTE privileges to call the function during RLS policy evaluation.

GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;
