-- BARYKA table service flow: QR bill requests, controlled reopening and role-scoped item transitions.
ALTER TABLE public.table_orders
  ADD COLUMN IF NOT EXISTS bill_requested_at timestamptz;

ALTER TABLE public.waiter_calls
  ADD COLUMN IF NOT EXISTS is_bill_request boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS waiter_calls_bill_request_idx
  ON public.waiter_calls(branch_id, status, created_at DESC)
  WHERE is_bill_request = true;

CREATE OR REPLACE FUNCTION public.request_table_bill(_branch_id uuid, _table_id uuid, _qr_token uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE _tenant_id uuid; _order_id uuid; _call_id uuid;
BEGIN
  IF _branch_id IS NULL OR _table_id IS NULL OR _qr_token IS NULL THEN
    RAISE EXCEPTION 'Código QR no válido';
  END IF;

  SELECT t.tenant_id INTO _tenant_id
  FROM public.tables t
  JOIN public.branches b ON b.id=t.branch_id AND b.tenant_id=t.tenant_id
  WHERE t.id=_table_id AND t.branch_id=_branch_id AND t.qr_token=_qr_token
    AND t.status <> 'inactive' AND b.status='active'
  FOR UPDATE OF t;
  IF _tenant_id IS NULL THEN RAISE EXCEPTION 'Código QR no válido o mesa inactiva'; END IF;

  SELECT id INTO _order_id FROM public.table_orders
  WHERE table_id=_table_id AND status='open'
  ORDER BY opened_at DESC LIMIT 1 FOR UPDATE;
  IF _order_id IS NULL THEN RAISE EXCEPTION 'No hay una comanda abierta para esta mesa'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.table_order_items WHERE order_id=_order_id AND status <> 'cancelled') THEN
    RAISE EXCEPTION 'No hay productos en la comanda para solicitar la cuenta';
  END IF;

  IF EXISTS (SELECT 1 FROM public.table_orders WHERE id=_order_id AND bill_requested_at IS NOT NULL) THEN
    SELECT id INTO _call_id FROM public.waiter_calls
    WHERE table_id=_table_id AND is_bill_request=true AND status IN ('pending','accepted')
    ORDER BY created_at DESC LIMIT 1;
    RETURN _call_id;
  END IF;

  UPDATE public.table_orders SET bill_requested_at=now() WHERE id=_order_id;

  SELECT id INTO _call_id FROM public.waiter_calls
  WHERE table_id=_table_id AND status IN ('pending','accepted')
  ORDER BY created_at DESC LIMIT 1;
  IF _call_id IS NOT NULL THEN
    UPDATE public.waiter_calls SET is_bill_request=true WHERE id=_call_id;
    RETURN _call_id;
  END IF;

  INSERT INTO public.waiter_calls (tenant_id,branch_id,table_id,is_bill_request)
  VALUES (_tenant_id,_branch_id,_table_id,true)
  RETURNING id INTO _call_id;
  RETURN _call_id;
END;
$$;

REVOKE ALL ON FUNCTION public.request_table_bill(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_table_bill(uuid,uuid,uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.cancel_table_bill_request(_order_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE _o public.table_orders; _actor uuid := public.current_app_user_id();
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION 'No autenticado'; END IF;
  SELECT * INTO _o FROM public.table_orders WHERE id=_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comanda no encontrada'; END IF;
  IF NOT public.has_branch_role(_actor,_o.tenant_id,_o.branch_id,ARRAY['owner','admin','manager','waiter']::public.app_role[]) THEN
    RAISE EXCEPTION 'No tienes permiso para reabrir esta comanda';
  END IF;
  IF _o.status <> 'open' THEN RAISE EXCEPTION 'Solo se puede reabrir una comanda abierta'; END IF;
  UPDATE public.table_orders SET bill_requested_at=NULL WHERE id=_order_id;
  UPDATE public.waiter_calls SET status='cancelled',is_bill_request=false
  WHERE table_id=_o.table_id AND is_bill_request=true AND status IN ('pending','accepted');
END;
$$;
REVOKE ALL ON FUNCTION public.cancel_table_bill_request(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_table_bill_request(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_table_order_item_insert_after_bill()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.table_orders WHERE id=NEW.order_id AND bill_requested_at IS NOT NULL) THEN
    RAISE EXCEPTION 'La cuenta ya fue solicitada. Pide al camarero que reabra la comanda para agregar productos.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_table_order_item_bill_lock ON public.table_order_items;
CREATE TRIGGER trg_table_order_item_bill_lock BEFORE INSERT ON public.table_order_items
FOR EACH ROW EXECUTE FUNCTION public.guard_table_order_item_insert_after_bill();

CREATE OR REPLACE FUNCTION public.checkout_table_order(
  _order_id uuid,_payments jsonb,_tip_amount numeric DEFAULT 0,_discount_total numeric DEFAULT 0,
  _coupon_code text DEFAULT NULL,_client_mutation_id text DEFAULT NULL
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _o public.table_orders; _user_id uuid:=public.current_app_user_id(); _sale_id uuid; _items jsonb; _dev_mode boolean;
BEGIN
  IF _user_id IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO _o FROM public.table_orders WHERE id=_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF NOT public.has_branch_role(_user_id,_o.tenant_id,_o.branch_id,ARRAY['owner','admin','manager','cashier','waiter']::public.app_role[]) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  IF _o.status NOT IN ('open','sent_to_cashier') THEN RAISE EXCEPTION 'Order not payable'; END IF;
  IF _o.status='open' AND _o.bill_requested_at IS NULL THEN RAISE EXCEPTION 'El cliente todavía no ha solicitado la cuenta'; END IF;

  SELECT dev_mode INTO _dev_mode FROM public.tenants WHERE id=_o.tenant_id;
  IF COALESCE(_dev_mode,false) THEN
    UPDATE public.table_order_items SET status='dispatched'
    WHERE order_id=_order_id AND status IN ('pending','preparing','ready');
  ELSE
    UPDATE public.table_order_items SET status='cancelled'
    WHERE order_id=_order_id AND status='pending';
  END IF;
  PERFORM public.recalc_table_order(_order_id);

  SELECT jsonb_agg(jsonb_build_object('product_id',product_id,'quantity',quantity,'unit_price',unit_price,
    'tax_rate',tax_rate,'discount',discount,'modifiers',modifiers))
  INTO _items FROM public.table_order_items WHERE order_id=_order_id AND status='dispatched';
  IF _items IS NULL OR jsonb_array_length(_items)=0 THEN RAISE EXCEPTION 'La mesa no tiene items despachados para cobrar'; END IF;

  _sale_id:=public.checkout_sale(_o.tenant_id,_o.branch_id,_items,_payments,_discount_total,
    COALESCE(_o.notes,'') || ' [Mesa]',NULL,'tables'::public.sales_channel,_tip_amount,_coupon_code,
    COALESCE(_client_mutation_id,'table:' || _order_id::text));

  UPDATE public.table_orders SET status='closed',closed_at=now(),sale_id=_sale_id,bill_requested_at=NULL WHERE id=_order_id;
  UPDATE public.waiter_calls SET status='attended',is_bill_request=false,attended_at=now(),attended_by=_user_id
  WHERE table_id=_o.table_id AND is_bill_request=true AND status IN ('pending','accepted');
  UPDATE public.tables SET status='available' WHERE id=_o.table_id;
  RETURN _sale_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.start_preparing_table_item(_item_id uuid)
RETURNS public.table_order_items LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _it public.table_order_items; _o public.table_orders; _actor uuid:=public.current_app_user_id();
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO _it FROM public.table_order_items WHERE id=_item_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item not found'; END IF;
  SELECT * INTO _o FROM public.table_orders WHERE id=_it.order_id;
  IF NOT public.has_branch_role(_actor,_o.tenant_id,_o.branch_id,ARRAY['owner','admin','manager','kitchen']::public.app_role[]) THEN RAISE EXCEPTION 'Solo cocina puede iniciar la preparación'; END IF;
  IF _o.status <> 'open' THEN RAISE EXCEPTION 'La comanda no está abierta'; END IF;
  IF _it.status='cancelled' THEN RAISE EXCEPTION 'Item cancelado'; END IF;
  IF _it.status IN ('preparing','ready','dispatched') THEN RETURN _it; END IF;
  UPDATE public.table_order_items SET status='preparing',started_at=COALESCE(started_at,now())
  WHERE id=_item_id RETURNING * INTO _it;
  RETURN _it;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_table_item_ready(_item_id uuid)
RETURNS public.table_order_items LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _it public.table_order_items; _o public.table_orders; _actor uuid:=public.current_app_user_id();
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO _it FROM public.table_order_items WHERE id=_item_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item not found'; END IF;
  SELECT * INTO _o FROM public.table_orders WHERE id=_it.order_id;
  IF NOT public.has_branch_role(_actor,_o.tenant_id,_o.branch_id,ARRAY['owner','admin','manager','kitchen']::public.app_role[]) THEN RAISE EXCEPTION 'Solo cocina puede marcar productos como listos'; END IF;
  IF _o.status <> 'open' THEN RAISE EXCEPTION 'La comanda no está abierta'; END IF;
  IF _it.status='cancelled' THEN RAISE EXCEPTION 'Item cancelado'; END IF;
  IF _it.status IN ('ready','dispatched') THEN RETURN _it; END IF;
  UPDATE public.table_order_items SET status='ready',started_at=COALESCE(started_at,now()),ready_at=COALESCE(ready_at,now())
  WHERE id=_item_id RETURNING * INTO _it;
  RETURN _it;
END;
$$;

CREATE OR REPLACE FUNCTION public.dispatch_table_item(_item_id uuid)
RETURNS public.table_order_items LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _it public.table_order_items; _o public.table_orders; _actor uuid:=public.current_app_user_id(); _comp record;
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO _it FROM public.table_order_items WHERE id=_item_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item not found'; END IF;
  SELECT * INTO _o FROM public.table_orders WHERE id=_it.order_id;
  IF NOT public.has_branch_role(_actor,_o.tenant_id,_o.branch_id,ARRAY['owner','admin','manager','waiter']::public.app_role[]) THEN RAISE EXCEPTION 'Solo el camarero puede marcar productos como servidos'; END IF;
  IF _o.status <> 'open' THEN RAISE EXCEPTION 'La comanda no está abierta'; END IF;
  IF _it.status NOT IN ('ready','dispatched') THEN RAISE EXCEPTION 'El producto debe estar listo antes de servirlo'; END IF;
  IF _it.status='dispatched' THEN RETURN _it; END IF;
  IF _it.product_type IN ('simple','production','combo') THEN
    PERFORM public.apply_inventory_movement(_o.tenant_id,_o.branch_id,_it.product_id,'sale',_it.quantity,'Mesa dispatch','table_order',_o.id,_actor);
  ELSIF _it.product_type='composite' THEN
    FOR _comp IN SELECT component_product_id,quantity,COALESCE(waste_pct,0) AS waste_pct FROM public.product_components WHERE parent_product_id=_it.product_id
    LOOP
      PERFORM public.apply_inventory_movement(_o.tenant_id,_o.branch_id,_comp.component_product_id,'consumption',
        _comp.quantity*_it.quantity*(1+_comp.waste_pct/100.0),'Mesa dispatch composite','table_order',_o.id,_actor);
    END LOOP;
  END IF;
  UPDATE public.table_order_items SET status='dispatched',dispatched_at=now(),dispatched_by=_actor
  WHERE id=_item_id RETURNING * INTO _it;
  RETURN _it;
END;
$$;

CREATE OR REPLACE FUNCTION public.undispatch_table_item(_item_id uuid)
RETURNS public.table_order_items LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _it public.table_order_items; _o public.table_orders; _actor uuid:=public.current_app_user_id(); _comp record;
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO _it FROM public.table_order_items WHERE id=_item_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item not found'; END IF;
  SELECT * INTO _o FROM public.table_orders WHERE id=_it.order_id;
  IF NOT public.has_branch_role(_actor,_o.tenant_id,_o.branch_id,ARRAY['owner','admin','manager','waiter']::public.app_role[]) THEN RAISE EXCEPTION 'Solo el camarero puede revertir un producto servido'; END IF;
  IF _it.status <> 'dispatched' THEN RETURN _it; END IF;
  IF _it.product_type IN ('simple','production','combo') THEN
    PERFORM public.apply_inventory_movement(_o.tenant_id,_o.branch_id,_it.product_id,'return',_it.quantity,'Mesa undispatch','table_order',_o.id,_actor);
  ELSIF _it.product_type='composite' THEN
    FOR _comp IN SELECT component_product_id,quantity,COALESCE(waste_pct,0) AS waste_pct FROM public.product_components WHERE parent_product_id=_it.product_id
    LOOP
      PERFORM public.apply_inventory_movement(_o.tenant_id,_o.branch_id,_comp.component_product_id,'return',
        _comp.quantity*_it.quantity*(1+_comp.waste_pct/100.0),'Mesa undispatch composite','table_order',_o.id,_actor);
    END LOOP;
  END IF;
  UPDATE public.table_order_items SET status='ready',dispatched_at=NULL,dispatched_by=NULL
  WHERE id=_item_id RETURNING * INTO _it;
  RETURN _it;
END;
$$;

CREATE OR REPLACE FUNCTION public.send_table_order_to_cashier(_order_id uuid)
RETURNS public.table_orders LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _o public.table_orders; _actor uuid:=public.current_app_user_id();
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO _o FROM public.table_orders WHERE id=_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF NOT public.has_branch_role(_actor,_o.tenant_id,_o.branch_id,ARRAY['owner','admin','manager','waiter']::public.app_role[]) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  IF _o.status <> 'open' THEN RAISE EXCEPTION 'Order is not open'; END IF;
  IF _o.bill_requested_at IS NULL THEN RAISE EXCEPTION 'El cliente todavía no ha solicitado la cuenta'; END IF;
  PERFORM public.recalc_table_order(_order_id);
  UPDATE public.table_orders SET status='sent_to_cashier',sent_at=now() WHERE id=_order_id RETURNING * INTO _o;
  RETURN _o;
END;
$$;