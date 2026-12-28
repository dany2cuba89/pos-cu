-- Complete EnZona POS checkout: provider state, idempotent sale finalization and cash reporting.
ALTER TYPE public.payment_method ADD VALUE IF NOT EXISTS 'enzona';

ALTER TABLE public.enzona_payment_intents
  ADD COLUMN IF NOT EXISTS checkout_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS checkout_client_mutation_id text,
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS cash_session_id uuid REFERENCES public.cash_sessions(id);

ALTER TABLE public.enzona_payment_intents
  DROP CONSTRAINT IF EXISTS enzona_payment_intents_status_check;

ALTER TABLE public.enzona_payment_intents
  ADD CONSTRAINT enzona_payment_intents_status_check
  CHECK (status IN (
    'creating', 'pending', 'confirmed', 'completing',
    'provider_completed', 'completed', 'cancelled', 'failed',
    'expired', 'reconciliation_required'
  ));

CREATE UNIQUE INDEX IF NOT EXISTS enzona_payment_intents_idempotency_uidx
  ON public.enzona_payment_intents(tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS enzona_payment_intents_checkout_mutation_uidx
  ON public.enzona_payment_intents(checkout_client_mutation_id)
  WHERE checkout_client_mutation_id IS NOT NULL;

-- The existing cash close groups QR and wallet-based payments together.
-- Keep EnZona distinguishable in payments.method and reports, while including
-- it in the existing QR / wallet cash-session bucket.
CREATE OR REPLACE FUNCTION public.add_enzona_to_cash_session_qr_total()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.method::text = 'enzona' THEN
    UPDATE public.cash_sessions cs
       SET total_qr = cs.total_qr + NEW.amount
      FROM public.sales s
     WHERE s.id = NEW.sale_id
       AND cs.id = s.session_id;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.add_enzona_to_cash_session_qr_total() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS payments_add_enzona_cash_total ON public.payments;
CREATE TRIGGER payments_add_enzona_cash_total
AFTER INSERT ON public.payments
FOR EACH ROW
EXECUTE FUNCTION public.add_enzona_to_cash_session_qr_total();

-- This function is callable only by the trusted Edge Function. It runs the
-- existing checkout_sale inside the same database transaction and relies on
-- current_app_user_id() reading the forwarded BARYKA employee session header.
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
  SELECT * INTO v_intent
    FROM public.enzona_payment_intents
   WHERE id = _intent_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Intento EnZona no encontrado';
  END IF;

  v_user_id := v_intent.initiated_by;
  IF v_user_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.app_users WHERE id = v_user_id AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'El cajero que inició el pago ya no está activo';
  END IF;

  -- This SECURITY DEFINER RPC is service_role-only. Set the original cashier
  -- as the transaction actor so checkout_sale can run safely even after the
  -- browser session expires or a background reconciler resumes the intent.
  PERFORM set_config('request.jwt.claim.sub', v_user_id::text, true);
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', v_user_id, 'role', 'authenticated')::text, true);

  IF v_intent.status = 'completed' AND v_intent.sale_id IS NOT NULL THEN
    RETURN v_intent.sale_id;
  END IF;

  IF v_intent.status NOT IN ('provider_completed', 'reconciliation_required') THEN
    RAISE EXCEPTION 'El pago EnZona todavía no está completado por el proveedor';
  END IF;

  IF NOT public.has_branch_role(
    v_user_id,
    v_intent.tenant_id,
    v_intent.branch_id,
    ARRAY['owner','admin','manager','cashier','waiter']::public.app_role[]
  ) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  v_payload := COALESCE(v_intent.checkout_payload, '{}'::jsonb);
  IF jsonb_typeof(v_payload->'items') <> 'array'
     OR jsonb_array_length(v_payload->'items') = 0 THEN
    RAISE EXCEPTION 'El intento no contiene los artículos de la venta';
  END IF;

  IF v_intent.cash_session_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.cash_sessions
     WHERE id = v_intent.cash_session_id AND status = 'open'
  ) THEN
    RAISE EXCEPTION 'La caja donde se inició el cobro ya no está abierta';
  END IF;

  UPDATE public.enzona_payment_intents
     SET status = 'completing', updated_at = now()
   WHERE id = _intent_id;

  v_sale_id := public.checkout_sale(
    v_intent.tenant_id,
    v_intent.branch_id,
    v_payload->'items',
    jsonb_build_array(jsonb_build_object(
      'method', 'enzona',
      'amount', v_intent.amount,
      'reference', 'ENZONA:' || v_intent.transaction_uuid
    )),
    COALESCE((v_payload->>'discount_total')::numeric, 0),
    NULLIF(v_payload->>'notes', ''),
    NULLIF(v_payload->>'customer_id', '')::uuid,
    COALESCE(NULLIF(v_payload->>'channel', '')::public.sales_channel, 'pos'::public.sales_channel),
    COALESCE((v_payload->>'tip_amount')::numeric, 0),
    NULLIF(v_payload->>'coupon_code', ''),
    v_intent.id::text
  );

  SELECT session_id INTO v_sale_session_id
    FROM public.sales
   WHERE id = v_sale_id;

  IF v_sale_session_id IS DISTINCT FROM v_intent.cash_session_id THEN
    RAISE EXCEPTION 'La caja de la venta no coincide con la caja donde se inició el pago';
  END IF;

  UPDATE public.enzona_payment_intents
     SET status = 'completed',
         sale_id = v_sale_id,
         checkout_client_mutation_id = v_intent.id::text,
         updated_at = now()
   WHERE id = _intent_id;

  RETURN v_sale_id;
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_enzona_payment_sale(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_enzona_payment_sale(uuid) TO service_role;
