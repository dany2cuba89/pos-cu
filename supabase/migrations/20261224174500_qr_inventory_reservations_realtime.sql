-- Reserve QR table-order inventory atomically and publish safe stock-change broadcasts.
CREATE TABLE IF NOT EXISTS public.qr_inventory_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  table_order_item_id uuid NOT NULL REFERENCES public.table_order_items(id) ON DELETE CASCADE,
  inventory_center_id uuid NOT NULL REFERENCES public.inventory_centers(id) ON DELETE RESTRICT,
  quantity numeric NOT NULL CHECK (quantity > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_qr_inventory_reservations_available
  ON public.qr_inventory_reservations(branch_id, product_id, inventory_center_id)
  WHERE released_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_qr_inventory_reservation_item_center
  ON public.qr_inventory_reservations(table_order_item_id, inventory_center_id)
  WHERE released_at IS NULL;
ALTER TABLE public.qr_inventory_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.qr_inventory_reservations FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.reserve_qr_table_item_inventory(
  _tenant_id uuid, _branch_id uuid, _product_id uuid, _quantity numeric, _item_id uuid
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  _stock record;
  _remaining numeric := _quantity;
  _center_available numeric;
  _reserved numeric;
  _allocated numeric;
  _total_available numeric := 0;
  _product_name text;
BEGIN
  IF _quantity IS NULL OR _quantity <= 0 THEN RAISE EXCEPTION 'Cantidad inválida'; END IF;
  SELECT name INTO _product_name FROM public.products
  WHERE id = _product_id AND tenant_id = _tenant_id AND status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'Producto no disponible'; END IF;

  PERFORM 1 FROM public.inventory_centers
  WHERE tenant_id = _tenant_id AND branch_id = _branch_id AND status = 'active'
  ORDER BY id FOR UPDATE;

  FOR _stock IN
    SELECT s.id, s.inventory_center_id, s.quantity, ic.name
    FROM public.inventory_stocks s
    JOIN public.inventory_centers ic ON ic.id = s.inventory_center_id
      AND ic.branch_id = s.branch_id AND ic.tenant_id = _tenant_id AND ic.status = 'active'
    WHERE s.tenant_id = _tenant_id AND s.branch_id = _branch_id AND s.product_id = _product_id
    ORDER BY (ic.name = 'Bodega Principal') DESC, ic.created_at, ic.id
    FOR UPDATE OF s
  LOOP
    SELECT COALESCE(SUM(r.quantity), 0) INTO _reserved
    FROM public.qr_inventory_reservations r
    WHERE r.inventory_center_id = _stock.inventory_center_id
      AND r.product_id = _product_id AND r.released_at IS NULL;
    _total_available := _total_available + GREATEST(_stock.quantity - _reserved, 0);
  END LOOP;

  IF _total_available < _quantity THEN
    RAISE EXCEPTION 'Stock insuficiente de %: disponibles %, solicitados %',
      _product_name, _total_available, _quantity;
  END IF;

  FOR _stock IN
    SELECT s.id, s.inventory_center_id, s.quantity, ic.name
    FROM public.inventory_stocks s
    JOIN public.inventory_centers ic ON ic.id = s.inventory_center_id
      AND ic.branch_id = s.branch_id AND ic.tenant_id = _tenant_id AND ic.status = 'active'
    WHERE s.tenant_id = _tenant_id AND s.branch_id = _branch_id AND s.product_id = _product_id
    ORDER BY (ic.name = 'Bodega Principal') DESC, ic.created_at, ic.id
    FOR UPDATE OF s
  LOOP
    SELECT COALESCE(SUM(r.quantity), 0) INTO _reserved
    FROM public.qr_inventory_reservations r
    WHERE r.inventory_center_id = _stock.inventory_center_id
      AND r.product_id = _product_id AND r.released_at IS NULL;
    _center_available := GREATEST(_stock.quantity - _reserved, 0);
    _allocated := LEAST(_remaining, _center_available);
    IF _allocated > 0 THEN
      INSERT INTO public.qr_inventory_reservations
        (tenant_id, branch_id, product_id, table_order_item_id, inventory_center_id, quantity)
      VALUES (_tenant_id, _branch_id, _product_id, _item_id, _stock.inventory_center_id, _allocated);
      _remaining := _remaining - _allocated;
    END IF;
    EXIT WHEN _remaining <= 0;
  END LOOP;
  IF _remaining > 0 THEN RAISE EXCEPTION 'No hay inventario suficiente para %', _product_name; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_qr_table_item_inventory(uuid,uuid,uuid,numeric,uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_branch_menu(_branch_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH branch_row AS (
    SELECT b.id, b.tenant_id, b.name, t.name AS tenant_name,
           t.logo_url AS tenant_logo, t.primary_color AS tenant_color
    FROM public.branches b JOIN public.tenants t ON t.id = b.tenant_id
    WHERE b.id = _branch_id AND b.status = 'active'
  ),
  branch_stock AS (
    SELECT s.product_id,
      GREATEST(COALESCE(SUM(s.quantity), 0) - COALESCE((
        SELECT SUM(r.quantity) FROM public.qr_inventory_reservations r
        WHERE r.branch_id = _branch_id AND r.product_id = s.product_id AND r.released_at IS NULL
      ), 0), 0) AS total_stock
    FROM public.inventory_stocks s
    JOIN public.inventory_centers ic ON ic.id = s.inventory_center_id
      AND ic.branch_id = s.branch_id AND ic.status = 'active'
    WHERE s.branch_id = _branch_id GROUP BY s.product_id
  )
  SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM branch_row) THEN NULL
  ELSE jsonb_build_object(
    'branch', (SELECT jsonb_build_object('id',id,'name',name,'tenant_id',tenant_id,
      'tenant_name',tenant_name,'tenant_logo',tenant_logo,'tenant_color',tenant_color) FROM branch_row),
    'categories', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id',c.id,'name',c.name,'color',c.color,'schedule_enabled',c.schedule_enabled,
        'schedule_from',c.schedule_from,'schedule_until',c.schedule_until,'schedule_days',c.schedule_days,
        'products',COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'id',p.id,'name',p.name,'description',p.description,
            'price',COALESCE(bp.local_price,p.price),'tax_rate',p.tax_rate,
            'image_url',p.image_url,'sort_order',p.sort_order,'stock',bs.total_stock,
            'has_stock_record',true,'requires_detail',p.requires_detail
          ) ORDER BY p.sort_order,p.name)
          FROM public.products p
          LEFT JOIN public.branch_products bp ON bp.product_id=p.id AND bp.branch_id=_branch_id
          JOIN branch_stock bs ON bs.product_id=p.id AND bs.total_stock>0
          WHERE p.tenant_id=c.tenant_id AND p.category_id=c.id AND p.status='active'
            AND p.product_type<>'ingredient' AND COALESCE(bp.is_available,true)=true
        ),'[]'::jsonb)
      ) ORDER BY c.sort_order,c.name)
      FROM public.categories c JOIN branch_row br ON br.tenant_id=c.tenant_id
      WHERE c.status='active'
    ),'[]'::jsonb)
  ) END;
$function$;

CREATE OR REPLACE FUNCTION public.create_qr_order(
  _branch_id uuid, _items jsonb, _table_id uuid DEFAULT NULL,
  _customer_name text DEFAULT NULL, _notes text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _tenant_id uuid; _assigned_waiter_id uuid; _order_id uuid; _digital_order_id uuid;
  _item jsonb; _product record; _order_item_id uuid;
  _line_subtotal numeric; _line_tax numeric; _line_total numeric;
  _gross numeric := 0; _qty numeric;
BEGIN
  SELECT tenant_id INTO _tenant_id FROM public.branches
  WHERE id=_branch_id AND status='active';
  IF _tenant_id IS NULL THEN RAISE EXCEPTION 'Sucursal no disponible'; END IF;
  IF _items IS NULL OR jsonb_typeof(_items)<>'array' OR jsonb_array_length(_items)=0 THEN
    RAISE EXCEPTION 'El pedido no tiene items';
  END IF;

  IF _table_id IS NOT NULL THEN
    SELECT assigned_waiter_id INTO _assigned_waiter_id FROM public.tables
    WHERE id=_table_id AND branch_id=_branch_id AND status<>'inactive' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Mesa no disponible'; END IF;
    IF EXISTS (SELECT 1 FROM public.table_orders WHERE table_id=_table_id AND status='sent_to_cashier') THEN
      RAISE EXCEPTION 'Mesa con pedido pendiente de pago';
    END IF;
    SELECT id INTO _order_id FROM public.table_orders
    WHERE table_id=_table_id AND status='open' ORDER BY opened_at DESC LIMIT 1;
    IF _order_id IS NULL THEN
      INSERT INTO public.table_orders(tenant_id,branch_id,table_id,waiter_id,status,notes)
      VALUES(_tenant_id,_branch_id,_table_id,_assigned_waiter_id,'open',
        concat_ws(E'\\n',NULLIF(_customer_name,''),NULLIF(_notes,''),'[QR]'))
      RETURNING id INTO _order_id;
    ELSE
      UPDATE public.table_orders SET waiter_id=COALESCE(waiter_id,_assigned_waiter_id),
        notes=CASE WHEN position('[QR]' in COALESCE(notes,''))>0 THEN notes
          ELSE concat_ws(E'\\n',notes,'[QR]') END WHERE id=_order_id;
    END IF;

    FOR _item IN SELECT * FROM jsonb_array_elements(_items) LOOP
      _qty:=COALESCE((_item->>'quantity')::numeric,0);
      IF _qty<=0 THEN RAISE EXCEPTION 'Cantidad inválida'; END IF;
      SELECT p.id,p.name,p.product_type,p.price,p.tax_rate,
        COALESCE(bp.local_price,p.price) AS final_price INTO _product
      FROM public.products p LEFT JOIN public.branch_products bp
        ON bp.product_id=p.id AND bp.branch_id=_branch_id
      WHERE p.id=(_item->>'product_id')::uuid AND p.tenant_id=_tenant_id
        AND p.status='active' AND COALESCE(bp.is_available,true)=true;
      IF NOT FOUND THEN RAISE EXCEPTION 'Producto no disponible'; END IF;
      _line_subtotal:=_qty*_product.final_price;
      _line_tax:=_line_subtotal*COALESCE(_product.tax_rate,0)/100.0;
      _line_total:=_line_subtotal+_line_tax;
      INSERT INTO public.table_order_items(tenant_id,order_id,product_id,product_name,product_type,
        quantity,unit_price,tax_rate,discount,line_total,modifiers,status,notes)
      VALUES(_tenant_id,_order_id,_product.id,_product.name,_product.product_type,_qty,
        _product.final_price,COALESCE(_product.tax_rate,0),0,_line_total,
        COALESCE(_item->'modifiers','[]'::jsonb),'pending',
        NULLIF(trim(COALESCE(_item->>'notes','')),''))
      RETURNING id INTO _order_item_id;
      PERFORM public.reserve_qr_table_item_inventory(_tenant_id,_branch_id,_product.id,_qty,_order_item_id);
    END LOOP;
    PERFORM public.recalc_table_order(_order_id);
    UPDATE public.tables SET status='occupied' WHERE id=_table_id;
    RETURN _order_id;
  END IF;

  INSERT INTO public.digital_orders(tenant_id,branch_id,channel,external_order_number,gross_total,
    platform_commission,net_total,status,notes,user_id)
  VALUES(_tenant_id,_branch_id,'delivery'::public.sales_channel,
    'QR-'||upper(substr(gen_random_uuid()::text,1,8)),0,0,0,'received',
    concat_ws(E'\\n',NULLIF(_customer_name,''),NULLIF(_notes,''),'[QR]'),NULL)
  RETURNING id INTO _digital_order_id;
  FOR _item IN SELECT * FROM jsonb_array_elements(_items) LOOP
    _qty:=COALESCE((_item->>'quantity')::numeric,0);
    IF _qty<=0 THEN RAISE EXCEPTION 'Cantidad inválida'; END IF;
    SELECT p.id,p.name,p.price,p.tax_rate,COALESCE(bp.local_price,p.price) AS final_price
      INTO _product FROM public.products p
      LEFT JOIN public.branch_products bp ON bp.product_id=p.id AND bp.branch_id=_branch_id
      WHERE p.id=(_item->>'product_id')::uuid AND p.tenant_id=_tenant_id
        AND p.status='active' AND COALESCE(bp.is_available,true)=true;
    IF NOT FOUND THEN RAISE EXCEPTION 'Producto no disponible'; END IF;
    _line_subtotal:=_qty*_product.final_price;
    _line_tax:=_line_subtotal*COALESCE(_product.tax_rate,0)/100.0;
    _line_total:=_line_subtotal+_line_tax; _gross:=_gross+_line_total;
    INSERT INTO public.digital_order_items(tenant_id,digital_order_id,product_id,product_name,quantity,
      unit_price,tax_rate,discount,line_total,modifiers,raw_payload)
    VALUES(_tenant_id,_digital_order_id,_product.id,_product.name,_qty,_product.final_price,
      COALESCE(_product.tax_rate,0),0,_line_total,COALESCE(_item->'modifiers','[]'::jsonb),_item);
  END LOOP;
  UPDATE public.digital_orders SET gross_total=_gross,net_total=_gross WHERE id=_digital_order_id;
  RETURN _digital_order_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.dispatch_table_item(_item_id uuid)
RETURNS public.table_order_items LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _it public.table_order_items; _o public.table_orders; _actor uuid:=public.current_app_user_id();
  _reservation record; _has_reservation boolean:=false;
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
    UPDATE public.inventory_stocks SET quantity=quantity-_reservation.quantity,updated_at=now()
    WHERE inventory_center_id=_reservation.inventory_center_id
      AND product_id=_reservation.product_id AND quantity>=_reservation.quantity;
    IF NOT FOUND THEN RAISE EXCEPTION 'El inventario reservado cambió. Actualiza el pedido y vuelve a intentarlo.'; END IF;
    INSERT INTO public.inventory_movements(tenant_id,branch_id,inventory_center_id,product_id,
      movement_type,quantity,reason,reference_type,reference_id,user_id)
    VALUES(_reservation.tenant_id,_reservation.branch_id,_reservation.inventory_center_id,
      _reservation.product_id,'sale'::public.movement_type,_reservation.quantity,
      'Pedido QR servido','table_order',_o.id,_actor);
    UPDATE public.qr_inventory_reservations SET released_at=now() WHERE id=_reservation.id;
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

CREATE OR REPLACE FUNCTION public.undispatch_table_item(_item_id uuid)
RETURNS public.table_order_items LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _it public.table_order_items; _o public.table_orders; _actor uuid:=public.current_app_user_id();
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO _it FROM public.table_order_items WHERE id=_item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Item not found'; END IF;
  SELECT * INTO _o FROM public.table_orders WHERE id=_it.order_id;
  IF NOT public.has_branch_role(_actor,_o.tenant_id,_o.branch_id,ARRAY['owner','admin','manager','waiter']::public.app_role[]) THEN
    RAISE EXCEPTION 'Solo el camarero puede revertir un producto servido';
  END IF;
  IF _it.status<>'dispatched' THEN RETURN _it; END IF;
  IF position('[QR]' in COALESCE(_o.notes,''))>0 THEN
    PERFORM public.reserve_qr_table_item_inventory(_o.tenant_id,_o.branch_id,_it.product_id,_it.quantity,_item_id);
  ELSIF _it.product_type IN ('simple','production','combo') THEN
    PERFORM public.apply_inventory_movement(_o.tenant_id,_o.branch_id,_it.product_id,'return',
      _it.quantity,'Mesa undispatch','table_order',_o.id,_actor);
  ELSIF _it.product_type='composite' THEN
    RAISE EXCEPTION 'No se puede revertir este producto compuesto desde esta acción';
  END IF;
  UPDATE public.table_order_items SET status='ready',dispatched_at=NULL,dispatched_by=NULL
  WHERE id=_item_id RETURNING * INTO _it;
  RETURN _it;
END;
$function$;

CREATE OR REPLACE FUNCTION public.release_qr_inventory_reservation_on_cancel()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.status='cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
    UPDATE public.qr_inventory_reservations SET released_at=now()
    WHERE table_order_item_id=NEW.id AND released_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_release_qr_inventory_reservation_on_cancel ON public.table_order_items;
CREATE TRIGGER trg_release_qr_inventory_reservation_on_cancel
AFTER UPDATE OF status ON public.table_order_items
FOR EACH ROW EXECUTE FUNCTION public.release_qr_inventory_reservation_on_cancel();

CREATE OR REPLACE FUNCTION public.broadcast_qr_stock_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','realtime','pg_temp'
AS $$
DECLARE _branch_id uuid; _product_id uuid;
BEGIN
  IF TG_OP='DELETE' THEN _branch_id:=OLD.branch_id; _product_id:=OLD.product_id;
  ELSE _branch_id:=NEW.branch_id; _product_id:=NEW.product_id; END IF;
  PERFORM realtime.send(
    jsonb_build_object('branch_id',_branch_id,'product_id',_product_id),
    'stock_changed','qr-stock:'||_branch_id::text,false
  );
  RETURN COALESCE(NEW,OLD);
END;
$$;
DROP TRIGGER IF EXISTS trg_broadcast_qr_stock_inventory ON public.inventory_stocks;
CREATE TRIGGER trg_broadcast_qr_stock_inventory
AFTER INSERT OR UPDATE OR DELETE ON public.inventory_stocks
FOR EACH ROW EXECUTE FUNCTION public.broadcast_qr_stock_change();
DROP TRIGGER IF EXISTS trg_broadcast_qr_stock_reservations ON public.qr_inventory_reservations;
CREATE TRIGGER trg_broadcast_qr_stock_reservations
AFTER INSERT OR UPDATE ON public.qr_inventory_reservations
FOR EACH ROW EXECUTE FUNCTION public.broadcast_qr_stock_change();
