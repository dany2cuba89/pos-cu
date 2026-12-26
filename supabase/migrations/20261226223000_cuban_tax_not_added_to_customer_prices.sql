-- Cuban tax treatment: sales/service taxes are liabilities of the business,
-- not an automatic VAT-style surcharge added to each customer-facing price.
-- Preserve completed sales and historical tickets; normalize catalog defaults
-- and currently open table orders only.

ALTER TABLE public.products
  ALTER COLUMN tax_rate SET DEFAULT 0;

ALTER TABLE public.tenants
  ALTER COLUMN tax_rate SET DEFAULT 0;

UPDATE public.products
   SET tax_rate = 0
 WHERE tax_rate IS DISTINCT FROM 0;

UPDATE public.tenants
   SET tax_rate = 0
 WHERE tax_rate IS DISTINCT FROM 0;

ALTER TABLE public.table_order_items
  ALTER COLUMN tax_rate SET DEFAULT 0;

DO $$
DECLARE
  _order_id uuid;
BEGIN
  FOR _order_id IN
    SELECT id
      FROM public.table_orders
     WHERE status IN ('open', 'sent_to_cashier')
  LOOP
    UPDATE public.table_order_items
       SET tax_rate = 0,
           line_total = GREATEST(quantity * unit_price - discount, 0)
     WHERE order_id = _order_id
       AND status <> 'cancelled';

    PERFORM public.recalc_table_order(_order_id);
  END LOOP;
END;
$$;

-- The legacy argument remains for RPC compatibility, but bootstrap ignores it.
CREATE OR REPLACE FUNCTION public.bootstrap_first_tenant(
  _name text,
  _branch_name text DEFAULT 'Barra principal',
  _tax_rate numeric DEFAULT 0,
  _slug text DEFAULT NULL
)
RETURNS TABLE(tenant_id uuid, branch_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _user_id uuid := auth.uid();
  _tenant_id uuid;
  _branch_id uuid;
  _slug_value text;
BEGIN
  IF _user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tenants LIMIT 1) THEN
    RAISE EXCEPTION 'Bootstrap cerrado: el primer negocio ya existe';
  END IF;
  IF length(trim(COALESCE(_name, ''))) = 0 THEN
    RAISE EXCEPTION 'El nombre del negocio es requerido';
  END IF;

  _slug_value := COALESCE(
    NULLIF(trim(_slug), ''),
    trim(both '-' from regexp_replace(lower(_name), '[^a-z0-9]+', '-', 'g'))
  );

  INSERT INTO public.tenants (name, slug, tax_rate)
  VALUES (trim(_name), NULLIF(_slug_value, ''), 0)
  RETURNING id INTO _tenant_id;

  INSERT INTO public.branches (tenant_id, name)
  VALUES (_tenant_id, COALESCE(NULLIF(trim(_branch_name), ''), 'Barra principal'))
  RETURNING id INTO _branch_id;

  INSERT INTO public.user_roles (tenant_id, user_id, role, branch_id)
  VALUES (_tenant_id, _user_id, 'owner'::public.app_role, NULL);

  INSERT INTO public.cash_registers (tenant_id, branch_id, name)
  VALUES (_tenant_id, _branch_id, 'Caja 1');

  UPDATE public.profiles
     SET default_tenant_id = _tenant_id,
         default_branch_id = _branch_id,
         updated_at = now()
   WHERE id = _user_id;

  tenant_id := _tenant_id;
  branch_id := _branch_id;
  RETURN NEXT;
END;
$$;
