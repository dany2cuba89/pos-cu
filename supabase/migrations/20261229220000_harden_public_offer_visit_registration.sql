-- Make visit registration observable to the client and safe to retry.
-- The UUID remains the idempotency key; clients reuse it for the same daily visit.
DROP FUNCTION IF EXISTS public.record_public_offer_visit(uuid, uuid);

CREATE FUNCTION public.record_public_offer_visit(_branch_id uuid, _visit_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF _branch_id IS NULL OR _visit_id IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.branches b
    JOIN public.tenants t ON t.id = b.tenant_id
    WHERE b.id = _branch_id
      AND b.status = 'active'
      AND b.branch_type = 'retail'
      AND t.status = 'active'
  ) THEN
    RETURN false;
  END IF;

  -- Internal superadmin browsing must never inflate public marketing metrics.
  IF auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role = 'super_admin'::public.app_role
  ) THEN
    RETURN false;
  END IF;

  INSERT INTO public.public_offer_visits (visit_id, branch_id)
  VALUES (_visit_id, _branch_id)
  ON CONFLICT (visit_id) DO NOTHING;

  -- A duplicate UUID is a successful idempotent registration, not an error.
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.record_public_offer_visit(uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_public_offer_visit(uuid, uuid)
  TO anon, authenticated;
