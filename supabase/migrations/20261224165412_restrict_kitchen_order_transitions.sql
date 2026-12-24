CREATE OR REPLACE FUNCTION public.send_table_order_to_kitchen(_order_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _o public.table_orders; _actor uuid:=public.current_app_user_id(); _affected integer;
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO _o FROM public.table_orders WHERE id=_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF NOT public.has_branch_role(_actor,_o.tenant_id,_o.branch_id,ARRAY['owner','admin','manager','kitchen']::public.app_role[]) THEN
    RAISE EXCEPTION 'Solo cocina puede recibir órdenes para preparación';
  END IF;
  IF _o.status<>'open' THEN RAISE EXCEPTION 'La comanda no está abierta'; END IF;
  UPDATE public.table_order_items SET status='preparing',started_at=COALESCE(started_at,now())
  WHERE order_id=_order_id AND status='pending';
  GET DIAGNOSTICS _affected=ROW_COUNT;
  UPDATE public.table_orders SET kitchen_sent_at=COALESCE(kitchen_sent_at,now()),updated_at=now() WHERE id=_order_id;
  RETURN _affected;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_table_order_ready(_order_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _o public.table_orders; _actor uuid:=public.current_app_user_id(); _affected integer;
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO _o FROM public.table_orders WHERE id=_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF NOT public.has_branch_role(_actor,_o.tenant_id,_o.branch_id,ARRAY['owner','admin','manager','kitchen']::public.app_role[]) THEN
    RAISE EXCEPTION 'Solo cocina puede marcar la orden como lista';
  END IF;
  IF _o.status<>'open' THEN RAISE EXCEPTION 'La comanda no está abierta'; END IF;
  UPDATE public.table_order_items SET status='ready',ready_at=COALESCE(ready_at,now()),started_at=COALESCE(started_at,now())
  WHERE order_id=_order_id AND status IN ('pending','preparing');
  GET DIAGNOSTICS _affected=ROW_COUNT;
  RETURN _affected;
END;
$$;