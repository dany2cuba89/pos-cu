-- Enforce served items before table cashier handoff and payment.
CREATE OR REPLACE FUNCTION public.send_table_order_to_cashier(_order_id uuid)
RETURNS public.table_orders LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _o public.table_orders; _actor uuid:=public.current_app_user_id();
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO _o FROM public.table_orders WHERE id=_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF NOT public.has_branch_role(_actor,_o.tenant_id,_o.branch_id,ARRAY['owner','admin','manager','waiter']::public.app_role[]) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  IF _o.status <> 'open' THEN RAISE EXCEPTION 'La comanda no está abierta'; END IF;
  IF _o.bill_requested_at IS NULL THEN RAISE EXCEPTION 'El cliente todavía no ha solicitado la cuenta'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.table_order_items WHERE order_id=_order_id AND status='dispatched') THEN
    RAISE EXCEPTION 'No hay productos servidos para enviar a caja';
  END IF;
  IF EXISTS (SELECT 1 FROM public.table_order_items WHERE order_id=_order_id AND status NOT IN ('dispatched','cancelled')) THEN
    RAISE EXCEPTION 'No se puede enviar a caja: todavía hay productos sin servir';
  END IF;
  PERFORM public.recalc_table_order(_order_id);
  UPDATE public.table_orders SET status='sent_to_cashier',sent_at=now() WHERE id=_order_id RETURNING * INTO _o;
  RETURN _o;
END;
$$;

CREATE OR REPLACE FUNCTION public.checkout_table_order(
  _order_id uuid,_payments jsonb,_tip_amount numeric DEFAULT 0,_discount_total numeric DEFAULT 0,
  _coupon_code text DEFAULT NULL,_client_mutation_id text DEFAULT NULL
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _o public.table_orders; _user_id uuid:=public.current_app_user_id(); _sale_id uuid; _items jsonb;
BEGIN
  IF _user_id IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO _o FROM public.table_orders WHERE id=_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF NOT public.has_branch_role(_user_id,_o.tenant_id,_o.branch_id,ARRAY['owner','admin','manager','cashier','waiter']::public.app_role[]) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  IF _o.status <> 'sent_to_cashier' THEN RAISE EXCEPTION 'La comanda debe estar enviada a caja para poder cobrar'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.table_order_items WHERE order_id=_order_id AND status='dispatched') THEN
    RAISE EXCEPTION 'La mesa no tiene productos servidos para cobrar';
  END IF;
  IF EXISTS (SELECT 1 FROM public.table_order_items WHERE order_id=_order_id AND status NOT IN ('dispatched','cancelled')) THEN
    RAISE EXCEPTION 'No se puede cobrar: todavía hay productos sin servir';
  END IF;
  PERFORM public.recalc_table_order(_order_id);
  SELECT jsonb_agg(jsonb_build_object('product_id',product_id,'quantity',quantity,'unit_price',unit_price,
    'tax_rate',tax_rate,'discount',discount,'modifiers',modifiers))
  INTO _items FROM public.table_order_items WHERE order_id=_order_id AND status='dispatched';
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

CREATE OR REPLACE FUNCTION public.undispatch_table_item(_item_id uuid)
RETURNS public.table_order_items LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _it public.table_order_items; _o public.table_orders; _actor uuid:=public.current_app_user_id(); _comp record;
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO _it FROM public.table_order_items WHERE id=_item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item not found'; END IF;
  SELECT * INTO _o FROM public.table_orders WHERE id=_it.order_id FOR UPDATE;
  IF NOT public.has_branch_role(_actor,_o.tenant_id,_o.branch_id,ARRAY['owner','admin','manager','waiter']::public.app_role[]) THEN
    RAISE EXCEPTION 'Solo el camarero puede revertir un producto servido';
  END IF;
  IF _o.status <> 'open' THEN RAISE EXCEPTION 'No se puede revertir un producto después de enviar la comanda a caja'; END IF;
  IF _it.status <> 'dispatched' THEN RETURN _it; END IF;
  IF _it.product_type IN ('simple','production','combo') THEN
    PERFORM public.apply_inventory_movement(_o.tenant_id,_o.branch_id,_it.product_id,'return',_it.quantity,'Mesa undispatch','table_order',_o.id,_actor);
  ELSIF _it.product_type='composite' THEN
    FOR _comp IN SELECT component_product_id,quantity,COALESCE(waste_pct,0) AS waste_pct
      FROM public.product_components WHERE parent_product_id=_it.product_id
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
