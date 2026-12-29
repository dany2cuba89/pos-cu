ALTER FUNCTION public.get_public_branch_catalog(uuid) RENAME TO get_public_branch_catalog_legacy;

CREATE OR REPLACE FUNCTION public.transform_public_offer_product(_product jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_currency text := COALESCE(_product->>'price_currency', 'CUP');
  v_original numeric := COALESCE((_product->>'price')::numeric, 0);
  v_rate numeric := 1;
  v_related jsonb;
  v_related_out jsonb := '[]'::jsonb;
  v_item jsonb;
  v_out jsonb;
BEGIN
  IF v_currency <> 'CUP' THEN
    SELECT rate INTO v_rate FROM public.exchange_rates
     WHERE base_currency='CUP' AND quote_currency=v_currency AND source='elTOQUE'
     ORDER BY fetched_at DESC LIMIT 1;
  END IF;
  v_out := jsonb_set(_product,'{original_price}',to_jsonb(v_original),true);
  v_out := jsonb_set(v_out,'{price_currency}',to_jsonb(v_currency),true);
  v_out := jsonb_set(v_out,'{exchange_rate}',to_jsonb(COALESCE(v_rate,0)),true);
  v_out := jsonb_set(v_out,'{rate_missing}',to_jsonb(v_rate IS NULL OR v_rate <= 0),true);
  v_out := jsonb_set(v_out,'{price}',to_jsonb(CASE WHEN v_currency='CUP' THEN v_original WHEN v_rate>0 THEN round(v_original*v_rate,2) ELSE 0 END),true);
  v_related := COALESCE(_product->'related_products','[]'::jsonb);
  IF jsonb_typeof(v_related)='array' THEN
    FOR v_item IN SELECT value FROM jsonb_array_elements(v_related) LOOP
      v_related_out := v_related_out || jsonb_build_array(public.transform_public_offer_product(v_item));
    END LOOP;
    v_out := jsonb_set(v_out,'{related_products}',v_related_out,true);
  END IF;
  RETURN v_out;
END;
$$;
REVOKE ALL ON FUNCTION public.transform_public_offer_product(jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_public_branch_catalog(_branch_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_catalog jsonb;
  v_categories jsonb := '[]'::jsonb;
  v_category jsonb;
  v_products_out jsonb;
  v_product jsonb;
BEGIN
  v_catalog := public.get_public_branch_catalog_legacy(_branch_id);
  IF v_catalog IS NULL THEN RETURN NULL; END IF;
  FOR v_category IN SELECT value FROM jsonb_array_elements(COALESCE(v_catalog->'categories','[]'::jsonb)) LOOP
    v_products_out := '[]'::jsonb;
    FOR v_product IN SELECT value FROM jsonb_array_elements(COALESCE(v_category->'products','[]'::jsonb)) LOOP
      v_products_out := v_products_out || jsonb_build_array(public.transform_public_offer_product(v_product));
    END LOOP;
    v_categories := v_categories || jsonb_build_array(jsonb_set(v_category,'{products}',v_products_out,true));
  END LOOP;
  RETURN jsonb_set(v_catalog,'{categories}',v_categories,true);
END;
$$;
REVOKE ALL ON FUNCTION public.get_public_branch_catalog(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_branch_catalog(uuid) TO anon, authenticated, service_role;
