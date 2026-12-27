-- Resolve overloaded apply_inventory_movement calls in table item dispatch/undispatch.
-- The 10-argument inventory-center overload has a default final argument, so
-- 9-argument calls are ambiguous with the legacy 9-argument overload.
CREATE OR REPLACE FUNCTION public.dispatch_table_item(_item_id uuid)
RETURNS public.table_order_items
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _it public.table_order_items;
  _o public.table_orders;
  _actor uuid := public.current_app_user_id();
  _reservation record;
  _has_reservation boolean := false;
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO _it FROM public.table_order_items WHERE id = _item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item not found'; END IF;
  SELECT * INTO _o FROM public.table_orders WHERE id = _it.order_id FOR UPDATE;
  IF NOT public.has_branch_role(_actor, _o.tenant_id, _o.branch_id, ARRAY['owner','admin','manager','waiter']::public.app_role[]) THEN
    RAISE EXCEPTION 'Solo el camarero puede marcar productos como servidos';
  END IF;
  IF _o.status NOT IN ('open', 'sent_to_cashier') THEN RAISE EXCEPTION 'La comanda no está abierta ni pendiente de cobro'; END IF;
  IF _it.status NOT IN ('ready', 'dispatched') THEN RAISE EXCEPTION 'El producto debe estar listo antes de servirlo'; END IF;
  IF _it.status = 'dispatched' THEN RETURN _it; END IF;
  FOR _reservation IN
    SELECT r.* FROM public.qr_inventory_reservations r WHERE r.table_order_item_id = _item_id AND r.released_at IS NULL FOR UPDATE
  LOOP
    UPDATE public.qr_inventory_reservations SET released_at = now() WHERE id = _reservation.id;
    UPDATE public.inventory_stocks SET quantity = quantity - _reservation.quantity, updated_at = now()
    WHERE inventory_center_id = _reservation.inventory_center_id AND product_id = _reservation.product_id AND quantity >= _reservation.quantity;
    IF NOT FOUND THEN RAISE EXCEPTION 'El inventario reservado cambió. Actualiza el pedido y vuelve a intentarlo.'; END IF;
    INSERT INTO public.inventory_movements
      (tenant_id, branch_id, inventory_center_id, product_id, movement_type, quantity, reason, reference_type, reference_id, user_id)
    VALUES (_reservation.tenant_id, _reservation.branch_id, _reservation.inventory_center_id, _reservation.product_id,
      'sale'::public.movement_type, _reservation.quantity, 'Pedido QR', 'table_order', _o.id, _actor);
    _has_reservation := true;
  END LOOP;
  IF NOT _has_reservation THEN
    IF _it.product_type IN ('simple','production','combo') THEN
      PERFORM public.apply_inventory_movement(_o.tenant_id, _o.branch_id, _it.product_id,
        'sale'::public.movement_type, _it.quantity, 'Mesa dispatch'::text, 'table_order'::text, _o.id, _actor, NULL::uuid);
    ELSIF _it.product_type = 'composite' THEN
      RAISE EXCEPTION 'No existe una reserva de inventario para este producto QR';
    END IF;
  END IF;
  UPDATE public.table_order_items SET status='dispatched', dispatched_at=now(), dispatched_by=_actor
  WHERE id=_item_id RETURNING * INTO _it;
  RETURN _it;
END;
$function$;

CREATE OR REPLACE FUNCTION public.undispatch_table_item(_item_id uuid)
RETURNS public.table_order_items
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _it public.table_order_items;
  _o public.table_orders;
  _actor uuid := public.current_app_user_id();
  _comp record;
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO _it FROM public.table_order_items WHERE id = _item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item not found'; END IF;
  SELECT * INTO _o FROM public.table_orders WHERE id = _it.order_id FOR UPDATE;
  IF NOT public.has_branch_role(_actor, _o.tenant_id, _o.branch_id, ARRAY['owner','admin','manager','waiter']::public.app_role[]) THEN
    RAISE EXCEPTION 'Solo el camarero puede revertir un producto servido';
  END IF;
  IF _o.status <> 'open' THEN RAISE EXCEPTION 'No se puede revertir un producto después de enviar la comanda a caja'; END IF;
  IF _it.status <> 'dispatched' THEN RETURN _it; END IF;
  IF _it.product_type IN ('simple','production','combo') THEN
    PERFORM public.apply_inventory_movement(_o.tenant_id, _o.branch_id, _it.product_id,
      'return'::public.movement_type, _it.quantity, 'Mesa undispatch'::text, 'table_order'::text, _o.id, _actor, NULL::uuid);
  ELSIF _it.product_type = 'composite' THEN
    FOR _comp IN SELECT component_product_id, quantity, COALESCE(waste_pct,0) AS waste_pct
      FROM public.product_components WHERE parent_product_id = _it.product_id
    LOOP
      PERFORM public.apply_inventory_movement(_o.tenant_id, _o.branch_id, _comp.component_product_id,
        'return'::public.movement_type, _comp.quantity * _it.quantity * (1 + _comp.waste_pct / 100.0),
        'Mesa undispatch composite'::text, 'table_order'::text, _o.id, _actor, NULL::uuid);
    END LOOP;
  END IF;
  UPDATE public.table_order_items SET status='ready', dispatched_at=NULL, dispatched_by=NULL
  WHERE id=_item_id RETURNING * INTO _it;
  RETURN _it;
END;
$function$;
