ALTER TABLE public.cash_sessions
  ADD COLUMN IF NOT EXISTS total_enzona numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS counted_enzona numeric NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.sync_enzona_cash_session_total()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.method = 'enzona' THEN
    UPDATE public.cash_sessions cs
       SET total_enzona = COALESCE(cs.total_enzona, 0) + NEW.amount
      FROM public.sales s
     WHERE s.id = NEW.sale_id
       AND s.tenant_id = NEW.tenant_id
       AND s.session_id = cs.id
       AND cs.tenant_id = NEW.tenant_id
       AND cs.status = 'open';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_enzona_cash_session_total ON public.payments;
CREATE TRIGGER trg_sync_enzona_cash_session_total
AFTER INSERT ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.sync_enzona_cash_session_total();

REVOKE ALL ON FUNCTION public.sync_enzona_cash_session_total() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.close_cash_session_v2(
  _session_id uuid,
  _counted_amount numeric,
  _notes text DEFAULT NULL,
  _counted_card numeric DEFAULT NULL,
  _counted_transfer numeric DEFAULT NULL,
  _counted_qr numeric DEFAULT NULL,
  _counted_enzona numeric DEFAULT NULL
)
RETURNS public.cash_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _s public.cash_sessions;
  _expected_cash numeric;
  _expected_total numeric;
  _counted_total numeric;
  _updated public.cash_sessions;
BEGIN
  IF public.current_app_user_id() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO _s
    FROM public.cash_sessions
   WHERE id = _session_id
   FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Cash session not found'; END IF;
  IF _s.status <> 'open' THEN RAISE EXCEPTION 'La caja ya está cerrada'; END IF;
  IF NOT public.has_branch_role(
    public.current_app_user_id(), _s.tenant_id, _s.branch_id,
    ARRAY['owner','admin','manager','cashier']::public.app_role[]
  ) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  _expected_cash := _s.opening_amount + _s.total_cash + _s.total_in - _s.total_out;
  _expected_total := _expected_cash + _s.total_card + _s.total_transfer
    + _s.total_qr + COALESCE(_s.total_enzona, 0);
  _counted_total := COALESCE(_counted_amount, 0)
    + COALESCE(_counted_card, 0)
    + COALESCE(_counted_transfer, 0)
    + COALESCE(_counted_qr, 0)
    + COALESCE(_counted_enzona, 0);

  UPDATE public.cash_sessions
     SET status = 'closed',
         closed_at = now(),
         counted_cash = COALESCE(_counted_amount, 0),
         counted_card = COALESCE(_counted_card, 0),
         counted_transfer = COALESCE(_counted_transfer, 0),
         counted_qr = COALESCE(_counted_qr, 0),
         counted_enzona = COALESCE(_counted_enzona, 0),
         closing_amount = _counted_total,
         expected_amount = _expected_total,
         difference = _counted_total - _expected_total,
         notes = _notes
   WHERE id = _session_id
   RETURNING * INTO _updated;

  INSERT INTO public.audit_logs (tenant_id, user_id, action, entity, entity_id, metadata)
  VALUES (
    _s.tenant_id, public.current_app_user_id(), 'cash_session.closed',
    'cash_sessions', _session_id,
    jsonb_build_object(
      'expected_total', _expected_total,
      'counted_total', _counted_total,
      'counted_enzona', COALESCE(_counted_enzona, 0)
    )
  );

  RETURN _updated;
END;
$$;

REVOKE ALL ON FUNCTION public.close_cash_session_v2(uuid,numeric,text,numeric,numeric,numeric,numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.close_cash_session_v2(uuid,numeric,text,numeric,numeric,numeric,numeric) TO anon, authenticated;
