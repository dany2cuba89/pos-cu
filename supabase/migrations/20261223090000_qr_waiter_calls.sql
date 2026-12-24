-- QR waiter calls: opaque per-table bearer token, branch-scoped staff access and realtime.
ALTER TABLE public.tables
  ADD COLUMN IF NOT EXISTS qr_token uuid NOT NULL DEFAULT gen_random_uuid();

CREATE UNIQUE INDEX IF NOT EXISTS tables_qr_token_uidx ON public.tables(qr_token);

CREATE TABLE IF NOT EXISTS public.waiter_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  table_id uuid NOT NULL REFERENCES public.tables(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'attended', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  accepted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  attended_at timestamptz,
  attended_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS waiter_calls_branch_status_created_idx
  ON public.waiter_calls(branch_id, status, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS waiter_calls_one_pending_per_table_idx
  ON public.waiter_calls(table_id) WHERE status IN ('pending', 'accepted');

ALTER TABLE public.waiter_calls ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS waiter_calls_staff_select ON public.waiter_calls;
CREATE POLICY waiter_calls_staff_select
  ON public.waiter_calls FOR SELECT TO authenticated
  USING (public.has_branch_role(
    auth.uid(), tenant_id, branch_id,
    ARRAY['owner','admin','manager','waiter','cashier','staff']::public.app_role[]
  ));

DROP POLICY IF EXISTS waiter_calls_staff_update ON public.waiter_calls;
CREATE POLICY waiter_calls_staff_update
  ON public.waiter_calls FOR UPDATE TO authenticated
  USING (public.has_branch_role(
    auth.uid(), tenant_id, branch_id,
    ARRAY['owner','admin','manager','waiter','cashier','staff']::public.app_role[]
  ))
  WITH CHECK (public.has_branch_role(
    auth.uid(), tenant_id, branch_id,
    ARRAY['owner','admin','manager','waiter','cashier','staff']::public.app_role[]
  ));

REVOKE ALL ON public.waiter_calls FROM anon, authenticated;
GRANT SELECT ON public.waiter_calls TO authenticated;
GRANT UPDATE (status) ON public.waiter_calls TO authenticated;

CREATE OR REPLACE FUNCTION public.request_waiter_call(
  _branch_id uuid,
  _table_id uuid,
  _qr_token uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _tenant_id uuid;
  _call_id uuid;
BEGIN
  IF _branch_id IS NULL OR _table_id IS NULL OR _qr_token IS NULL THEN
    RAISE EXCEPTION 'Código QR no válido';
  END IF;

  SELECT t.tenant_id
    INTO _tenant_id
  FROM public.tables t
  JOIN public.branches b ON b.id = t.branch_id AND b.tenant_id = t.tenant_id
  WHERE t.id = _table_id
    AND t.branch_id = _branch_id
    AND t.qr_token = _qr_token
    AND t.status <> 'inactive'
    AND b.status = 'active';

  IF _tenant_id IS NULL THEN
    RAISE EXCEPTION 'Código QR no válido o mesa inactiva';
  END IF;

  -- Serialize requests for this table; a live call is reused rather than duplicated.
  PERFORM pg_advisory_xact_lock(hashtextextended(_table_id::text, 0));

  SELECT id INTO _call_id
  FROM public.waiter_calls
  WHERE table_id = _table_id AND status IN ('pending', 'accepted')
  ORDER BY created_at DESC
  LIMIT 1;

  IF _call_id IS NOT NULL THEN
    RETURN _call_id;
  END IF;

  -- Cooldown after a completed/cancelled call prevents repeated QR spam.
  IF EXISTS (
    SELECT 1 FROM public.waiter_calls
    WHERE table_id = _table_id
      AND created_at > now() - interval '45 seconds'
  ) THEN
    RAISE EXCEPTION 'Espera unos segundos antes de volver a llamar al camarero';
  END IF;

  INSERT INTO public.waiter_calls (tenant_id, branch_id, table_id)
  VALUES (_tenant_id, _branch_id, _table_id)
  RETURNING id INTO _call_id;

  RETURN _call_id;
END;
$$;

REVOKE ALL ON FUNCTION public.request_waiter_call(uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_waiter_call(uuid, uuid, uuid) TO anon, authenticated;

-- Only authenticated staff may change call state; enforce legal transitions server-side.
CREATE OR REPLACE FUNCTION public.guard_waiter_call_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.id <> OLD.id
     OR NEW.tenant_id <> OLD.tenant_id
     OR NEW.branch_id <> OLD.branch_id
     OR NEW.table_id <> OLD.table_id
     OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'No se permite modificar la identidad de una llamada';
  END IF;

  IF NEW.status NOT IN ('accepted', 'attended', 'cancelled') THEN
    RAISE EXCEPTION 'Estado de llamada no válido';
  END IF;

  -- Clients may only request a status transition; timestamps and actors are server-owned.
  NEW.accepted_at := OLD.accepted_at;
  NEW.accepted_by := OLD.accepted_by;
  NEW.attended_at := OLD.attended_at;
  NEW.attended_by := OLD.attended_by;

  IF OLD.status = 'pending' AND NEW.status = 'accepted' THEN
    NEW.accepted_at := now();
    NEW.accepted_by := auth.uid();
  ELSIF OLD.status IN ('pending', 'accepted') AND NEW.status IN ('attended', 'cancelled') THEN
    NEW.attended_at := CASE WHEN NEW.status = 'attended' THEN now() ELSE NULL END;
    NEW.attended_by := CASE WHEN NEW.status = 'attended' THEN auth.uid() ELSE NULL END;
  ELSIF NEW.status <> OLD.status THEN
    RAISE EXCEPTION 'Transición de estado no permitida';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS waiter_calls_guard_update ON public.waiter_calls;
CREATE TRIGGER waiter_calls_guard_update
  BEFORE UPDATE ON public.waiter_calls
  FOR EACH ROW EXECUTE FUNCTION public.guard_waiter_call_update();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'waiter_calls'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.waiter_calls;
  END IF;
EXCEPTION WHEN undefined_object THEN
  RAISE NOTICE 'supabase_realtime publication is not available; enable waiter_calls in Realtime after deployment';
END;
$$;
