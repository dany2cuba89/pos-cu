-- Public offer visit tracking. Raw visit rows are never exposed through the Data API.
CREATE TABLE public.public_offer_visits (
  visit_id uuid PRIMARY KEY,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX public_offer_visits_branch_created_idx
  ON public.public_offer_visits (branch_id, created_at DESC);

ALTER TABLE public.public_offer_visits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.public_offer_visits FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.record_public_offer_visit(_branch_id uuid, _visit_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF _branch_id IS NULL OR _visit_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.branches b
    JOIN public.tenants t ON t.id = b.tenant_id
    WHERE b.id = _branch_id AND b.status = 'active'
      AND b.branch_type = 'retail' AND t.status = 'active'
  ) THEN RETURN; END IF;

  IF auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role = 'super_admin'::public.app_role
  ) THEN RETURN; END IF;

  INSERT INTO public.public_offer_visits (visit_id, branch_id)
  VALUES (_visit_id, _branch_id)
  ON CONFLICT (visit_id) DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.record_public_offer_visit(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_public_offer_visit(uuid, uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_public_offer_visit_stats(_branch_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_total bigint;
  v_last_24h bigint;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role = 'super_admin'::public.app_role
  ) THEN RETURN NULL; END IF;

  SELECT count(*)::bigint,
         count(*) FILTER (WHERE v.created_at >= now() - interval '24 hours')::bigint
  INTO v_total, v_last_24h
  FROM public.public_offer_visits v
  WHERE v.branch_id = _branch_id;

  RETURN jsonb_build_object(
    'total_visits', COALESCE(v_total, 0),
    'visits_last_24h', COALESCE(v_last_24h, 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_offer_visit_stats(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_offer_visit_stats(uuid) TO authenticated;
