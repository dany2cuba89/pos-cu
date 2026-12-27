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

  IF TG_OP = 'UPDATE' THEN
    IF NEW.status IN ('cancelled', 'dispatched') THEN
      UPDATE public.qr_inventory_reservations
         SET released_at = COALESCE(released_at, now())
       WHERE table_order_item_id = NEW.id AND released_at IS NULL;
      RETURN NEW;
    END IF;

    -- Kitchen status changes do not alter the reservation allocation.
    IF NEW.quantity IS NOT DISTINCT FROM OLD.quantity
       AND NEW.product_id IS NOT DISTINCT FROM OLD.product_id THEN
      RETURN NEW;
    END IF;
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
AFTER INSERT OR UPDATE OF quantity, product_id, status OR DELETE
ON public.table_order_items
FOR EACH ROW
EXECUTE FUNCTION public.sync_table_item_inventory_reservation();
