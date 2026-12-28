CREATE OR REPLACE FUNCTION public.close_cash_session_v2(
  _session_id uuid,
  _counted_amount numeric,
  _notes text DEFAULT NULL::text,
  _counted_card numeric DEFAULT NULL::numeric,
  _counted_transfer numeric DEFAULT NULL::numeric,
  _counted_qr numeric DEFAULT NULL::numeric,
  _counted_enzona numeric DEFAULT NULL::numeric
)
RETURNS public.cash_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _s public.cash_sessions;
  _expected_cash numeric;
  _expected_total numeric;
  _counted_total numeric;
  _expected_card numeric;
  _expected_transfer numeric;
  _expected_qr numeric;
  _expected_enzona numeric;
  _counted_cash numeric;
  _counted_card_value numeric;
  _counted_transfer_value numeric;
  _counted_qr_value numeric;
  _counted_enzona_value numeric;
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
  _expected_card := COALESCE(_s.total_card, 0);
  _expected_transfer := COALESCE(_s.total_transfer, 0);
  _expected_qr := COALESCE(_s.total_qr, 0);
  _expected_enzona := COALESCE(_s.total_enzona, 0);

  _counted_cash := COALESCE(_counted_amount, 0);
  _counted_card_value := COALESCE(_counted_card, 0);
  _counted_transfer_value := COALESCE(_counted_transfer, 0);
  _counted_qr_value := COALESCE(_counted_qr, 0);
  _counted_enzona_value := COALESCE(_counted_enzona, 0);

  IF _counted_cash < 0 OR _counted_card_value < 0 OR _counted_transfer_value < 0
     OR _counted_qr_value < 0 OR _counted_enzona_value < 0 THEN
    RAISE EXCEPTION 'Los importes contados no pueden ser negativos';
  END IF;

  IF _counted_cash <> _expected_cash THEN
    RAISE EXCEPTION 'Descuadre en efectivo: esperado %, contado %', _expected_cash, _counted_cash;
  END IF;
  IF _counted_card_value <> _expected_card THEN
    RAISE EXCEPTION 'Descuadre en tarjeta: esperado %, contado %', _expected_card, _counted_card_value;
  END IF;
  IF _counted_transfer_value <> _expected_transfer THEN
    RAISE EXCEPTION 'Descuadre en transferencia: esperado %, contado %', _expected_transfer, _counted_transfer_value;
  END IF;
  IF _counted_qr_value <> _expected_qr THEN
    RAISE EXCEPTION 'Descuadre en QR: esperado %, contado %', _expected_qr, _counted_qr_value;
  END IF;
  IF _counted_enzona_value <> _expected_enzona THEN
    RAISE EXCEPTION 'Descuadre en EnZona: esperado %, contado %', _expected_enzona, _counted_enzona_value;
  END IF;

  _expected_total := _expected_cash + _expected_card + _expected_transfer + _expected_qr + _expected_enzona;
  _counted_total := _counted_cash + _counted_card_value + _counted_transfer_value
    + _counted_qr_value + _counted_enzona_value;

  UPDATE public.cash_sessions
     SET status = 'closed',
         closed_at = now(),
         counted_cash = _counted_cash,
         counted_card = _counted_card_value,
         counted_transfer = _counted_transfer_value,
         counted_qr = _counted_qr_value,
         counted_enzona = _counted_enzona_value,
         closing_amount = _counted_total,
         expected_amount = _expected_total,
         difference = 0,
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
      'counted_enzona', _counted_enzona_value,
      'balanced_by_payment_method', true
    )
  );

  RETURN _updated;
END;
$function$;

-- Compatibility protection for older clients still calling the legacy RPC.
CREATE OR REPLACE FUNCTION public.close_cash_session(
  _session_id uuid,
  _counted_amount numeric,
  _notes text DEFAULT NULL::text,
  _counted_card numeric DEFAULT NULL::numeric,
  _counted_transfer numeric DEFAULT NULL::numeric,
  _counted_qr numeric DEFAULT NULL::numeric
)
RETURNS public.cash_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _s public.cash_sessions;
  _expected_cash numeric;
  _expected_total numeric;
  _counted_total numeric;
  _counted_cash numeric;
  _counted_card_value numeric;
  _counted_transfer_value numeric;
  _counted_qr_value numeric;
  _expected_enzona numeric;
  _updated public.cash_sessions;
BEGIN
  IF public.current_app_user_id() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO _s FROM public.cash_sessions WHERE id = _session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cash session not found'; END IF;
  IF _s.status <> 'open' THEN RAISE EXCEPTION 'La caja ya está cerrada'; END IF;
  IF NOT public.has_branch_role(
    public.current_app_user_id(), _s.tenant_id, _s.branch_id,
    ARRAY['owner','admin','manager','cashier']::public.app_role[]
  ) THEN RAISE EXCEPTION 'Forbidden'; END IF;

  _expected_cash := _s.opening_amount + _s.total_cash + _s.total_in - _s.total_out;
  _expected_enzona := COALESCE(_s.total_enzona, 0);
  IF _expected_enzona <> 0 THEN
    RAISE EXCEPTION 'Actualiza la aplicación: esta caja tiene pagos EnZona y requiere el cierre actualizado';
  END IF;

  _counted_cash := COALESCE(_counted_amount, 0);
  _counted_card_value := COALESCE(_counted_card, 0);
  _counted_transfer_value := COALESCE(_counted_transfer, 0);
  _counted_qr_value := COALESCE(_counted_qr, 0);
  IF _counted_cash < 0 OR _counted_card_value < 0 OR _counted_transfer_value < 0 OR _counted_qr_value < 0 THEN
    RAISE EXCEPTION 'Los importes contados no pueden ser negativos';
  END IF;

  IF _counted_cash <> _expected_cash THEN
    RAISE EXCEPTION 'Descuadre en efectivo: esperado %, contado %', _expected_cash, _counted_cash;
  END IF;
  IF _counted_card_value <> COALESCE(_s.total_card, 0) THEN
    RAISE EXCEPTION 'Descuadre en tarjeta: esperado %, contado %', COALESCE(_s.total_card, 0), _counted_card_value;
  END IF;
  IF _counted_transfer_value <> COALESCE(_s.total_transfer, 0) THEN
    RAISE EXCEPTION 'Descuadre en transferencia: esperado %, contado %', COALESCE(_s.total_transfer, 0), _counted_transfer_value;
  END IF;
  IF _counted_qr_value <> COALESCE(_s.total_qr, 0) THEN
    RAISE EXCEPTION 'Descuadre en QR: esperado %, contado %', COALESCE(_s.total_qr, 0), _counted_qr_value;
  END IF;

  _expected_total := _expected_cash + COALESCE(_s.total_card, 0)
    + COALESCE(_s.total_transfer, 0) + COALESCE(_s.total_qr, 0);
  _counted_total := _counted_cash + _counted_card_value + _counted_transfer_value + _counted_qr_value;

  UPDATE public.cash_sessions
     SET status = 'closed',
         closed_at = now(),
         counted_cash = _counted_cash,
         counted_card = _counted_card_value,
         counted_transfer = _counted_transfer_value,
         counted_qr = _counted_qr_value,
         closing_amount = _counted_total,
         expected_amount = _expected_total,
         difference = 0,
         notes = _notes
   WHERE id = _session_id
   RETURNING * INTO _updated;

  INSERT INTO public.audit_logs (tenant_id, user_id, action, entity, entity_id, metadata)
  VALUES (
    _s.tenant_id, public.current_app_user_id(), 'cash_session.closed',
    'cash_sessions', _session_id,
    jsonb_build_object('expected_total', _expected_total, 'counted_total', _counted_total, 'balanced_by_payment_method', true)
  );

  RETURN _updated;
END;
$function$;

REVOKE ALL ON FUNCTION public.close_cash_session_v2(uuid,numeric,text,numeric,numeric,numeric,numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.close_cash_session(uuid,numeric,text,numeric,numeric,numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.close_cash_session_v2(uuid,numeric,text,numeric,numeric,numeric,numeric) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.close_cash_session(uuid,numeric,text,numeric,numeric,numeric) TO anon, authenticated;
