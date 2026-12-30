-- Allow BARYKA internal employee sessions to execute role-checked RPCs.
-- Never trust browser-supplied actor IDs; resolve the actor from the signed session.

CREATE OR REPLACE FUNCTION public.apply_inventory_movement(
  _tenant_id uuid, _branch_id uuid, _product_id uuid,
  _movement_type public.movement_type, _quantity numeric,
  _reason text, _reference_type text, _reference_id uuid,
  _user_id uuid, _inventory_center_id uuid DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _actor_id uuid;
  _signed numeric;
  _movement_id uuid;
  _target_center_id uuid := _inventory_center_id;
  _new_quantity numeric;
  _allow_negative boolean;
  _dev_mode boolean;
BEGIN
  IF COALESCE(_quantity, 0) <= 0 THEN
    RAISE EXCEPTION 'Cantidad inválida';
  END IF;

  IF COALESCE(auth.role(), '') = 'service_role' THEN
    _actor_id := COALESCE(_user_id, public.current_app_user_id());
  ELSE
    _actor_id := public.current_app_user_id();
    IF _actor_id IS NULL THEN
      RAISE EXCEPTION 'Sesión no válida';
    END IF;
    IF NOT public.has_branch_role(
      _actor_id, _tenant_id, _branch_id,
      ARRAY['owner','admin','manager','inventory','cashier','kitchen']::public.app_role[]
    ) THEN
      RAISE EXCEPTION 'Forbidden';
    END IF;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.branches
    WHERE id = _branch_id AND tenant_id = _tenant_id AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'Sucursal inválida';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.products
    WHERE id = _product_id AND tenant_id = _tenant_id
  ) THEN
    RAISE EXCEPTION 'El producto no pertenece a esta empresa';
  END IF;

  IF _target_center_id IS NULL THEN
    SELECT id INTO _target_center_id
    FROM public.inventory_centers
    WHERE tenant_id = _tenant_id AND branch_id = _branch_id AND status = 'active'
    ORDER BY (name = 'Bodega Principal') DESC, created_at ASC
    LIMIT 1;
  END IF;
  IF _target_center_id IS NULL THEN
    RAISE EXCEPTION 'No inventory center found for branch %', _branch_id;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.inventory_centers
    WHERE id = _target_center_id AND tenant_id = _tenant_id
      AND branch_id = _branch_id AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'Centro de inventario inválido';
  END IF;

  _signed := CASE _movement_type
    WHEN 'purchase' THEN _quantity
    WHEN 'production' THEN _quantity
    WHEN 'return' THEN _quantity
    WHEN 'adjustment' THEN _quantity
    WHEN 'sale' THEN -_quantity
    WHEN 'waste' THEN -_quantity
    WHEN 'consumption' THEN -_quantity
    WHEN 'transfer' THEN -_quantity
  END;

  SELECT allow_negative_stock, dev_mode
    INTO _allow_negative, _dev_mode
    FROM public.tenants WHERE id = _tenant_id;

  INSERT INTO public.inventory_stocks
    (tenant_id, branch_id, inventory_center_id, product_id, quantity)
  VALUES (_tenant_id, _branch_id, _target_center_id, _product_id, _signed)
  ON CONFLICT (inventory_center_id, product_id) DO UPDATE
    SET quantity = public.inventory_stocks.quantity + EXCLUDED.quantity,
        updated_at = now()
  RETURNING quantity INTO _new_quantity;

  IF NOT COALESCE(_allow_negative, false)
     AND NOT COALESCE(_dev_mode, false)
     AND _new_quantity < 0 THEN
    RAISE EXCEPTION 'Stock insuficiente para el producto %', _product_id;
  END IF;

  INSERT INTO public.inventory_movements
    (tenant_id, branch_id, inventory_center_id, product_id, movement_type,
     quantity, reason, reference_type, reference_id, user_id)
  VALUES
    (_tenant_id, _branch_id, _target_center_id, _product_id, _movement_type,
     _quantity, _reason, _reference_type, _reference_id, _actor_id)
  RETURNING id INTO _movement_id;

  RETURN _movement_id;
END;
$function$;

-- Preserve the legacy 9-argument RPC as a safe wrapper, rather than leaving
-- an older overload that bypasses session and role validation.
CREATE OR REPLACE FUNCTION public.apply_inventory_movement(
  _tenant_id uuid, _branch_id uuid, _product_id uuid,
  _movement_type public.movement_type, _quantity numeric,
  _reason text, _reference_type text, _reference_id uuid, _user_id uuid
) RETURNS uuid
LANGUAGE sql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT public.apply_inventory_movement(
    _tenant_id, _branch_id, _product_id, _movement_type, _quantity,
    _reason, _reference_type, _reference_id, _user_id, NULL::uuid
  );
$function$;

CREATE OR REPLACE FUNCTION public.set_inventory_stock_count(
  _tenant_id uuid, _branch_id uuid, _inventory_center_id uuid,
  _product_id uuid, _counted_quantity numeric, _reason text,
  _user_id uuid, _adjustment_category text DEFAULT 'data_entry_error'
) RETURNS TABLE(
  previous_quantity numeric, counted_quantity numeric,
  difference numeric, movement_id uuid
)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _actor_id uuid;
  _previous numeric;
  _reserved numeric;
  _delta numeric;
  _movement uuid;
  _cost numeric;
  _affects_results boolean;
BEGIN
  IF _counted_quantity IS NULL OR _counted_quantity < 0 THEN
    RAISE EXCEPTION 'La existencia física no puede ser negativa';
  END IF;
  IF _adjustment_category NOT IN (
    'data_entry_error','opening_balance','count_surplus',
    'waste','expired','damage','theft','internal_consumption'
  ) THEN
    RAISE EXCEPTION 'Tipo de corrección inválido';
  END IF;

  IF COALESCE(auth.role(), '') = 'service_role' THEN
    _actor_id := COALESCE(_user_id, public.current_app_user_id());
  ELSE
    _actor_id := public.current_app_user_id();
    IF _actor_id IS NULL THEN
      RAISE EXCEPTION 'Sesión no válida';
    END IF;
    IF NOT public.has_branch_role(
      _actor_id, _tenant_id, _branch_id,
      ARRAY['owner','admin','manager','inventory']::public.app_role[]
    ) THEN
      RAISE EXCEPTION 'No tienes permiso para ajustar el inventario';
    END IF;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.inventory_centers
    WHERE id = _inventory_center_id AND tenant_id = _tenant_id
      AND branch_id = _branch_id AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'Centro de inventario inválido';
  END IF;

  SELECT COALESCE(cost, 0) INTO _cost
  FROM public.products WHERE id = _product_id AND tenant_id = _tenant_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto inválido';
  END IF;

  INSERT INTO public.inventory_stocks
    (tenant_id, branch_id, inventory_center_id, product_id, quantity)
  VALUES (_tenant_id, _branch_id, _inventory_center_id, _product_id, 0)
  ON CONFLICT (inventory_center_id, product_id) DO NOTHING;

  SELECT quantity INTO _previous
  FROM public.inventory_stocks
  WHERE inventory_center_id = _inventory_center_id AND product_id = _product_id
  FOR UPDATE;

  SELECT COALESCE(SUM(quantity), 0) INTO _reserved
  FROM public.qr_inventory_reservations
  WHERE inventory_center_id = _inventory_center_id
    AND product_id = _product_id AND released_at IS NULL;

  IF _counted_quantity < _reserved THEN
    RAISE EXCEPTION 'La existencia contada (%) no puede ser inferior a las unidades reservadas (%)',
      _counted_quantity, _reserved;
  END IF;

  _delta := _counted_quantity - COALESCE(_previous, 0);
  IF _adjustment_category = 'count_surplus' AND _delta <= 0 THEN
    RAISE EXCEPTION 'El sobrante detectado debe aumentar la existencia';
  END IF;
  IF _adjustment_category IN ('waste','expired','damage','theft','internal_consumption')
     AND _delta >= 0 THEN
    RAISE EXCEPTION 'Esta categoría debe reducir la existencia';
  END IF;
  IF _delta = 0 THEN
    RETURN QUERY SELECT COALESCE(_previous, 0), _counted_quantity, 0::numeric, NULL::uuid;
    RETURN;
  END IF;

  _affects_results := _adjustment_category IN
    ('waste','expired','damage','theft','internal_consumption');

  UPDATE public.inventory_stocks
  SET quantity = _counted_quantity, updated_at = now()
  WHERE inventory_center_id = _inventory_center_id AND product_id = _product_id;

  INSERT INTO public.inventory_movements
    (tenant_id, branch_id, inventory_center_id, product_id, movement_type,
     quantity, reason, reference_type, user_id, adjustment_category,
     affects_business_results, business_impact_amount)
  VALUES
    (_tenant_id, _branch_id, _inventory_center_id, _product_id, 'adjustment',
     _delta, COALESCE(NULLIF(trim(_reason), ''), 'Corrección de existencia'),
     'stock_count', _actor_id, _adjustment_category, _affects_results,
     CASE WHEN _affects_results THEN round(abs(least(_delta, 0)) * _cost, 2) ELSE 0 END)
  RETURNING id INTO _movement;

  RETURN QUERY SELECT COALESCE(_previous, 0), _counted_quantity, _delta, _movement;
END;
$function$;

-- These functions already resolve current_app_user_id() and validate roles.
-- Granting anon only enables BARYKA's internal employee-session JWT-less path;
-- it does not grant anonymous business access.
GRANT EXECUTE ON FUNCTION public.dispatch_table_item(uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.undispatch_table_item(uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.get_transferable_inventory_stock(uuid,uuid,uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.set_inventory_stock_count(uuid,uuid,uuid,uuid,numeric,text,uuid,text) TO anon;
GRANT EXECUTE ON FUNCTION public.transfer_inventory_between_branches(uuid,uuid,uuid,uuid,uuid,uuid,numeric,text) TO anon;
GRANT EXECUTE ON FUNCTION public.apply_inventory_movement(uuid,uuid,uuid,public.movement_type,numeric,text,text,uuid,uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.apply_inventory_movement(uuid,uuid,uuid,public.movement_type,numeric,text,text,uuid,uuid,uuid) TO anon;

-- Explicitly retain the intended authenticated and service execution paths.
GRANT EXECUTE ON FUNCTION public.dispatch_table_item(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.undispatch_table_item(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_transferable_inventory_stock(uuid,uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_inventory_stock_count(uuid,uuid,uuid,uuid,numeric,text,uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_inventory_between_branches(uuid,uuid,uuid,uuid,uuid,uuid,numeric,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.apply_inventory_movement(uuid,uuid,uuid,public.movement_type,numeric,text,text,uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.apply_inventory_movement(uuid,uuid,uuid,public.movement_type,numeric,text,text,uuid,uuid,uuid) TO authenticated;
