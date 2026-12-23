-- Hardened role helpers. Keep this migration after the enum value is committed.
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _tenant_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT _user_id IS NOT DISTINCT FROM auth.uid() AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = _user_id
      AND ((ur.tenant_id = _tenant_id AND ur.role = _role) OR ur.role = 'super_admin'::public.app_role)
  );
$$;

CREATE OR REPLACE FUNCTION public.has_any_role(_user_id uuid, _tenant_id uuid, _roles public.app_role[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT _user_id IS NOT DISTINCT FROM auth.uid() AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = _user_id
      AND ((ur.tenant_id = _tenant_id AND ur.role = ANY(_roles)) OR ur.role = 'super_admin'::public.app_role)
  );
$$;
