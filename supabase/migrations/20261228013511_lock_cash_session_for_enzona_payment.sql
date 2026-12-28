CREATE OR REPLACE FUNCTION public.sync_enzona_cash_session_total()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_session_id uuid;
  v_session_status text;
BEGIN
  IF NEW.method <> 'enzona' THEN
    RETURN NEW;
  END IF;

  SELECT s.session_id INTO v_session_id
    FROM public.sales s
   WHERE s.id = NEW.sale_id
     AND s.tenant_id = NEW.tenant_id;

  IF v_session_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT cs.status::text INTO v_session_status
    FROM public.cash_sessions cs
   WHERE cs.id = v_session_id
     AND cs.tenant_id = NEW.tenant_id
   FOR UPDATE;

  IF v_session_status IS DISTINCT FROM 'open' THEN
    RAISE EXCEPTION 'La caja se cerró antes de completar el cobro EnZona';
  END IF;

  UPDATE public.cash_sessions
     SET total_enzona = COALESCE(total_enzona, 0) + NEW.amount
   WHERE id = v_session_id
     AND tenant_id = NEW.tenant_id;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_enzona_cash_session_total() FROM PUBLIC, anon, authenticated;
