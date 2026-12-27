CREATE OR REPLACE FUNCTION public.dispatch_table_item(_item_id uuid)
 RETURNS table_order_items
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
  _reserved_total numeric := 0;
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT o.* INTO _o
  FROM public.table_orders o
  JOIN public.table_order_items i ON i.order_id = o.id
  WHERE i.id = _item_id
  FOR UPDATE OF o;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item not found'; END IF;

  SELECT * INTO _it FROM public.table_order_items WHERE id = _item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item not found'; END IF;

  IF NOT public.has_branch_role(
    _actor, _o.tenant_id, _o.branch_id,
    ARRAY['owner','admin','manager','waiter']::public.app_role[]
  ) THEN
    RAISE EXCEPTION 'Solo el camarero puede marcar productos como servidos';
  END IF;

  IF _o.status NOT IN ('open', 'sent_to_cashier') THEN
    RAISE EXCEPTION 'La comanda no está abierta ni pendiente de cobro';
  END IF;
  IF _it.status NOT IN ('ready', 'dispatched') THEN
    RAISE EXCEPTION 'El producto debe estar listo antes de servirlo';
  END IF;
  IF _it.status = 'dispatched' THEN RETURN _it; END IF;

  IF _it.product_type::text IN ('simple','production','combo','composite') THEN
    SELECT COALESCE(SUM(quantity), 0) INTO _reserved_total
    FROM public.qr_inventory_reservations
    WHERE table_order_item_id = _item_id AND released_at IS NULL;

    IF _reserved_total <> _it.quantity THEN
      -- Compatibility for pre-reservation orders: acquire the reservation
      -- atomically at dispatch time if stock has since been replenished.
      PERFORM public.reserve_qr_table_item_inventory(
        _o.tenant_id, _o.branch_id, _it.product_id, _it.quantity, _item_id
      );
      SELECT COALESCE(SUM(quantity), 0) INTO _reserved_total
      FROM public.qr_inventory_reservations
      WHERE table_order_item_id = _item_id AND released_at IS NULL;
    END IF;

    IF _reserved_total <> _it.quantity THEN
      RAISE EXCEPTION 'Este producto no tiene una reserva completa. No se puede marcar como servido; revisa las existencias de la sucursal.';
    END IF;

    FOR _reservation IN
      SELECT r.*
      FROM public.qr_inventory_reservations r
      WHERE r.table_order_item_id = _item_id AND r.released_at IS NULL
      ORDER BY r.inventory_center_id
      FOR UPDATE
    LOOP
      UPDATE public.qr_inventory_reservations
         SET released_at = now()
       WHERE id = _reservation.id;

      UPDATE public.inventory_stocks
         SET quantity = quantity - _reservation.quantity,
             updated_at = now()
       WHERE inventory_center_id = _reservation.inventory_center_id
         AND product_id = _reservation.product_id
         AND quantity >= _reservation.quantity;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'El inventario reservado cambió. Actualiza el pedido y vuelve a intentarlo.';
      END IF;

      INSERT INTO public.inventory_movements
        (tenant_id, branch_id, inventory_center_id, product_id, movement_type,
         quantity, reason, reference_type, reference_id, user_id)
      VALUES
        (_reservation.tenant_id, _reservation.branch_id, _reservation.inventory_center_id,
         _reservation.product_id, 'sale'::public.movement_type, _reservation.quantity,
         'Pedido de mesa servido', 'table_order', _o.id, _actor);
      _has_reservation := true;
    END LOOP;

    IF NOT _has_reservation THEN
      RAISE EXCEPTION 'No existe una reserva de inventario para este producto';
    END IF;
  END IF;

  UPDATE public.table_order_items
     SET status='dispatched', dispatched_at=now(), dispatched_by=_actor
   WHERE id=_item_id
   RETURNING * INTO _it;
  RETURN _it;
END;
$function$
;
