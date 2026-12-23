-- Atomic, audited inventory transfer between branches of the same tenant.
CREATE TABLE IF NOT EXISTS public.inventory_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  from_branch_id uuid NOT NULL REFERENCES public.branches(id),
  to_branch_id uuid NOT NULL REFERENCES public.branches(id),
  from_center_id uuid NOT NULL REFERENCES public.inventory_centers(id),
  to_center_id uuid NOT NULL REFERENCES public.inventory_centers(id),
  product_id uuid NOT NULL REFERENCES public.products(id),
  quantity numeric NOT NULL CHECK (quantity > 0),
  reason text,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (from_branch_id <> to_branch_id OR from_center_id <> to_center_id)
);

ALTER TABLE public.inventory_transfers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS inventory_transfers_select ON public.inventory_transfers;
CREATE POLICY inventory_transfers_select
  ON public.inventory_transfers FOR SELECT TO authenticated
  USING (
    public.has_branch_role(auth.uid(), tenant_id, from_branch_id,
      ARRAY['owner','admin','manager','inventory']::public.app_role[])
    OR public.has_branch_role(auth.uid(), tenant_id, to_branch_id,
      ARRAY['owner','admin','manager','inventory']::public.app_role[])
  );
REVOKE ALL ON public.inventory_transfers FROM anon, authenticated;
GRANT SELECT ON public.inventory_transfers TO authenticated;

CREATE OR REPLACE FUNCTION public.transfer_inventory_between_branches(
  _tenant_id uuid,
  _from_branch_id uuid,
  _to_branch_id uuid,
  _product_id uuid,
  _from_center_id uuid,
  _to_center_id uuid,
  _quantity numeric,
  _reason text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _user_id uuid := auth.uid();
  _source_stock numeric;
  _transfer_id uuid;
BEGIN
  IF _user_id IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF _quantity IS NULL OR _quantity <= 0 THEN RAISE EXCEPTION 'La cantidad debe ser mayor que cero'; END IF;
  IF _quantity <> round(_quantity, 3) THEN RAISE EXCEPTION 'La cantidad admite como máximo tres decimales'; END IF;
  IF _from_branch_id = _to_branch_id AND _from_center_id = _to_center_id THEN
    RAISE EXCEPTION 'El origen y el destino no pueden ser iguales';
  END IF;

  IF NOT public.has_branch_role(_user_id, _tenant_id, _from_branch_id,
      ARRAY['owner','admin','manager','inventory']::public.app_role[])
     OR NOT public.has_branch_role(_user_id, _tenant_id, _to_branch_id,
      ARRAY['owner','admin','manager','inventory']::public.app_role[]) THEN
    RAISE EXCEPTION 'No tienes permisos para transferir entre estas sucursales';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.branches
    WHERE id = _from_branch_id AND tenant_id = _tenant_id AND status = 'active'
  ) OR NOT EXISTS (
    SELECT 1 FROM public.branches
    WHERE id = _to_branch_id AND tenant_id = _tenant_id AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'La sucursal de origen o destino no está activa';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = _product_id AND tenant_id = _tenant_id AND status = 'active') THEN
    RAISE EXCEPTION 'Producto no válido para este negocio';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.inventory_centers WHERE id = _from_center_id AND tenant_id = _tenant_id AND branch_id = _from_branch_id AND status = 'active') THEN
    RAISE EXCEPTION 'Centro de origen no válido';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.inventory_centers WHERE id = _to_center_id AND tenant_id = _tenant_id AND branch_id = _to_branch_id AND status = 'active') THEN
    RAISE EXCEPTION 'Centro de destino no válido';
  END IF;

  SELECT quantity INTO _source_stock
  FROM public.inventory_stocks
  WHERE inventory_center_id = _from_center_id AND product_id = _product_id
  FOR UPDATE;

  IF NOT FOUND OR COALESCE(_source_stock, 0) < _quantity THEN
    RAISE EXCEPTION 'Stock insuficiente en el centro de origen';
  END IF;

  INSERT INTO public.inventory_transfers (
    tenant_id, from_branch_id, to_branch_id, from_center_id, to_center_id,
    product_id, quantity, reason, user_id
  ) VALUES (
    _tenant_id, _from_branch_id, _to_branch_id, _from_center_id, _to_center_id,
    _product_id, _quantity, NULLIF(trim(_reason), ''), _user_id
  ) RETURNING id INTO _transfer_id;

  UPDATE public.inventory_stocks
  SET quantity = quantity - _quantity, updated_at = now()
  WHERE inventory_center_id = _from_center_id AND product_id = _product_id;

  INSERT INTO public.inventory_stocks (tenant_id, branch_id, inventory_center_id, product_id, quantity)
  VALUES (_tenant_id, _to_branch_id, _to_center_id, _product_id, _quantity)
  ON CONFLICT (inventory_center_id, product_id)
  DO UPDATE SET quantity = public.inventory_stocks.quantity + EXCLUDED.quantity, updated_at = now();

  INSERT INTO public.inventory_movements (
    tenant_id, branch_id, inventory_center_id, product_id, movement_type,
    quantity, reason, reference_type, reference_id, user_id
  ) VALUES
    (_tenant_id, _from_branch_id, _from_center_id, _product_id, 'transfer'::public.movement_type,
     _quantity, COALESCE(NULLIF(trim(_reason), ''), 'Transferencia hacia otra sucursal'), 'inventory_transfer', _transfer_id, _user_id),
    (_tenant_id, _to_branch_id, _to_center_id, _product_id, 'transfer'::public.movement_type,
     _quantity, COALESCE(NULLIF(trim(_reason), ''), 'Transferencia recibida desde otra sucursal'), 'inventory_transfer', _transfer_id, _user_id);

  RETURN _transfer_id;
END;
$$;

REVOKE ALL ON FUNCTION public.transfer_inventory_between_branches(uuid, uuid, uuid, uuid, uuid, uuid, numeric, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.transfer_inventory_between_branches(uuid, uuid, uuid, uuid, uuid, uuid, numeric, text) TO authenticated;
