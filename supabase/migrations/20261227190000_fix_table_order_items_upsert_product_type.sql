CREATE OR REPLACE FUNCTION public.upsert_table_order_items(
  _tenant_id uuid,
  _branch_id uuid,
  _table_id uuid,
  _waiter_id uuid,
  _items jsonb,
  _client_mutation_id text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _user_id uuid := public.current_app_user_id();
  _order_id uuid;
  _existing_order_id uuid;
  _existing_entity uuid;
BEGIN
  IF _user_id IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.is_tenant_member(_user_id, _tenant_id) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;
  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN
    RAISE EXCEPTION 'La comanda no tiene items';
  END IF;

  IF _client_mutation_id IS NOT NULL THEN
    SELECT entity_id INTO _existing_entity
    FROM public.operation_log
    WHERE tenant_id = _tenant_id AND client_mutation_id = _client_mutation_id;
    IF _existing_entity IS NOT NULL THEN
      RETURN _existing_entity;
    END IF;
  END IF;

  SELECT id INTO _existing_order_id
  FROM public.table_orders
  WHERE table_id = _table_id AND status = 'open'
  ORDER BY opened_at DESC
  LIMIT 1;

  IF _existing_order_id IS NULL THEN
    INSERT INTO public.table_orders
      (tenant_id, branch_id, table_id, waiter_id, status, subtotal, tax_total, total, opened_at)
    VALUES
      (_tenant_id, _branch_id, _table_id, _waiter_id, 'open', 0, 0, 0, now())
    RETURNING id INTO _order_id;
  ELSE
    _order_id := _existing_order_id;
  END IF;

  INSERT INTO public.table_order_items (
    tenant_id, order_id, product_id, product_name, product_type,
    quantity, unit_price, tax_rate, discount, line_total, modifiers, status, notes
  )
  SELECT
    _tenant_id,
    _order_id,
    (i->>'product_id')::uuid,
    i->>'product_name',
    COALESCE(i->>'product_type', 'simple')::public.product_type,
    (i->>'quantity')::numeric,
    (i->>'unit_price')::numeric,
    COALESCE((i->>'tax_rate')::numeric, 0),
    COALESCE((i->>'discount')::numeric, 0),
    (i->>'line_total')::numeric,
    COALESCE(i->'modifiers', '[]'::jsonb),
    'pending',
    NULLIF(i->>'notes', '')
  FROM jsonb_array_elements(_items) AS i;

  PERFORM public.recalc_table_order(_order_id);

  IF _client_mutation_id IS NOT NULL THEN
    INSERT INTO public.operation_log
      (tenant_id, branch_id, operation_type, client_mutation_id, status, entity_type, entity_id, payload)
    VALUES
      (_tenant_id, _branch_id, 'upsert_table_order_items', _client_mutation_id,
       'applied', 'table_orders', _order_id,
       jsonb_build_object('table_id', _table_id, 'items_count', jsonb_array_length(_items)))
    ON CONFLICT (tenant_id, client_mutation_id) DO NOTHING;
  END IF;

  RETURN _order_id;
END;
$function$;
