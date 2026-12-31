-- Central, recipient-scoped notification inbox with durable per-user read state.
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  entity_type text,
  entity_id uuid,
  route text,
  event_key text UNIQUE,
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notification_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id uuid NOT NULL REFERENCES public.notifications(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  delivered_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  archived_at timestamptz,
  UNIQUE (notification_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_notifications_tenant_branch_created
  ON public.notifications(tenant_id, branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notification_recipients_user_unread
  ON public.notification_recipients(user_id, read_at, delivered_at DESC);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_recipients DROP CONSTRAINT IF EXISTS notification_recipients_user_id_fkey;
ALTER TABLE public.notification_recipients ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notifications, public.notification_recipients FROM PUBLIC, anon;
GRANT SELECT ON public.notifications, public.notification_recipients TO authenticated;
GRANT UPDATE (read_at, archived_at) ON public.notification_recipients TO authenticated;

DROP POLICY IF EXISTS notifications_recipient_read ON public.notifications;
CREATE POLICY notifications_recipient_read ON public.notifications
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.notification_recipients nr
    WHERE nr.notification_id = notifications.id AND nr.user_id = public.current_app_user_id()
  ));

DROP POLICY IF EXISTS notification_recipients_own_read ON public.notification_recipients;
CREATE POLICY notification_recipients_own_read ON public.notification_recipients
  FOR SELECT TO authenticated USING (user_id = public.current_app_user_id());

DROP POLICY IF EXISTS notification_recipients_own_update ON public.notification_recipients;
CREATE POLICY notification_recipients_own_update ON public.notification_recipients
  FOR UPDATE TO authenticated USING (user_id = public.current_app_user_id()) WITH CHECK (user_id = public.current_app_user_id());

-- Only trusted database triggers call this SECURITY DEFINER dispatcher.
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
      (p_target_user_id IS NOT NULL AND ur.user_id = p_target_user_id)
      OR
      (p_target_user_id IS NULL AND (
        ur.role::text = 'super_admin'
        OR (
          ur.tenant_id = p_tenant_id
          AND (ur.branch_id IS NULL OR ur.branch_id = p_branch_id)
          AND ur.role::text = ANY(COALESCE(p_roles, ARRAY[]::text[]))
        )
      ))
    )
  ON CONFLICT (notification_id, user_id) DO NOTHING;

  RETURN _notification_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_notification_event(uuid,uuid,text,text,text,text[],text,uuid,text,text,text,uuid) FROM PUBLIC, anon, authenticated;

-- Stock exhaustion is delivered to inventory and management roles, not every branch member.
CREATE OR REPLACE FUNCTION public.dispatch_stock_exhaustion_notification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
BEGIN
  PERFORM public.create_notification_event(
    NEW.tenant_id, NEW.branch_id, 'inventory.stock_exhausted',
    'Producto agotado', NEW.product_name || ' se agotó en esta sucursal.',
    ARRAY['owner','admin','manager','inventory'],
    'product', NEW.product_id, '/inventory',
    'stock-exhausted:' || NEW.id::text, 'high'
  );
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_dispatch_stock_exhaustion_notification ON public.stock_exhaustion_alerts;
CREATE TRIGGER trg_dispatch_stock_exhaustion_notification
AFTER INSERT ON public.stock_exhaustion_alerts
FOR EACH ROW EXECUTE FUNCTION public.dispatch_stock_exhaustion_notification();

-- Waiter calls and bill requests go only to the service roles responsible for them.
CREATE OR REPLACE FUNCTION public.dispatch_waiter_call_notification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  _table_name text;
  _roles text[];
  _type text;
  _title text;
  _body text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' THEN RETURN NEW; END IF;
  ELSIF NOT (NEW.status = 'pending' AND OLD.status IS DISTINCT FROM NEW.status)
    AND NOT (NEW.is_bill_request IS TRUE AND OLD.is_bill_request IS DISTINCT FROM NEW.is_bill_request) THEN
    RETURN NEW;
  END IF;

  SELECT t.name INTO _table_name FROM public.tables t WHERE t.id = NEW.table_id;
  IF NEW.is_bill_request THEN
    _roles := ARRAY['owner','admin','manager','waiter','cashier','staff'];
    _type := 'service.bill_requested';
    _title := 'Cuenta solicitada';
    _body := 'Mesa ' || COALESCE(_table_name,'—') || ' solicitó la cuenta.';
  ELSE
    _roles := ARRAY['owner','admin','manager','waiter','staff'];
    _type := 'service.waiter_call';
    _title := 'Llamada de camarero';
    _body := 'La mesa ' || COALESCE(_table_name,'—') || ' necesita atención.';
  END IF;

  PERFORM public.create_notification_event(
    NEW.tenant_id, NEW.branch_id, _type, _title, _body, _roles,
    'waiter_call', NEW.id, '/waiter',
    'waiter-call:' || NEW.id::text || ':' || CASE WHEN NEW.is_bill_request THEN 'bill' ELSE 'call' END,
    'high'
  );
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_dispatch_waiter_call_notification ON public.waiter_calls;
CREATE TRIGGER trg_dispatch_waiter_call_notification
AFTER INSERT OR UPDATE OF status, is_bill_request ON public.waiter_calls
FOR EACH ROW EXECUTE FUNCTION public.dispatch_waiter_call_notification();

-- QR order items are the reliable source marker; one durable event per item avoids losing
-- additional items added to an already-open order.
CREATE OR REPLACE FUNCTION public.dispatch_qr_order_item_notification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','pg_temp'
AS $$
DECLARE
  _order public.table_orders%ROWTYPE;
  _table_name text;
BEGIN
  SELECT * INTO _order FROM public.table_orders WHERE id = NEW.order_id;
  IF NOT FOUND OR COALESCE(_order.notes,'') NOT LIKE '%[QR]%' THEN RETURN NEW; END IF;
  SELECT t.name INTO _table_name FROM public.tables t WHERE t.id = _order.table_id;

  PERFORM public.create_notification_event(
    _order.tenant_id, _order.branch_id, 'service.qr_order_item',
    'Nuevo pedido por QR',
    COALESCE(_table_name,'Mesa') || ' · ' || COALESCE(NEW.quantity,1)::text || '× ' || COALESCE(NEW.product_name,'Producto'),
    ARRAY['owner','admin','manager','waiter','kitchen'],
    'table_order', _order.id, '/tables/' || _order.id::text,
    'qr-order-item:' || NEW.id::text, 'high'
  );
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_dispatch_qr_order_item_notification ON public.table_order_items;
CREATE TRIGGER trg_dispatch_qr_order_item_notification
AFTER INSERT ON public.table_order_items
FOR EACH ROW EXECUTE FUNCTION public.dispatch_qr_order_item_notification();

-- Keep the legacy stock event table restricted to the roles that own inventory work.
DROP POLICY IF EXISTS stock_exhaustion_alerts_branch_read ON public.stock_exhaustion_alerts;
CREATE POLICY stock_exhaustion_alerts_branch_read ON public.stock_exhaustion_alerts
  FOR SELECT TO authenticated
  USING (public.has_branch_role(
    public.current_app_user_id(), tenant_id, branch_id,
    ARRAY['owner','admin','manager','inventory']::public.app_role[]
  ));

-- Enable recipient INSERT events for cross-device inbox refresh.
DO $$
BEGIN
  ALTER TABLE public.notification_recipients REPLICA IDENTITY FULL;
  ALTER PUBLICATION supabase_realtime ADD TABLE public.notification_recipients;
EXCEPTION WHEN duplicate_object THEN NULL;
END;
$$;

-- Trigger entry points must not be callable as PostgREST RPC endpoints.
REVOKE ALL ON FUNCTION public.dispatch_stock_exhaustion_notification() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dispatch_waiter_call_notification() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dispatch_qr_order_item_notification() FROM PUBLIC, anon, authenticated;
