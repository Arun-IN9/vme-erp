-- Update has_role to recognize the hardcoded 00534 HR Admin user
-- Since the frontend overrides the role but the database was unaware, this fixes the RLS checks.

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT 
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
    OR (
      _role = 'HR Admin'::public.app_role AND 
      EXISTS (
        SELECT 1 FROM auth.users 
        WHERE id = _user_id AND email = '00534@employee.precast.erp'
      )
    )
$$;
