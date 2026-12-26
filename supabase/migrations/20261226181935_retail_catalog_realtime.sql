-- Broadcast all retail catalog changes on the existing branch-scoped QR stock channel.
CREATE OR REPLACE FUNCTION public.broadcast_retail_catalog_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, realtime, pg_temp
AS $$
DECLARE
  _tenant_id uuid;
  _entity_id uuid;
  _branch_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'branch_products' THEN
    IF TG_OP = 'DELETE' THEN
      _tenant_id := OLD.tenant_id;
      _entity_id := OLD.product_id;
      _branch_id := OLD.branch_id;
    ELSE
      _tenant_id := NEW.tenant_id;
      _entity_id := NEW.product_id;
      _branch_id := NEW.branch_id;
    END IF;

    PERFORM realtime.send(
      jsonb_build_object('branch_id', _branch_id, 'product_id', _entity_id),
      'stock_changed',
      'qr-stock:' || _branch_id::text,
      false
    );
  ELSE
    IF TG_OP = 'DELETE' THEN
      _tenant_id := OLD.tenant_id;
      _entity_id := OLD.id;
    ELSE
      _tenant_id := NEW.tenant_id;
      _entity_id := NEW.id;
    END IF;

    FOR _branch_id IN
      SELECT id FROM public.branches
      WHERE tenant_id = _tenant_id
        AND branch_type = 'retail'
        AND status = 'active'
    LOOP
      PERFORM realtime.send(
        jsonb_build_object('branch_id', _branch_id, 'entity_id', _entity_id, 'table_name', TG_TABLE_NAME),
        'stock_changed',
        'qr-stock:' || _branch_id::text,
        false
      );
    END LOOP;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION public.broadcast_retail_catalog_change() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_retail_catalog_products ON public.products;
CREATE TRIGGER trg_retail_catalog_products
AFTER INSERT OR DELETE OR UPDATE OF name, description, price, image_url, status, category_id, product_type
ON public.products
FOR EACH ROW EXECUTE FUNCTION public.broadcast_retail_catalog_change();

DROP TRIGGER IF EXISTS trg_retail_catalog_categories ON public.categories;
CREATE TRIGGER trg_retail_catalog_categories
AFTER INSERT OR DELETE OR UPDATE OF name, color, sort_order, status
ON public.categories
FOR EACH ROW EXECUTE FUNCTION public.broadcast_retail_catalog_change();

DROP TRIGGER IF EXISTS trg_retail_catalog_branch_products ON public.branch_products;
CREATE TRIGGER trg_retail_catalog_branch_products
AFTER INSERT OR DELETE OR UPDATE OF local_price, is_available
ON public.branch_products
FOR EACH ROW EXECUTE FUNCTION public.broadcast_retail_catalog_change();
