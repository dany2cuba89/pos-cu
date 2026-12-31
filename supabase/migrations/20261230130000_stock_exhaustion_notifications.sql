-- Persist and broadcast a notification when a product's aggregate branch stock
-- transitions from positive to zero/negative across all active inventory centers.
CREATE TABLE IF NOT EXISTS public.stock_exhaustion_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  product_name text NOT NULL,
  stock_after numeric NOT NULL DEFAULT 0,
  exhausted_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_exhaustion_alerts_branch_time
  ON public.stock_exhaustion_alerts(branch_id, exhausted_at DESC);

ALTER TABLE public.stock_exhaustion_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stock_exhaustion_alerts FROM PUBLIC, anon;
GRANT SELECT ON public.stock_exhaustion_alerts TO authenticated;

DROP POLICY IF EXISTS stock_exhaustion_alerts_branch_read ON public.stock_exhaustion_alerts;
CREATE POLICY stock_exhaustion_alerts_branch_read
  ON public.stock_exhaustion_alerts
  FOR SELECT TO authenticated
  USING (
    public.has_branch_role(
      public.current_app_user_id(),
      tenant_id,
      branch_id,
      ARRAY['owner','admin','manager','cashier','inventory','staff','waiter','courier','kitchen']::public.app_role[]
    )
  );

CREATE OR REPLACE FUNCTION public.notify_product_stock_exhausted()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public','realtime','pg_temp'
AS $$
DECLARE
  _branch_id uuid;
  _product_id uuid;
  _tenant_id uuid;
  _delta numeric;
  _current_stock numeric;
  _previous_stock numeric;
  _product_name text;
  _alert_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    _branch_id := OLD.branch_id;
    _product_id := OLD.product_id;
    _tenant_id := OLD.tenant_id;
    _delta := -OLD.quantity;
  ELSIF TG_OP = 'INSERT' THEN
    _branch_id := NEW.branch_id;
    _product_id := NEW.product_id;
    _tenant_id := NEW.tenant_id;
    _delta := NEW.quantity;
  ELSE
    IF OLD.branch_id IS DISTINCT FROM NEW.branch_id
       OR OLD.product_id IS DISTINCT FROM NEW.product_id THEN
      RETURN NEW;
    END IF;
    _branch_id := NEW.branch_id;
    _product_id := NEW.product_id;
    _tenant_id := NEW.tenant_id;
    _delta := NEW.quantity - OLD.quantity;
  END IF;

  IF _delta = 0 THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  -- Serialize stock transitions per branch/product so simultaneous deductions
  -- from different inventory centers cannot miss the final transition to zero.
  PERFORM pg_advisory_xact_lock(hashtext(_branch_id::text), hashtext(_product_id::text));

  SELECT COALESCE(SUM(s.quantity), 0)
    INTO _current_stock
  FROM public.inventory_stocks s
  JOIN public.inventory_centers ic
    ON ic.id = s.inventory_center_id
   AND ic.branch_id = s.branch_id
   AND ic.tenant_id = s.tenant_id
   AND ic.status = 'active'
  WHERE s.branch_id = _branch_id
    AND s.product_id = _product_id;

  _previous_stock := _current_stock - _delta;

  IF _previous_stock > 0 AND _current_stock <= 0 THEN
    SELECT p.name INTO _product_name
    FROM public.products p
    WHERE p.id = _product_id AND p.tenant_id = _tenant_id;

    INSERT INTO public.stock_exhaustion_alerts
      (tenant_id, branch_id, product_id, product_name, stock_after)
    VALUES
      (_tenant_id, _branch_id, _product_id, COALESCE(_product_name, 'Producto'), _current_stock)
    RETURNING id INTO _alert_id;

    PERFORM realtime.send(
      jsonb_build_object(
        'id', _alert_id,
        'tenant_id', _tenant_id,
        'branch_id', _branch_id,
        'product_id', _product_id,
        'product_name', COALESCE(_product_name, 'Producto'),
        'stock_after', _current_stock,
        'exhausted_at', now()
      ),
      'stock-exhausted',
      'stock-alerts:' || _branch_id::text,
      false
    );
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_product_stock_exhausted ON public.inventory_stocks;
CREATE TRIGGER trg_notify_product_stock_exhausted
AFTER INSERT OR UPDATE OF quantity OR DELETE ON public.inventory_stocks
FOR EACH ROW
EXECUTE FUNCTION public.notify_product_stock_exhausted();
