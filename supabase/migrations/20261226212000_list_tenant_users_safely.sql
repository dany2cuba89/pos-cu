CREATE OR REPLACE FUNCTION public.list_tenant_users(_tenant_id uuid)
RETURNS TABLE (
  id uuid,
  email text,
  full_name text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  actor_id uuid;
BEGIN
  actor_id := public.current_app_user_id();

  IF actor_id IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.user_roles actor_role
    WHERE actor_role.user_id = actor_id
      AND actor_role.tenant_id = _tenant_id
      AND actor_role.role IN (
        'super_admin'::public.app_role,
        'owner'::public.app_role,
        'admin'::public.app_role
      )
  ) THEN
    RAISE EXCEPTION 'No tienes permisos para consultar los usuarios de este negocio'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT DISTINCT ON (ur.user_id)
    ur.user_id AS id,
    COALESCE(p.email, au.username) AS email,
    CASE
      WHEN au.id IS NOT NULL THEN COALESCE(NULLIF(au.full_name, ''), au.username)
      ELSE COALESCE(NULLIF(p.full_name, p.email), NULLIF(p.full_name, ''), p.email)
    END AS full_name
  FROM public.user_roles ur
  LEFT JOIN public.profiles p ON p.id = ur.user_id
  LEFT JOIN public.app_users au ON au.id = ur.user_id
  WHERE ur.tenant_id = _tenant_id
  ORDER BY ur.user_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.list_tenant_users(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_tenant_users(uuid) TO anon, authenticated;
