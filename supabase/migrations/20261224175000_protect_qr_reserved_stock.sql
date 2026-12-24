-- Keep reserved QR units unavailable to POS, transfers, waste and direct stock adjustments.
CREATE OR REPLACE FUNCTION public.guard_stock_against_qr_reservations()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE _reserved numeric := 0;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT COALESCE(SUM(quantity),0) INTO _reserved
    FROM public.qr_inventory_reservations
    WHERE inventory_center_id=OLD.inventory_center_id
      AND product_id=OLD.product_id AND released_at IS NULL;
    IF _reserved>0 THEN RAISE EXCEPTION 'No se puede eliminar stock reservado para pedidos QR'; END IF;
    RETURN OLD;
  END IF;
  IF NEW.quantity<OLD.quantity
     OR NEW.inventory_center_id IS DISTINCT FROM OLD.inventory_center_id
     OR NEW.product_id IS DISTINCT FROM OLD.product_id THEN
    SELECT COALESCE(SUM(quantity),0) INTO _reserved
    FROM public.qr_inventory_reservations
    WHERE inventory_center_id=OLD.inventory_center_id
      AND product_id=OLD.product_id AND released_at IS NULL;
    IF NEW.inventory_center_id IS DISTINCT FROM OLD.inventory_center_id
       OR NEW.product_id IS DISTINCT FROM OLD.product_id
       OR NEW.quantity<_reserved THEN
      RAISE EXCEPTION 'Hay % unidades reservadas para pedidos QR; no se puede reducir el stock por debajo de esa cantidad',_reserved;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_stock_against_qr_reservations() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_stock_against_qr_reservations ON public.inventory_stocks;
CREATE TRIGGER trg_guard_stock_against_qr_reservations
BEFORE UPDATE OF quantity, inventory_center_id, product_id OR DELETE
ON public.inventory_stocks
FOR EACH ROW EXECUTE FUNCTION public.guard_stock_against_qr_reservations();

REVOKE ALL ON FUNCTION public.broadcast_qr_stock_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_qr_inventory_reservation_on_cancel() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.dispatch_table_item(_item_id uuid)
RETURNS public.table_order_items LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _it public.table_order_items; _o public.table_orders;
  _actor uuid:=public.current_app_user_id(); _reservation record;
  _has_reservation boolean:=false;
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO _it FROM public.table_order_items WHERE id=_item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item not found'; END IF;
  SELECT * INTO _o FROM public.table_orders WHERE id=_it.order_id;
  IF NOT public.has_branch_role(_actor,_o.tenant_id,_o.branch_id,ARRAY['owner','admin','manager','waiter']::public.app_role[]) THEN
    RAISE EXCEPTION 'Solo el camarero puede marcar productos como servidos';
  END IF;
  IF _o.status<>'open' THEN RAISE EXCEPTION 'La comanda no está abierta'; END IF;
  IF _it.status NOT IN ('ready','dispatched') THEN RAISE EXCEPTION 'El producto debe estar listo antes de servirlo'; END IF;
  IF _it.status='dispatched' THEN RETURN _it; END IF;

  FOR _reservation IN SELECT r.* FROM public.qr_inventory_reservations r
    WHERE r.table_order_item_id=_item_id AND r.released_at IS NULL FOR UPDATE
  LOOP
    UPDATE public.qr_inventory_reservations SET released_at=now() WHERE id=_reservation.id;
    UPDATE public.inventory_stocks SET quantity=quantity-_reservation.quantity,updated_at=now()
    WHERE inventory_center_id=_reservation.inventory_center_id
      AND product_id=_reservation.product_id AND quantity>=_reservation.quantity;
    IF NOT FOUND THEN RAISE EXCEPTION 'El inventario reservado cambió. Actualiza el pedido y vuelve a intentarlo.'; END IF;
    INSERT INTO public.inventory_movements(tenant_id,branch_id,inventory_center_id,product_id,
      movement_type,quantity,reason,reference_type,reference_id,user_id)
    VALUES(_reservation.tenant_id,_reservation.branch_id,_reservation.inventory_center_id,
      _reservation.product_id,'sale'::public.movement_type,_reservation.quantity,
      'Pedido QR servido','table_order',_o.id,_actor);
    _has_reservation:=true;
  END LOOP;

  IF NOT _has_reservation THEN
    IF _it.product_type IN ('simple','production','combo') THEN
      PERFORM public.apply_inventory_movement(_o.tenant_id,_o.branch_id,_it.product_id,'sale',
        _it.quantity,'Mesa dispatch','table_order',_o.id,_actor);
    ELSIF _it.product_type='composite' THEN
      RAISE EXCEPTION 'No existe una reserva de inventario para este producto QR';
    END IF;
  END IF;
  UPDATE public.table_order_items SET status='dispatched',dispatched_at=now(),dispatched_by=_actor
  WHERE id=_item_id RETURNING * INTO _it;
  RETURN _it;
END;
$function$;
