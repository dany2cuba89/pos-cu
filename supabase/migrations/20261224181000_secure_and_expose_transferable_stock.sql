-- Expose only the source quantity available for inter-branch transfers.
-- QR reservations are excluded so the UI never offers reserved units.
CREATE OR REPLACE FUNCTION public.get_transferable_inventory_stock(
  _tenant_id uuid,
  _center_id uuid,
  _product_id uuid
)
RETURNS numeric
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  _actor uuid := public.current_app_user_id();
  _branch_id uuid;
  _stock numeric := 0;
  _reserved numeric := 0;
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT branch_id INTO _branch_id
  FROM public.inventory_centers
  WHERE id = _center_id AND tenant_id = _tenant_id AND status = 'active';
  IF _branch_id IS NULL THEN RAISE EXCEPTION 'Centro de inventario no válido'; END IF;

  IF NOT public.has_branch_role(
    _actor, _tenant_id, _branch_id,
    ARRAY['owner','admin','manager','inventory']::public.app_role[]
  ) THEN RAISE EXCEPTION 'No tienes permiso para consultar este inventario'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.products
    WHERE id = _product_id AND tenant_id = _tenant_id AND status = 'active'
  ) THEN RAISE EXCEPTION 'Producto no válido para este negocio'; END IF;

  SELECT COALESCE(quantity, 0) INTO _stock
  FROM public.inventory_stocks
  WHERE tenant_id = _tenant_id AND branch_id = _branch_id
    AND inventory_center_id = _center_id AND product_id = _product_id;

  SELECT COALESCE(SUM(quantity), 0) INTO _reserved
  FROM public.qr_inventory_reservations
  WHERE branch_id = _branch_id AND inventory_center_id = _center_id
    AND product_id = _product_id AND released_at IS NULL;

  RETURN GREATEST(_stock - _reserved, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.get_transferable_inventory_stock(uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_transferable_inventory_stock(uuid,uuid,uuid) TO authenticated;

-- The transfer RPC must never be callable by anonymous QR customers.
REVOKE ALL ON FUNCTION public.transfer_inventory_between_branches(uuid,uuid,uuid,uuid,uuid,uuid,numeric,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transfer_inventory_between_branches(uuid,uuid,uuid,uuid,uuid,uuid,numeric,text) TO authenticated;

REVOKE ALL ON public.inventory_transfers FROM PUBLIC, anon;
GRANT SELECT ON public.inventory_transfers TO authenticated;
