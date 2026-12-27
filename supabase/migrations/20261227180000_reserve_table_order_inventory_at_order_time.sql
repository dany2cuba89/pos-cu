-- Reserve inventory for every stock-managed table item at the moment it is added.
-- Reservations are per item and inventory center; dispatch converts them into stock outflows.
CREATE OR REPLACE FUNCTION public.reserve_qr_table_item_inventory(
  _tenant_id uuid,
  _branch_id uuid,
  _product_id uuid,
  _quantity numeric,
  _item_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _stock record;
  _item public.table_order_items;
  _order public.table_orders;
  _remaining numeric := _quantity;
  _center_available numeric;
  _reserved numeric;
  _allocated numeric;
  _total_available numeric := 0;
  _product_name text;
BEGIN
  IF _quantity IS NULL OR _quantity <= 0 THEN
    RAISE EXCEPTION 'Cantidad inválida';
  END IF;

  SELECT i.* INTO _item
  FROM public.table_order_items i
  WHERE i.id = _item_id
    AND i.tenant_id = _tenant_id
    AND i.product_id = _product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El artículo no pertenece a esta comanda o sucursal';
  END IF;

  SELECT o.* INTO _order
  FROM public.table_orders o
  WHERE o.id = _item.order_id
    AND o.tenant_id = _tenant_id
    AND o.branch_id = _branch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El artículo no pertenece a esta comanda o sucursal';
  END IF;

  IF _order.status NOT IN ('open', 'sent_to_cashier')
     OR _item.status IN ('cancelled', 'dispatched')
     OR _item.product_type::text NOT IN ('simple','production','combo','composite') THEN
    UPDATE public.qr_inventory_reservations
       SET released_at = COALESCE(released_at, now())
     WHERE table_order_item_id = _item_id AND released_at IS NULL;
    RETURN;
  END IF;

  SELECT name INTO _product_name
  FROM public.products
  WHERE id = _product_id AND tenant_id = _tenant_id AND status = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto no disponible';
  END IF;

  -- Serialize reservations within this branch, including products with no stock row yet.
  PERFORM 1
  FROM public.inventory_centers
  WHERE tenant_id = _tenant_id AND branch_id = _branch_id AND status = 'active'
  ORDER BY id
  FOR UPDATE;

  -- Rebuild this item's allocation atomically. If the new quantity cannot be met,
  -- the exception rolls back both this release and the caller's item change.
  UPDATE public.qr_inventory_reservations
     SET released_at = now()
   WHERE table_order_item_id = _item_id AND released_at IS NULL;

  FOR _stock IN
    SELECT s.id, s.inventory_center_id, s.quantity, ic.name
    FROM public.inventory_stocks s
    JOIN public.inventory_centers ic
      ON ic.id = s.inventory_center_id
     AND ic.branch_id = s.branch_id
     AND ic.tenant_id = _tenant_id
     AND ic.status = 'active'
    WHERE s.tenant_id = _tenant_id
      AND s.branch_id = _branch_id
      AND s.product_id = _product_id
    ORDER BY (ic.name = 'Bodega Principal') DESC, ic.created_at, ic.id
    FOR UPDATE OF s
  LOOP
    SELECT COALESCE(SUM(r.quantity), 0) INTO _reserved
    FROM public.qr_inventory_reservations r
    WHERE r.inventory_center_id = _stock.inventory_center_id
      AND r.product_id = _product_id
      AND r.released_at IS NULL;
    _center_available := GREATEST(_stock.quantity - _reserved, 0);
    _total_available := _total_available + _center_available;
  END LOOP;

  IF _total_available < _quantity THEN
    RAISE EXCEPTION 'Stock insuficiente de %: disponibles %, solicitados %',
      _product_name, _total_available, _quantity;
  END IF;

  FOR _stock IN
    SELECT s.id, s.inventory_center_id, s.quantity, ic.name
    FROM public.inventory_stocks s
    JOIN public.inventory_centers ic
      ON ic.id = s.inventory_center_id
     AND ic.branch_id = s.branch_id
     AND ic.tenant_id = _tenant_id
     AND ic.status = 'active'
    WHERE s.tenant_id = _tenant_id
      AND s.branch_id = _branch_id
      AND s.product_id = _product_id
    ORDER BY (ic.name = 'Bodega Principal') DESC, ic.created_at, ic.id
    FOR UPDATE OF s
  LOOP
    SELECT COALESCE(SUM(r.quantity), 0) INTO _reserved
    FROM public.qr_inventory_reservations r
    WHERE r.inventory_center_id = _stock.inventory_center_id
      AND r.product_id = _product_id
      AND r.released_at IS NULL;
    _center_available := GREATEST(_stock.quantity - _reserved, 0);
    _allocated := LEAST(_remaining, _center_available);
    IF _allocated > 0 THEN
      INSERT INTO public.qr_inventory_reservations
        (tenant_id, branch_id, product_id, table_order_item_id, inventory_center_id, quantity)
      VALUES
        (_tenant_id, _branch_id, _product_id, _item_id, _stock.inventory_center_id, _allocated);
      _remaining := _remaining - _allocated;
    END IF;
    EXIT WHEN _remaining <= 0;
  END LOOP;

  IF _remaining > 0 THEN
    RAISE EXCEPTION 'No hay inventario suficiente para %', _product_name;
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.sync_table_item_inventory_reservation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _order public.table_orders;
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE public.qr_inventory_reservations
       SET released_at = COALESCE(released_at, now())
     WHERE table_order_item_id = OLD.id AND released_at IS NULL;
    RETURN OLD;
  END IF;

  SELECT * INTO _order
  FROM public.table_orders
  WHERE id = NEW.order_id;

  IF NOT FOUND
     OR _order.status NOT IN ('open', 'sent_to_cashier')
     OR NEW.status IN ('cancelled', 'dispatched')
     OR NEW.product_type::text NOT IN ('simple','production','combo','composite') THEN
    UPDATE public.qr_inventory_reservations
       SET released_at = COALESCE(released_at, now())
     WHERE table_order_item_id = NEW.id AND released_at IS NULL;
    RETURN NEW;
  END IF;

  PERFORM public.reserve_qr_table_item_inventory(
    NEW.tenant_id,
    _order.branch_id,
    NEW.product_id,
    NEW.quantity,
    NEW.id
  );
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_sync_table_item_inventory_reservation ON public.table_order_items;
CREATE TRIGGER trg_sync_table_item_inventory_reservation
AFTER INSERT OR UPDATE OF quantity, status OR DELETE
ON public.table_order_items
FOR EACH ROW
EXECUTE FUNCTION public.sync_table_item_inventory_reservation();

CREATE OR REPLACE FUNCTION public.release_table_order_inventory_reservations()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.status IN ('cancelled', 'closed') AND OLD.status IS DISTINCT FROM NEW.status THEN
    IF NEW.status = 'cancelled' THEN
      UPDATE public.table_order_items
         SET status = 'cancelled'
       WHERE order_id = NEW.id
         AND status NOT IN ('cancelled', 'dispatched');
    END IF;

    UPDATE public.qr_inventory_reservations
       SET released_at = COALESCE(released_at, now())
     WHERE table_order_item_id IN (
       SELECT id FROM public.table_order_items WHERE order_id = NEW.id
     )
       AND released_at IS NULL;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_release_table_order_inventory_reservations ON public.table_orders;
CREATE TRIGGER trg_release_table_order_inventory_reservations
AFTER UPDATE OF status ON public.table_orders
FOR EACH ROW
EXECUTE FUNCTION public.release_table_order_inventory_reservations();

-- Do not allow clients to mark an item served by directly editing its status.
-- dispatch_table_item runs as the function owner and performs the stock movement first.
CREATE OR REPLACE FUNCTION public.guard_table_order_item_status_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  _o public.table_orders;
  _actor uuid := public.current_app_user_id();
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status OR current_user = 'postgres' THEN
    RETURN NEW;
  END IF;

  SELECT * INTO _o FROM public.table_orders WHERE id = NEW.order_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comanda no encontrada'; END IF;

  IF NEW.status IN ('preparing','ready') THEN
    IF NOT public.has_branch_role(_actor,_o.tenant_id,_o.branch_id,ARRAY['owner','admin','manager','kitchen']::public.app_role[]) THEN
      RAISE EXCEPTION 'Solo cocina puede cambiar el estado de preparación';
    END IF;
    IF _o.status <> 'open' THEN RAISE EXCEPTION 'La comanda no está abierta'; END IF;
  ELSIF NEW.status = 'dispatched' THEN
    RAISE EXCEPTION 'Marca el producto como servido usando la acción de servido';
  ELSIF NEW.status = 'cancelled' THEN
    IF NOT public.has_branch_role(_actor,_o.tenant_id,_o.branch_id,ARRAY['owner','admin','manager','waiter']::public.app_role[]) THEN
      RAISE EXCEPTION 'No tienes permiso para cancelar este producto';
    END IF;
  ELSE
    RAISE EXCEPTION 'El estado solo puede cambiarse mediante una acción autorizada';
  END IF;

  RETURN NEW;
END;
$function$;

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
  _reserved_total numeric := 0;
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT * INTO _it FROM public.table_order_items WHERE id = _item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item not found'; END IF;
  SELECT * INTO _o FROM public.table_orders WHERE id = _it.order_id FOR UPDATE;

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
  _reservation record;
  _latest_batch timestamptz;
  _has_history boolean := false;
  _comp record;
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT * INTO _it FROM public.table_order_items WHERE id = _item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item not found'; END IF;
  SELECT * INTO _o FROM public.table_orders WHERE id = _it.order_id FOR UPDATE;

  IF NOT public.has_branch_role(
    _actor, _o.tenant_id, _o.branch_id,
    ARRAY['owner','admin','manager','waiter']::public.app_role[]
  ) THEN
    RAISE EXCEPTION 'Solo el camarero puede revertir un producto servido';
  END IF;

  IF _o.status <> 'open' THEN
    RAISE EXCEPTION 'No se puede revertir un producto después de enviar la comanda a caja';
  END IF;
  IF _it.status <> 'dispatched' THEN RETURN _it; END IF;

  SELECT MAX(created_at) INTO _latest_batch
  FROM public.qr_inventory_reservations
  WHERE table_order_item_id = _item_id AND released_at IS NOT NULL;

  IF _latest_batch IS NOT NULL THEN
    FOR _reservation IN
      SELECT r.*
      FROM public.qr_inventory_reservations r
      WHERE r.table_order_item_id = _item_id
        AND r.created_at = _latest_batch
        AND r.released_at IS NOT NULL
      ORDER BY r.inventory_center_id
    LOOP
      PERFORM public.apply_inventory_movement(
        _o.tenant_id, _o.branch_id, _reservation.product_id,
        'return'::public.movement_type, _reservation.quantity,
        'Reversión de producto servido', 'table_order', _o.id, _actor,
        _reservation.inventory_center_id
      );
      _has_history := true;
    END LOOP;
  END IF;

  IF NOT _has_history THEN
    IF _it.product_type::text IN ('simple','production','combo') THEN
      PERFORM public.apply_inventory_movement(
        _o.tenant_id, _o.branch_id, _it.product_id,
        'return'::public.movement_type, _it.quantity,
        'Reversión de producto servido', 'table_order', _o.id, _actor, NULL::uuid
      );
    ELSIF _it.product_type::text = 'composite' THEN
      FOR _comp IN
        SELECT component_product_id, quantity, COALESCE(waste_pct,0) AS waste_pct
        FROM public.product_components
        WHERE parent_product_id = _it.product_id
      LOOP
        PERFORM public.apply_inventory_movement(
          _o.tenant_id, _o.branch_id, _comp.component_product_id,
          'return'::public.movement_type,
          _comp.quantity * _it.quantity * (1 + _comp.waste_pct / 100.0),
          'Reversión de producto servido compuesto', 'table_order', _o.id, _actor, NULL::uuid
        );
      END LOOP;
    END IF;
  END IF;

  UPDATE public.table_order_items
     SET status = 'ready', dispatched_at = NULL, dispatched_by = NULL
   WHERE id = _item_id
   RETURNING * INTO _it;
  RETURN _it;
END;
$function$;

-- Backfill only items whose current branch inventory can actually cover them.
-- Legacy orders with missing stock remain untouched and cannot be served until restocked.
DO $function$
DECLARE
  _item record;
  _reserved integer := 0;
  _skipped integer := 0;
BEGIN
  FOR _item IN
    SELECT i.id, i.tenant_id, o.branch_id, i.product_id, i.quantity
    FROM public.table_order_items i
    JOIN public.table_orders o ON o.id = i.order_id
    WHERE o.status IN ('open','sent_to_cashier')
      AND i.status IN ('pending','preparing','ready')
      AND i.product_type::text IN ('simple','production','combo','composite')
      AND NOT EXISTS (
        SELECT 1 FROM public.qr_inventory_reservations r
        WHERE r.table_order_item_id = i.id AND r.released_at IS NULL
      )
    ORDER BY i.created_at, i.id
  LOOP
    BEGIN
      PERFORM public.reserve_qr_table_item_inventory(
        _item.tenant_id, _item.branch_id, _item.product_id, _item.quantity, _item.id
      );
      _reserved := _reserved + 1;
    EXCEPTION WHEN OTHERS THEN
      _skipped := _skipped + 1;
      RAISE WARNING 'No se pudo reservar automáticamente el artículo % de la comanda %: %',
        _item.id, _item.branch_id, SQLERRM;
    END;
  END LOOP;
  RAISE NOTICE 'Reservas históricas creadas: %, artículos pendientes por falta de stock u otro error: %',
    _reserved, _skipped;
END;
$function$;
