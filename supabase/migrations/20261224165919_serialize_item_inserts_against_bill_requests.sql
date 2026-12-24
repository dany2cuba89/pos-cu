CREATE OR REPLACE FUNCTION public.guard_table_order_item_insert_after_bill()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE _bill_requested_at timestamptz;
BEGIN
  SELECT bill_requested_at INTO _bill_requested_at
  FROM public.table_orders
  WHERE id = NEW.order_id
  FOR UPDATE;
  IF _bill_requested_at IS NOT NULL THEN
    RAISE EXCEPTION 'La cuenta ya fue solicitada. Pide al camarero que reabra la comanda para agregar productos.';
  END IF;
  RETURN NEW;
END;
$$;
