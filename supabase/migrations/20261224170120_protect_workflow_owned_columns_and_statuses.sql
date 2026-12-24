-- Protect workflow-owned columns from direct client writes. Only validated RPCs
-- (owned by postgres) may set bill-request metadata or transition item statuses.
REVOKE UPDATE ON TABLE public.waiter_calls FROM anon, authenticated;
GRANT UPDATE (status) ON TABLE public.waiter_calls TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.guard_table_order_bill_request_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.bill_requested_at IS DISTINCT FROM OLD.bill_requested_at
     AND current_user <> 'postgres' THEN
    RAISE EXCEPTION 'La solicitud de cuenta solo puede modificarse mediante el flujo autorizado';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_table_order_bill_request_write ON public.table_orders;
CREATE TRIGGER trg_guard_table_order_bill_request_write
  BEFORE UPDATE OF bill_requested_at ON public.table_orders
  FOR EACH ROW EXECUTE FUNCTION public.guard_table_order_bill_request_write();

CREATE OR REPLACE FUNCTION public.guard_table_order_item_status_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE _o public.table_orders; _actor uuid := public.current_app_user_id();
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status OR current_user = 'postgres' THEN
    RETURN NEW;
  END IF;

  SELECT * INTO _o FROM public.table_orders WHERE id = NEW.order_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comanda no encontrada'; END IF;

  IF NEW.status IN ('preparing','ready') THEN
    IF NOT public.has_branch_role(_actor,_o.tenant_id,_o.branch_id,ARRAY['owner','admin','manager','kitchen']::public.app_role[]) THEN
      RAISE EXCEPTION 'Solo cocina puede cambiar el estado de preparación';
    END IF;
    IF _o.status <> 'open' THEN RAISE EXCEPTION 'La comanda no está abierta'; END IF;
  ELSIF NEW.status = 'dispatched' THEN
    IF OLD.status <> 'ready' THEN RAISE EXCEPTION 'El producto debe estar listo antes de servirlo'; END IF;
    IF NOT public.has_branch_role(_actor,_o.tenant_id,_o.branch_id,ARRAY['owner','admin','manager','waiter']::public.app_role[]) THEN
      RAISE EXCEPTION 'Solo el camarero puede marcar productos como servidos';
    END IF;
  ELSIF NEW.status = 'cancelled' THEN
    IF NOT public.has_branch_role(_actor,_o.tenant_id,_o.branch_id,ARRAY['owner','admin','manager','waiter']::public.app_role[]) THEN
      RAISE EXCEPTION 'No tienes permiso para cancelar este producto';
    END IF;
  ELSE
    RAISE EXCEPTION 'El estado solo puede cambiarse mediante una acción autorizada';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_table_order_item_status_write ON public.table_order_items;
CREATE TRIGGER trg_guard_table_order_item_status_write
  BEFORE UPDATE OF status ON public.table_order_items
  FOR EACH ROW EXECUTE FUNCTION public.guard_table_order_item_status_write();
