-- Keep operational (non-Supabase-Auth) cashier identities visible in reports
-- without granting the browser direct access to password/session tables.
DROP FUNCTION IF EXISTS public.get_sales_user_names(uuid, uuid[]);

CREATE OR REPLACE FUNCTION public.get_sales_user_names(
  _tenant_id uuid,
  _branch_ids uuid[],
  _user_ids uuid[]
)
RETURNS TABLE(user_id uuid, full_name text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF public.current_app_user_id() IS NULL OR NOT (
    EXISTS (
      SELECT 1
      FROM public.user_roles ur
      WHERE ur.user_id = public.current_app_user_id()
        AND ur.role = 'super_admin'::public.app_role
    )
    OR (
      COALESCE(cardinality(_branch_ids), 0) > 0
      AND NOT EXISTS (
        SELECT 1
        FROM unnest(_branch_ids) AS requested_branch(id)
        WHERE NOT public.has_branch_access(public.current_app_user_id(), _tenant_id, requested_branch.id)
      )
    )
  ) THEN
    RAISE EXCEPTION 'Not authorized to view sales user names';
  END IF;

  RETURN QUERY
  SELECT requested.id,
         COALESCE(au.full_name, e.full_name, p.full_name, au.username, p.email, 'Usuario sin ficha')::text
  FROM (SELECT DISTINCT unnest(COALESCE(_user_ids, ARRAY[]::uuid[])) AS id) requested
  LEFT JOIN public.app_users au
    ON au.id = requested.id AND au.tenant_id = _tenant_id
  LEFT JOIN public.employees e
    ON e.user_id = requested.id AND e.tenant_id = _tenant_id
  LEFT JOIN public.profiles p
    ON p.id = requested.id AND p.default_tenant_id = _tenant_id
  WHERE (au.id IS NOT NULL OR e.user_id IS NOT NULL OR p.id IS NOT NULL)
    AND EXISTS (
      SELECT 1
      FROM public.sales s
      WHERE s.user_id = requested.id
        AND s.tenant_id = _tenant_id
        AND s.branch_id = ANY(COALESCE(_branch_ids, ARRAY[]::uuid[]))
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_sales_user_names(uuid, uuid[], uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_sales_user_names(uuid, uuid[], uuid[]) TO anon, authenticated;

-- Period-scoped visit statistics, restricted to the owning tenant or platform super-admin.
CREATE OR REPLACE FUNCTION public.get_public_offer_visit_stats_for_period(
  _branch_id uuid,
  _from timestamptz,
  _to timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_tenant_id uuid;
  v_total bigint;
  v_last_24h bigint;
BEGIN
  IF _from IS NULL OR _to IS NULL OR _from >= _to THEN
    RAISE EXCEPTION 'Invalid visit statistics period';
  END IF;

  SELECT b.tenant_id
    INTO v_tenant_id
  FROM public.branches b
  WHERE b.id = _branch_id;

  IF v_tenant_id IS NULL THEN
    RAISE EXCEPTION 'Branch not found';
  END IF;

  IF public.current_app_user_id() IS NULL OR NOT (
    EXISTS (
      SELECT 1
      FROM public.user_roles ur
      WHERE ur.user_id = public.current_app_user_id()
        AND ur.role = 'super_admin'::public.app_role
    )
    OR EXISTS (
      SELECT 1
      FROM public.user_roles ur
      WHERE ur.user_id = public.current_app_user_id()
        AND ur.tenant_id = v_tenant_id
        AND ur.role = 'owner'::public.app_role
        AND (ur.branch_id IS NULL OR ur.branch_id = _branch_id)
    )
  ) THEN
    RAISE EXCEPTION 'Not authorized to view public offer visit statistics';
  END IF;

  SELECT count(*)::bigint,
         count(*) FILTER (WHERE v.created_at >= now() - interval '24 hours')::bigint
    INTO v_total, v_last_24h
  FROM public.public_offer_visits v
  WHERE v.branch_id = _branch_id
    AND v.created_at >= _from
    AND v.created_at < _to;

  RETURN jsonb_build_object(
    'total_visits', COALESCE(v_total, 0),
    'visits_last_24h', COALESCE(v_last_24h, 0)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_public_offer_visit_stats_for_period(uuid, timestamptz, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_offer_visit_stats_for_period(uuid, timestamptz, timestamptz) TO anon, authenticated;
