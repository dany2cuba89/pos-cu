CREATE OR REPLACE FUNCTION public.transform_public_offer_product(_product jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_currency text;
  v_original numeric := COALESCE((_product->>'price')::numeric, 0);
  v_rate numeric := 1;
  v_related jsonb;
  v_related_out jsonb := '[]'::jsonb;
  v_item jsonb;
  v_out jsonb;
BEGIN
  SELECT p.price_currency INTO v_currency
    FROM public.products p
   WHERE p.id = (_product->>'id')::uuid;
  v_currency := COALESCE(v_currency, 'CUP');

  IF v_currency <> 'CUP' THEN
    SELECT er.rate INTO v_rate
      FROM public.exchange_rates er
     WHERE er.base_currency = 'CUP' AND er.quote_currency = v_currency
       AND er.source = 'elTOQUE'
     ORDER BY er.fetched_at DESC LIMIT 1;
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
