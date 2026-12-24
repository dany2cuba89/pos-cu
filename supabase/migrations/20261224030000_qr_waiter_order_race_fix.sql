-- Keep QR and waiter table opening serialized so a QR order cannot be
-- followed by a second empty open order for the same table.
CREATE OR REPLACE FUNCTION public.create_qr_order(
  _branch_id uuid,
  _items jsonb,
  _table_id uuid DEFAULT NULL,
  _customer_name text DEFAULT NULL,
  _notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  _tenant_id uuid;
  _assigned_waiter_id uuid;
  _order_id uuid;
  _digital_order_id uuid;
  _item jsonb;
  _product record;
  _line_subtotal numeric;
  _line_tax numeric;
  _line_total numeric;
  _gross numeric := 0;
BEGIN
  SELECT tenant_id INTO _tenant_id
  FROM public.branches
  WHERE id = _branch_id AND status = 'active';
  IF _tenant_id IS NULL THEN RAISE EXCEPTION 'Sucursal no disponible'; END IF;
  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN
    RAISE EXCEPTION 'El pedido no tiene items';
  END IF;

  IF _table_id IS NOT NULL THEN
    SELECT assigned_waiter_id INTO _assigned_waiter_id
    FROM public.tables
    WHERE id = _table_id AND branch_id = _branch_id AND status <> 'inactive'
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Mesa no disponible'; END IF;

    IF EXISTS (SELECT 1 FROM public.table_orders
               WHERE table_id = _table_id AND status = 'sent_to_cashier') THEN
      RAISE EXCEPTION 'Mesa con pedido pendiente de pago';
    END IF;

    SELECT id INTO _order_id
    FROM public.table_orders
    WHERE table_id = _table_id AND status = 'open'
    ORDER BY opened_at DESC LIMIT 1;

    IF _order_id IS NULL THEN
      INSERT INTO public.table_orders
        (tenant_id, branch_id, table_id, waiter_id, status, notes)
      VALUES
        (_tenant_id, _branch_id, _table_id, _assigned_waiter_id, 'open',
         concat_ws(E'\n', NULLIF(_customer_name, ''), NULLIF(_notes, ''), '[QR]'))
      RETURNING id INTO _order_id;
    ELSE
      UPDATE public.table_orders
      SET waiter_id = COALESCE(waiter_id, _assigned_waiter_id),
          notes = CASE WHEN position('[QR]' in COALESCE(notes, '')) > 0
                       THEN notes ELSE concat_ws(E'\n', notes, '[QR]') END
      WHERE id = _order_id;
    END IF;

    FOR _item IN SELECT * FROM jsonb_array_elements(_items) LOOP
      SELECT p.id, p.name, p.product_type, p.price, p.tax_rate,
             COALESCE(bp.local_price, p.price) AS final_price
      INTO _product
      FROM public.products p
      LEFT JOIN public.branch_products bp
        ON bp.product_id = p.id AND bp.branch_id = _branch_id
      WHERE p.id = (_item->>'product_id')::uuid
        AND p.tenant_id = _tenant_id AND p.status = 'active'
        AND COALESCE(bp.is_available, true) = true;
      IF NOT FOUND THEN RAISE EXCEPTION 'Producto no disponible'; END IF;

      _line_subtotal := GREATEST(((_item->>'quantity')::numeric * _product.final_price), 0);
      _line_tax := _line_subtotal * COALESCE(_product.tax_rate, 0) / 100.0;
      _line_total := _line_subtotal + _line_tax;

      INSERT INTO public.table_order_items
        (tenant_id, order_id, product_id, product_name, product_type, quantity,
         unit_price, tax_rate, discount, line_total, modifiers, status, notes)
      VALUES
        (_tenant_id, _order_id, _product.id, _product.name, _product.product_type,
         (_item->>'quantity')::numeric, _product.final_price, COALESCE(_product.tax_rate, 0),
         0, _line_total, COALESCE(_item->'modifiers', '[]'::jsonb), 'pending',
         NULLIF(trim(COALESCE(_item->>'notes', '')), ''));
    END LOOP;

    PERFORM public.recalc_table_order(_order_id);
    UPDATE public.tables SET status = 'occupied' WHERE id = _table_id;
    RETURN _order_id;
  END IF;

  INSERT INTO public.digital_orders
    (tenant_id, branch_id, channel, external_order_number, gross_total,
     platform_commission, net_total, status, notes, user_id)
  VALUES
    (_tenant_id, _branch_id, 'delivery'::public.sales_channel,
     'QR-' || upper(substr(gen_random_uuid()::text, 1, 8)),
     0, 0, 0, 'received',
     concat_ws(E'\n', NULLIF(_customer_name, ''), NULLIF(_notes, ''), '[QR]'), NULL)
  RETURNING id INTO _digital_order_id;

  FOR _item IN SELECT * FROM jsonb_array_elements(_items) LOOP
    SELECT p.id, p.name, p.price, p.tax_rate,
           COALESCE(bp.local_price, p.price) AS final_price
    INTO _product
    FROM public.products p
    LEFT JOIN public.branch_products bp
      ON bp.product_id = p.id AND bp.branch_id = _branch_id
    WHERE p.id = (_item->>'product_id')::uuid
      AND p.tenant_id = _tenant_id AND p.status = 'active'
      AND COALESCE(bp.is_available, true) = true;
    IF NOT FOUND THEN RAISE EXCEPTION 'Producto no disponible'; END IF;

    _line_subtotal := GREATEST(((_item->>'quantity')::numeric * _product.final_price), 0);
    _line_tax := _line_subtotal * COALESCE(_product.tax_rate, 0) / 100.0;
    _line_total := _line_subtotal + _line_tax;
    _gross := _gross + _line_total;

    INSERT INTO public.digital_order_items
      (tenant_id, digital_order_id, product_id, product_name, quantity,
       unit_price, tax_rate, discount, line_total, modifiers, raw_payload)
    VALUES
      (_tenant_id, _digital_order_id, _product.id, _product.name,
       (_item->>'quantity')::numeric, _product.final_price, COALESCE(_product.tax_rate, 0),
       0, _line_total, COALESCE(_item->'modifiers', '[]'::jsonb), _item);
  END LOOP;

  UPDATE public.digital_orders SET gross_total = _gross, net_total = _gross
  WHERE id = _digital_order_id;
  RETURN _digital_order_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.open_table_order(_table_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  _actor uuid := public.current_app_user_id();
  _tenant_id uuid;
  _branch_id uuid;
  _order_id uuid;
BEGIN
  SELECT tenant_id, branch_id INTO _tenant_id, _branch_id
  FROM public.tables
  WHERE id = _table_id AND status <> 'inactive'
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Mesa no disponible'; END IF;

  IF _actor IS NULL OR NOT public.has_branch_role(
    _actor, _tenant_id, _branch_id,
    ARRAY['owner','admin','manager','waiter']::public.app_role[]
  ) THEN
    RAISE EXCEPTION 'No tienes permiso para abrir esta mesa';
  END IF;

  IF EXISTS (SELECT 1 FROM public.table_orders
             WHERE table_id = _table_id AND status = 'sent_to_cashier') THEN
    RAISE EXCEPTION 'La mesa tiene un pedido pendiente de pago';
  END IF;

  SELECT id INTO _order_id
  FROM public.table_orders
  WHERE table_id = _table_id AND status = 'open'
  ORDER BY opened_at DESC LIMIT 1;

  IF _order_id IS NOT NULL THEN
    UPDATE public.table_orders SET waiter_id = COALESCE(waiter_id, _actor)
    WHERE id = _order_id;
    UPDATE public.tables SET status = 'occupied' WHERE id = _table_id;
    RETURN _order_id;
  END IF;

  INSERT INTO public.table_orders (tenant_id, branch_id, table_id, waiter_id, status)
  VALUES (_tenant_id, _branch_id, _table_id, _actor, 'open')
  RETURNING id INTO _order_id;
  UPDATE public.tables SET status = 'occupied' WHERE id = _table_id;
  RETURN _order_id;
END;
$$;

REVOKE ALL ON FUNCTION public.open_table_order(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.open_table_order(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_qr_order(uuid, jsonb, uuid, text, text) TO anon, authenticated;
