-- Allow custom employee sessions to register inventory purchases safely.
-- The public RPC is callable by anon at the PostgREST role level, but it
-- requires a valid employee session token (x-client-info: pos-session=...)
-- or a real Supabase Auth user before doing anything privileged.

CREATE OR REPLACE FUNCTION public.apply_inventory_purchase(
  _tenant_id uuid,
  _branch_id uuid,
  _product_id uuid,
  _quantity numeric,
  _reason text,
  _user_id uuid,
  _inventory_center_id uuid,
  _supplier_id uuid DEFAULT NULL::uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _movement_id uuid;
  _actor_id uuid;
BEGIN
  _actor_id := public.current_app_user_id();

  IF _actor_id IS NULL THEN
    RAISE EXCEPTION 'Sesión no válida';
  END IF;

  IF NOT public.has_branch_role(
    _actor_id,
    _tenant_id,
    _branch_id,
    ARRAY['owner','admin','manager','inventory','cashier','kitchen']::public.app_role[]
  ) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.products
    WHERE id = _product_id
      AND tenant_id = _tenant_id
  ) THEN
    RAISE EXCEPTION 'El producto no pertenece a esta empresa';
  END IF;

  IF _supplier_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.suppliers
    WHERE id = _supplier_id
      AND tenant_id = _tenant_id
      AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'El proveedor seleccionado no está activo o no pertenece a esta empresa';
  END IF;

  -- Never trust the user ID sent by the browser; derive it from the
  -- authenticated Supabase identity or the validated employee session.
  _movement_id := public.apply_inventory_movement(
    _tenant_id,
    _branch_id,
    _product_id,
    'purchase'::public.movement_type,
    _quantity,
    COALESCE(NULLIF(TRIM(_reason), ''), 'Compra / entrada'),
    CASE WHEN _supplier_id IS NULL THEN 'manual' ELSE 'supplier_purchase' END,
    NULL,
    _actor_id,
    _inventory_center_id
  );

  IF _supplier_id IS NOT NULL THEN
    UPDATE public.inventory_movements
    SET supplier_id = _supplier_id
    WHERE id = _movement_id
      AND tenant_id = _tenant_id
      AND branch_id = _branch_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'No se pudo asociar el proveedor al movimiento';
    END IF;
  END IF;

  RETURN _movement_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.apply_inventory_purchase(uuid,uuid,uuid,numeric,text,uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_inventory_purchase(uuid,uuid,uuid,numeric,text,uuid,uuid,uuid) TO anon, authenticated, service_role;
