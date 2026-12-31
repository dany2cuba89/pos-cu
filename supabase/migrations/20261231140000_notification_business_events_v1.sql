-- Harden targeted delivery: even direct-to-user notifications require an active
-- membership in the event tenant and branch (or tenant-wide branch scope).
CREATE OR REPLACE FUNCTION public.create_notification_event(
  p_tenant_id uuid,
  p_branch_id uuid,
  p_event_type text,
  p_title text,
  p_body text,
  p_roles text[],
  p_entity_type text DEFAULT NULL,
  p_entity_id uuid DEFAULT NULL,
  p_route text DEFAULT NULL,
  p_event_key text DEFAULT NULL,
  p_priority text DEFAULT 'normal',
  p_target_user_id uuid DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public','auth','pg_temp'
AS $$
DECLARE
  _notification_id uuid;
BEGIN
  INSERT INTO public.notifications
    (tenant_id, branch_id, event_type, title, body, entity_type, entity_id, route, event_key, priority)
  VALUES
    (p_tenant_id, p_branch_id, p_event_type, p_title, COALESCE(p_body,''), p_entity_type, p_entity_id, p_route,
     p_event_key, COALESCE(p_priority,'normal'))
  ON CONFLICT (event_key) DO UPDATE SET event_key = EXCLUDED.event_key
  RETURNING id INTO _notification_id;

  INSERT INTO public.notification_recipients (notification_id, user_id)
  SELECT _notification_id, ur.user_id
  FROM public.user_roles ur
  WHERE ur.user_id IS NOT NULL
    AND (
      (
        p_target_user_id IS NOT NULL
        AND ur.user_id = p_target_user_id
        AND ur.tenant_id = p_tenant_id
        AND (ur.branch_id IS NULL OR ur.branch_id = p_branch_id)
      )
      OR
      (
        p_target_user_id IS NULL
        AND (
          ur.role::text = 'super_admin'
          OR (
            ur.tenant_id = p_tenant_id
            AND (ur.branch_id IS NULL OR ur.branch_id = p_branch_id)
            AND ur.role::text = ANY(COALESCE(p_roles, ARRAY[]::text[]))
          )
        )
      )
    )
  ON CONFLICT (notification_id, user_id) DO NOTHING;

  RETURN _notification_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_notification_event(uuid,uuid,text,text,text,text[],text,uuid,text,text,text,uuid) FROM PUBLIC, anon, authenticated;

-- Business event integrations for the persistent, recipient-scoped notification center.
-- Every event is dispatched by trusted database triggers and delivered only to
-- users holding the relevant role in the affected branch (or tenant-wide scope).

CREATE OR REPLACE FUNCTION public.dispatch_cash_session_notification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  _event text;
  _title text;
  _body text;
  _priority text := 'normal';
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status::text <> 'open' THEN RETURN NEW; END IF;
    _event := 'cash.session_opened';
    _title := 'Caja abierta';
    _body := 'Se abrió una sesión de caja.';
  ELSE
    IF OLD.status::text IS NOT DISTINCT FROM NEW.status::text THEN RETURN NEW; END IF;
    IF NEW.status::text <> 'closed' THEN RETURN NEW; END IF;
    _event := 'cash.session_closed';
    _title := CASE WHEN COALESCE(NEW.difference,0) = 0 THEN 'Caja cerrada' ELSE 'Caja cerrada con diferencia' END;
    _body := 'La sesión cerró con una diferencia de ' || to_char(COALESCE(NEW.difference,0), 'FM999999990.00') || '.';
    _priority := CASE WHEN COALESCE(NEW.difference,0) = 0 THEN 'normal' ELSE 'urgent' END;
  END IF;

  PERFORM public.create_notification_event(
    NEW.tenant_id, NEW.branch_id, _event, _title, _body,
    ARRAY['owner','admin','manager','cashier'],
    'cash_session', NEW.id, '/cash',
    _event || ':' || NEW.id::text, _priority
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_dispatch_cash_session_notification ON public.cash_sessions;
CREATE TRIGGER trg_dispatch_cash_session_notification
AFTER INSERT OR UPDATE OF status ON public.cash_sessions
FOR EACH ROW EXECUTE FUNCTION public.dispatch_cash_session_notification();

-- Do not broadcast every ordinary sale. Cancellation/refund events require
-- management review and are sent to cash and management roles only.
CREATE OR REPLACE FUNCTION public.dispatch_sale_exception_notification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  _status text := NEW.status::text;
BEGIN
  IF _status NOT IN ('cancelled','refunded','partially_refunded') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status::text IS NOT DISTINCT FROM _status THEN RETURN NEW; END IF;

  PERFORM public.create_notification_event(
    NEW.tenant_id, NEW.branch_id,
    CASE _status
      WHEN 'cancelled' THEN 'sales.sale_cancelled'
      WHEN 'refunded' THEN 'sales.sale_refunded'
      ELSE 'sales.sale_partially_refunded'
    END,
    CASE _status
      WHEN 'cancelled' THEN 'Venta anulada'
      WHEN 'refunded' THEN 'Venta reembolsada'
      ELSE 'Devolución parcial'
    END,
    'Ticket #' || COALESCE(NEW.ticket_number::text, '—') || ' · ' ||
      to_char(COALESCE(NEW.total,0), 'FM999999990.00') || ' CUP',
    ARRAY['owner','admin','manager','cashier'],
    'sale', NEW.id, '/sales',
    'sale-status:' || NEW.id::text || ':' || _status, 'high'
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_dispatch_sale_exception_notification ON public.sales;
CREATE TRIGGER trg_dispatch_sale_exception_notification
AFTER INSERT OR UPDATE OF status ON public.sales
FOR EACH ROW EXECUTE FUNCTION public.dispatch_sale_exception_notification();

CREATE OR REPLACE FUNCTION public.dispatch_expense_notification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
BEGIN
  PERFORM public.create_notification_event(
    NEW.tenant_id, NEW.branch_id, 'finance.expense_created',
    'Nuevo gasto registrado',
    COALESCE(NULLIF(NEW.description,''),'Gasto') || ' · ' ||
      to_char(COALESCE(NEW.amount,0), 'FM999999990.00') || ' CUP',
    ARRAY['owner','admin','manager'],
    'expense', NEW.id, '/expenses',
    'expense-created:' || NEW.id::text, 'normal'
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_dispatch_expense_notification ON public.expenses;
CREATE TRIGGER trg_dispatch_expense_notification
AFTER INSERT ON public.expenses
FOR EACH ROW EXECUTE FUNCTION public.dispatch_expense_notification();

-- A transfer is visible to inventory/management at both ends, never to unrelated branches.
CREATE OR REPLACE FUNCTION public.dispatch_inventory_transfer_notification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  _product_name text;
  _from_name text;
  _to_name text;
BEGIN
  SELECT name INTO _product_name FROM public.products WHERE id = NEW.product_id;
  SELECT name INTO _from_name FROM public.branches WHERE id = NEW.from_branch_id;
  SELECT name INTO _to_name FROM public.branches WHERE id = NEW.to_branch_id;

  PERFORM public.create_notification_event(
    NEW.tenant_id, NEW.from_branch_id, 'inventory.transfer_sent',
    'Transferencia enviada',
    COALESCE(_product_name,'Producto') || ' · ' || NEW.quantity::text ||
      ' · destino: ' || COALESCE(_to_name,'otra sucursal'),
    ARRAY['owner','admin','manager','inventory'],
    'inventory_transfer', NEW.id, '/inventory',
    'inventory-transfer:' || NEW.id::text || ':origin', 'normal'
  );

  PERFORM public.create_notification_event(
    NEW.tenant_id, NEW.to_branch_id, 'inventory.transfer_received',
    'Transferencia recibida',
    COALESCE(_product_name,'Producto') || ' · ' || NEW.quantity::text ||
      ' · origen: ' || COALESCE(_from_name,'otra sucursal'),
    ARRAY['owner','admin','manager','inventory'],
    'inventory_transfer', NEW.id, '/inventory',
    'inventory-transfer:' || NEW.id::text || ':destination', 'high'
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_dispatch_inventory_transfer_notification ON public.inventory_transfers;
CREATE TRIGGER trg_dispatch_inventory_transfer_notification
AFTER INSERT ON public.inventory_transfers
FOR EACH ROW EXECUTE FUNCTION public.dispatch_inventory_transfer_notification();

CREATE OR REPLACE FUNCTION public.dispatch_production_order_notification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  _status text := NEW.status::text;
  _product_name text;
BEGIN
  IF _status NOT IN ('in_progress','completed','cancelled') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status::text IS NOT DISTINCT FROM _status THEN RETURN NEW; END IF;
  SELECT name INTO _product_name FROM public.products WHERE id = NEW.product_id;

  PERFORM public.create_notification_event(
    NEW.tenant_id, NEW.branch_id,
    'production.order_' || _status,
    CASE _status
      WHEN 'in_progress' THEN 'Producción iniciada'
      WHEN 'completed' THEN 'Producción completada'
      ELSE 'Orden de producción cancelada'
    END,
    COALESCE(_product_name,'Producto') || ' · planificado: ' ||
      COALESCE(NEW.planned_quantity,0)::text || ' · producido: ' ||
      COALESCE(NEW.produced_quantity,0)::text,
    ARRAY['owner','admin','manager','kitchen','inventory'],
    'production_order', NEW.id, '/production',
    'production-order:' || NEW.id::text || ':' || _status,
    CASE WHEN _status = 'cancelled' THEN 'high' ELSE 'normal' END
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_dispatch_production_order_notification ON public.production_orders;
CREATE TRIGGER trg_dispatch_production_order_notification
AFTER INSERT OR UPDATE OF status ON public.production_orders
FOR EACH ROW EXECUTE FUNCTION public.dispatch_production_order_notification();

-- Delivery workflow changes go to delivery operations and management.
CREATE OR REPLACE FUNCTION public.dispatch_delivery_order_notification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  _status text := NEW.status::text;
  _old_status text := NULL;
  _roles text[] := ARRAY['owner','admin','manager','courier'];
  _title text;
  _body text;
  _courier_user_id uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    _old_status := OLD.status::text;
    IF _old_status IS NOT DISTINCT FROM _status
      AND OLD.courier_id IS NOT DISTINCT FROM NEW.courier_id THEN
      RETURN NEW;
    END IF;
  END IF;

  IF _status NOT IN ('received','assigned','on_way','delivered','cancelled') THEN RETURN NEW; END IF;
  _title := CASE _status
    WHEN 'received' THEN 'Nuevo domicilio'
    WHEN 'assigned' THEN 'Domicilio asignado'
    WHEN 'on_way' THEN 'Domicilio en camino'
    WHEN 'delivered' THEN 'Domicilio entregado'
    ELSE 'Domicilio cancelado'
  END;
  _body := COALESCE(NEW.customer_name,'Cliente') || ' · ' ||
    COALESCE(NULLIF(NEW.neighborhood,''), NULLIF(NEW.address,''), 'Dirección no indicada');
  IF _status IN ('delivered','cancelled') THEN
    _roles := ARRAY['owner','admin','manager','courier'];
  END IF;

  IF _status IN ('assigned','on_way') AND NEW.courier_id IS NOT NULL THEN
    SELECT e.user_id INTO _courier_user_id
    FROM public.employees e
    WHERE e.id = NEW.courier_id AND e.tenant_id = NEW.tenant_id;

    -- The assigned employee receives a private notification; operations managers
    -- receive a separate branch-scoped event for oversight.
    IF _courier_user_id IS NOT NULL THEN
      PERFORM public.create_notification_event(
        NEW.tenant_id, NEW.branch_id, 'delivery.order_' || _status,
        _title, _body, ARRAY[]::text[],
        'delivery_order', NEW.id, '/courier',
        'delivery-order:' || NEW.id::text || ':' || _status || ':courier:' || NEW.courier_id::text,
        'high', _courier_user_id
      );
    END IF;
    PERFORM public.create_notification_event(
      NEW.tenant_id, NEW.branch_id, 'delivery.order_' || _status,
      _title, _body, ARRAY['owner','admin','manager','courier'],
      'delivery_order', NEW.id, '/delivery',
      'delivery-order:' || NEW.id::text || ':' || _status || ':ops:' || COALESCE(NEW.courier_id::text,'unassigned'),
      'normal'
    );
  ELSE
    PERFORM public.create_notification_event(
      NEW.tenant_id, NEW.branch_id, 'delivery.order_' || _status,
      _title, _body, _roles,
      'delivery_order', NEW.id, '/delivery',
      'delivery-order:' || NEW.id::text || ':' || _status,
      CASE WHEN _status = 'cancelled' THEN 'high' ELSE 'normal' END
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_dispatch_delivery_order_notification ON public.delivery_orders;
CREATE TRIGGER trg_dispatch_delivery_order_notification
AFTER INSERT OR UPDATE OF status, courier_id ON public.delivery_orders
FOR EACH ROW EXECUTE FUNCTION public.dispatch_delivery_order_notification();

-- Trigger functions are internal entry points, not callable RPCs.
REVOKE ALL ON FUNCTION public.dispatch_cash_session_notification() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dispatch_sale_exception_notification() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dispatch_expense_notification() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dispatch_inventory_transfer_notification() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dispatch_production_order_notification() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dispatch_delivery_order_notification() FROM PUBLIC, anon, authenticated;


-- Shift assignments are sent to the assigned employee; attendance changes
-- are visible to the employee and branch management.
CREATE OR REPLACE FUNCTION public.dispatch_employee_shift_notification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  _employee_name text;
  _employee_user_id uuid;
  _event text;
  _title text;
  _body text;
  _key text;
BEGIN
  SELECT e.full_name, e.user_id
    INTO _employee_name, _employee_user_id
  FROM public.employees e
  WHERE e.id = NEW.employee_id AND e.tenant_id = NEW.tenant_id;

  IF TG_OP = 'INSERT' THEN
    _event := 'staff.shift_scheduled';
    _title := 'Nuevo turno asignado';
    _body := COALESCE(_employee_name,'Empleado') || ' · ' ||
      to_char(NEW.scheduled_start AT TIME ZONE 'America/Havana','DD/MM HH24:MI') ||
      ' – ' || to_char(NEW.scheduled_end AT TIME ZONE 'America/Havana','HH24:MI');
    _key := 'employee-shift:' || NEW.id::text || ':scheduled';
  ELSIF OLD.check_in IS NULL AND NEW.check_in IS NOT NULL THEN
    _event := 'staff.shift_check_in';
    _title := 'Entrada registrada';
    _body := COALESCE(_employee_name,'Empleado') || ' registró su entrada.';
    _key := 'employee-shift:' || NEW.id::text || ':check-in';
  ELSIF OLD.check_out IS NULL AND NEW.check_out IS NOT NULL THEN
    _event := 'staff.shift_check_out';
    _title := 'Salida registrada';
    _body := COALESCE(_employee_name,'Empleado') || ' registró su salida.';
    _key := 'employee-shift:' || NEW.id::text || ':check-out';
  ELSE
    RETURN NEW;
  END IF;

  IF _employee_user_id IS NOT NULL THEN
    PERFORM public.create_notification_event(
      NEW.tenant_id, NEW.branch_id, _event, _title, _body,
      ARRAY[]::text[], 'employee_shift', NEW.id, '/shifts',
      _key || ':employee', 'normal', _employee_user_id
    );
  END IF;

  PERFORM public.create_notification_event(
    NEW.tenant_id, NEW.branch_id, _event, _title, _body,
    ARRAY['owner','admin','manager'],
    'employee_shift', NEW.id, '/shifts',
    _key || ':management', 'normal'
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_dispatch_employee_shift_notification ON public.employee_shifts;
CREATE TRIGGER trg_dispatch_employee_shift_notification
AFTER INSERT OR UPDATE OF check_in, check_out ON public.employee_shifts
FOR EACH ROW EXECUTE FUNCTION public.dispatch_employee_shift_notification();

REVOKE ALL ON FUNCTION public.dispatch_employee_shift_notification() FROM PUBLIC, anon, authenticated;
