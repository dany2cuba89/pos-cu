CREATE OR REPLACE FUNCTION public.snapshot_sale_item_currency()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_currency text;
  v_rate numeric(20,8);
BEGIN
  SELECT price_currency INTO v_currency
    FROM public.products
   WHERE id = NEW.product_id AND tenant_id = NEW.tenant_id;
  v_currency := COALESCE(v_currency, 'CUP');

  IF v_currency = 'CUP' THEN
    NEW.price_currency := 'CUP';
    NEW.exchange_rate := 1;
    NEW.original_unit_price := NEW.unit_price;
    RETURN NEW;
  END IF;

  SELECT rate INTO v_rate
    FROM public.exchange_rates
   WHERE base_currency = 'CUP'
     AND quote_currency = v_currency
     AND source = 'elTOQUE'
   ORDER BY fetched_at DESC
   LIMIT 1;

  IF v_rate IS NULL OR v_rate <= 0 THEN
    RAISE EXCEPTION 'No existe una tasa vigente de elTOQUE para %; no se puede cerrar la venta', v_currency;
  END IF;

  NEW.price_currency := v_currency;
  NEW.exchange_rate := v_rate;
  NEW.original_unit_price := round(NEW.unit_price / v_rate, 6);
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.snapshot_sale_item_currency() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS sale_items_snapshot_currency ON public.sale_items;
CREATE TRIGGER sale_items_snapshot_currency
BEFORE INSERT ON public.sale_items
FOR EACH ROW EXECUTE FUNCTION public.snapshot_sale_item_currency();
