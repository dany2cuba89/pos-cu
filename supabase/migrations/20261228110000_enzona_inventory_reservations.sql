-- Hold inventory while an EnZona payment is awaiting customer/provider confirmation.
CREATE TABLE IF NOT EXISTS public.enzona_inventory_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id),
  intent_id uuid NOT NULL REFERENCES public.enzona_payment_intents(id) ON DELETE CASCADE,
  inventory_center_id uuid NOT NULL REFERENCES public.inventory_centers(id),
  quantity numeric NOT NULL CHECK (quantity > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz
);

CREATE INDEX IF NOT EXISTS enzona_inventory_reservations_active_stock_idx
  ON public.enzona_inventory_reservations(inventory_center_id, product_id)
  WHERE released_at IS NULL;
CREATE INDEX IF NOT EXISTS enzona_inventory_reservations_intent_idx
  ON public.enzona_inventory_reservations(intent_id)
  WHERE released_at IS NULL;

ALTER TABLE public.enzona_inventory_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.enzona_inventory_reservations FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.enzona_inventory_reservations TO service_role;

-- Rebuild reservations from the immutable checkout payload. Locking every active
-- center in the branch serializes this allocator with QR/table-order reservations.
CREATE OR REPLACE FUNCTION public.reserve_enzona_inventory(_intent_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_intent public.enzona_payment_intents%ROWTYPE;
  v_allow_negative boolean;
  v_dev_mode boolean;
  v_item jsonb;
  v_product public.products%ROWTYPE;
  v_component record;
  v_stock record;
  v_product_id uuid;
  v_required numeric;
  v_remaining numeric;
  v_reserved numeric;
  v_available numeric;
  v_allocated numeric;
  v_required_map jsonb := '{}'::jsonb;
BEGIN
  SELECT * INTO v_intent
    FROM public.enzona_payment_intents
   WHERE id = _intent_id
   FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Intento EnZona no encontrado'; END IF;
  IF v_intent.status <> 'creating' THEN
    RAISE EXCEPTION 'El intento ya no está en estado de creación';
  END IF;
  IF EXISTS (SELECT 1 FROM public.enzona_inventory_reservations WHERE intent_id = _intent_id AND released_at IS NULL) THEN
    RETURN;
  END IF;

  SELECT allow_negative_stock, dev_mode
    INTO v_allow_negative, v_dev_mode
    FROM public.tenants WHERE id = v_intent.tenant_id;
  IF COALESCE(v_allow_negative, false) OR COALESCE(v_dev_mode, false) THEN
    RETURN;
  END IF;

  IF jsonb_typeof(v_intent.checkout_payload->'items') <> 'array'
     OR jsonb_array_length(v_intent.checkout_payload->'items') = 0 THEN
    RAISE EXCEPTION 'El intento no contiene artículos reservables';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(v_intent.checkout_payload->'items')
  LOOP
    SELECT * INTO v_product
      FROM public.products
     WHERE id = (v_item->>'product_id')::uuid
       AND tenant_id = v_intent.tenant_id
       AND status = 'active';
    IF NOT FOUND THEN RAISE EXCEPTION 'Producto no disponible'; END IF;
    IF COALESCE((v_item->>'quantity')::numeric, 0) <= 0 THEN
      RAISE EXCEPTION 'Cantidad inválida para %', v_product.name;
    END IF;

    IF v_product.product_type::text IN ('simple','production','combo') THEN
      v_product_id := v_product.id;
      v_required := COALESCE((v_required_map->>v_product_id::text)::numeric, 0)
        + (v_item->>'quantity')::numeric;
      v_required_map := jsonb_set(v_required_map, ARRAY[v_product_id::text], to_jsonb(v_required), true);
    ELSIF v_product.product_type::text = 'composite' THEN
      FOR v_component IN
        SELECT component_product_id, quantity, COALESCE(waste_pct, 0) AS waste_pct
          FROM public.product_components
         WHERE parent_product_id = v_product.id
           AND tenant_id = v_intent.tenant_id
      LOOP
        v_product_id := v_component.component_product_id;
        v_required := COALESCE((v_required_map->>v_product_id::text)::numeric, 0)
          + v_component.quantity * (v_item->>'quantity')::numeric * (1 + v_component.waste_pct / 100.0);
        v_required_map := jsonb_set(v_required_map, ARRAY[v_product_id::text], to_jsonb(v_required), true);
      END LOOP;
    END IF;
  END LOOP;

  -- Same lock domain/order as QR reservation allocator.
  PERFORM 1
    FROM public.inventory_centers
   WHERE tenant_id = v_intent.tenant_id
     AND branch_id = v_intent.branch_id
     AND status = 'active'
   ORDER BY id
   FOR UPDATE;

  FOR v_product_id, v_required IN
    SELECT key::uuid, value::text::numeric
      FROM jsonb_each(v_required_map)
     ORDER BY key
  LOOP
    v_remaining := v_required;

    FOR v_stock IN
      SELECT s.inventory_center_id, s.quantity, ic.name, ic.created_at
        FROM public.inventory_stocks s
        JOIN public.inventory_centers ic
          ON ic.id = s.inventory_center_id
         AND ic.tenant_id = v_intent.tenant_id
         AND ic.branch_id = v_intent.branch_id
         AND ic.status = 'active'
       WHERE s.tenant_id = v_intent.tenant_id
         AND s.branch_id = v_intent.branch_id
         AND s.product_id = v_product_id
       ORDER BY (ic.name = 'Bodega Principal') DESC, ic.created_at, ic.id
       FOR UPDATE OF s
    LOOP
      SELECT
        COALESCE((SELECT sum(r.quantity) FROM public.qr_inventory_reservations r
          WHERE r.inventory_center_id = v_stock.inventory_center_id
            AND r.product_id = v_product_id AND r.released_at IS NULL), 0)
        +
        COALESCE((SELECT sum(r.quantity) FROM public.enzona_inventory_reservations r
          WHERE r.inventory_center_id = v_stock.inventory_center_id
            AND r.product_id = v_product_id AND r.released_at IS NULL), 0)
        INTO v_reserved;

      v_available := GREATEST(v_stock.quantity - v_reserved, 0);
      v_allocated := LEAST(v_remaining, v_available);
      IF v_allocated > 0 THEN
        INSERT INTO public.enzona_inventory_reservations
          (tenant_id, branch_id, product_id, intent_id, inventory_center_id, quantity)
        VALUES
          (v_intent.tenant_id, v_intent.branch_id, v_product_id, _intent_id,
           v_stock.inventory_center_id, v_allocated);
        v_remaining := v_remaining - v_allocated;
      END IF;
      EXIT WHEN v_remaining <= 0;
    END LOOP;

    IF v_remaining > 0 THEN
      RAISE EXCEPTION 'Existencia insuficiente para el producto %. Faltan % unidades',
        v_product_id, v_remaining;
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_enzona_inventory(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_enzona_inventory(uuid) TO service_role;

-- Every stock decrease must preserve both table-order and EnZona reservations.
CREATE OR REPLACE FUNCTION public.guard_stock_against_qr_reservations()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_reserved numeric := 0;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT
      COALESCE((SELECT sum(quantity) FROM public.qr_inventory_reservations
        WHERE inventory_center_id = OLD.inventory_center_id
          AND product_id = OLD.product_id AND released_at IS NULL), 0)
      +
      COALESCE((SELECT sum(quantity) FROM public.enzona_inventory_reservations
        WHERE inventory_center_id = OLD.inventory_center_id
          AND product_id = OLD.product_id AND released_at IS NULL), 0)
      INTO v_reserved;
    IF v_reserved > 0 THEN
      RAISE EXCEPTION 'No se puede eliminar stock reservado para pedidos o pagos pendientes';
    END IF;
    RETURN OLD;
  END IF;

  IF NEW.quantity < OLD.quantity
     OR NEW.inventory_center_id IS DISTINCT FROM OLD.inventory_center_id
     OR NEW.product_id IS DISTINCT FROM OLD.product_id THEN
    SELECT
      COALESCE((SELECT sum(quantity) FROM public.qr_inventory_reservations
        WHERE inventory_center_id = OLD.inventory_center_id
          AND product_id = OLD.product_id AND released_at IS NULL), 0)
      +
      COALESCE((SELECT sum(quantity) FROM public.enzona_inventory_reservations
        WHERE inventory_center_id = OLD.inventory_center_id
          AND product_id = OLD.product_id AND released_at IS NULL), 0)
      INTO v_reserved;
    IF NEW.inventory_center_id IS DISTINCT FROM OLD.inventory_center_id
       OR NEW.product_id IS DISTINCT FROM OLD.product_id
       OR NEW.quantity < v_reserved THEN
      RAISE EXCEPTION 'Hay % unidades reservadas para pedidos o pagos pendientes; no se puede reducir el stock por debajo de esa cantidad', v_reserved;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Release only on definitive terminal outcomes. A provider-confirmed payment
-- keeps its reservation until the sale consumes it in finalize_enzona_payment_sale.
CREATE OR REPLACE FUNCTION public.release_enzona_inventory_reservation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IN ('cancelled','failed','expired')
     AND OLD.status IS DISTINCT FROM NEW.status THEN
    UPDATE public.enzona_inventory_reservations
       SET released_at = COALESCE(released_at, now())
     WHERE intent_id = NEW.id AND released_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enzona_release_inventory_on_terminal ON public.enzona_payment_intents;
CREATE TRIGGER enzona_release_inventory_on_terminal
AFTER UPDATE OF status ON public.enzona_payment_intents
FOR EACH ROW EXECUTE FUNCTION public.release_enzona_inventory_reservation();

-- The stock reservation is released inside the same transaction immediately
-- before checkout_sale consumes the reserved quantities. Any checkout failure
-- rolls the release back too.
CREATE OR REPLACE FUNCTION public.finalize_enzona_payment_sale(_intent_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_intent public.enzona_payment_intents%ROWTYPE;
  v_user_id uuid;
  v_sale_id uuid;
  v_sale_session_id uuid;
  v_payload jsonb;
BEGIN
  SELECT * INTO v_intent FROM public.enzona_payment_intents WHERE id = _intent_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Intento EnZona no encontrado'; END IF;

  v_user_id := v_intent.initiated_by;
  IF v_user_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.app_users WHERE id = v_user_id AND status = 'active'
  ) THEN RAISE EXCEPTION 'El cajero que inició el pago ya no está activo'; END IF;

  PERFORM set_config('request.jwt.claim.sub', v_user_id::text, true);
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', v_user_id, 'role', 'authenticated')::text, true);

  IF v_intent.status = 'completed' AND v_intent.sale_id IS NOT NULL THEN
    RETURN v_intent.sale_id;
  END IF;
  IF v_intent.status NOT IN ('provider_completed','reconciliation_required') THEN
    RAISE EXCEPTION 'El pago EnZona todavía no está completado por el proveedor';
  END IF;
  IF NOT public.has_branch_role(
    v_user_id, v_intent.tenant_id, v_intent.branch_id,
    ARRAY['owner','admin','manager','cashier','waiter']::public.app_role[]
  ) THEN RAISE EXCEPTION 'Forbidden'; END IF;

  v_payload := COALESCE(v_intent.checkout_payload, '{}'::jsonb);
  IF jsonb_typeof(v_payload->'items') <> 'array'
     OR jsonb_array_length(v_payload->'items') = 0 THEN
    RAISE EXCEPTION 'El intento no contiene los artículos de la venta';
  END IF;
  IF v_intent.cash_session_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.cash_sessions WHERE id = v_intent.cash_session_id AND status = 'open'
  ) THEN RAISE EXCEPTION 'La caja donde se inició el pago ya no está abierta'; END IF;

  UPDATE public.enzona_inventory_reservations
     SET released_at = COALESCE(released_at, now())
   WHERE intent_id = _intent_id AND released_at IS NULL;

  UPDATE public.enzona_payment_intents SET status = 'completing', updated_at = now()
   WHERE id = _intent_id;

  v_sale_id := public.checkout_sale(
    v_intent.tenant_id, v_intent.branch_id, v_payload->'items',
    jsonb_build_array(jsonb_build_object(
      'method','enzona','amount',v_intent.amount,
      'reference','ENZONA:' || v_intent.transaction_uuid
    )),
    COALESCE((v_payload->>'discount_total')::numeric,0),
    NULLIF(v_payload->>'notes',''),
    NULLIF(v_payload->>'customer_id','')::uuid,
    COALESCE(NULLIF(v_payload->>'channel','')::public.sales_channel,'pos'::public.sales_channel),
    COALESCE((v_payload->>'tip_amount')::numeric,0),
    NULLIF(v_payload->>'coupon_code',''),
    v_intent.id::text
  );

  SELECT session_id INTO v_sale_session_id FROM public.sales WHERE id = v_sale_id;
  IF v_sale_session_id IS DISTINCT FROM v_intent.cash_session_id THEN
    RAISE EXCEPTION 'La caja de la venta no coincide con la caja donde se inició el pago';
  END IF;

  UPDATE public.enzona_payment_intents
     SET status='completed', sale_id=v_sale_id,
         checkout_client_mutation_id=v_intent.id::text, updated_at=now()
   WHERE id=_intent_id;
  RETURN v_sale_id;
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_enzona_payment_sale(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_enzona_payment_sale(uuid) TO service_role;
