
-- Revoke EXECUTE from PUBLIC, anon, authenticated on internal SECURITY DEFINER functions.
-- has_role is used inside RLS policies; policy evaluation runs in the policy owner's
-- context and does not require the calling role to have EXECUTE on the function.
-- auto_confirm_new_user is a trigger on auth.users and is invoked by the trigger system.

REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM anon;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM authenticated;

REVOKE EXECUTE ON FUNCTION public.auto_confirm_new_user() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.auto_confirm_new_user() FROM anon;
REVOKE EXECUTE ON FUNCTION public.auto_confirm_new_user() FROM authenticated;
