-- Trusted Edge Functions use service_role only after enforcing authorization server-side.
CREATE OR REPLACE FUNCTION public.guard_platform_role_assignments()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  actor_id uuid;
  actor_is_super_admin boolean;
  target_is_privileged boolean;
  old_is_privileged boolean := false;
BEGIN
  IF auth.role() = 'service_role' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  actor_id := public.current_app_user_id();
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = actor_id
      AND ur.role = 'super_admin'::public.app_role
  ) INTO actor_is_super_admin;

  IF TG_OP = 'DELETE' THEN
    old_is_privileged := OLD.role IN ('owner'::public.app_role, 'super_admin'::public.app_role);
    IF old_is_privileged AND NOT actor_is_super_admin THEN
      RAISE EXCEPTION 'Solo el superadministrador de POS-CU puede revocar roles de dueño o superadministrador'
        USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;

  target_is_privileged := NEW.role IN ('owner'::public.app_role, 'super_admin'::public.app_role);
  IF TG_OP = 'UPDATE' THEN
    old_is_privileged := OLD.role IN ('owner'::public.app_role, 'super_admin'::public.app_role);
  END IF;

  IF (target_is_privileged OR old_is_privileged) AND NOT actor_is_super_admin THEN
    RAISE EXCEPTION 'Solo el superadministrador de POS-CU puede asignar o modificar roles de dueño/superadministrador'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
