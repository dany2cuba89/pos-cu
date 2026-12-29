ALTER FUNCTION public.get_branch_menu(uuid) RENAME TO get_branch_menu_legacy;

CREATE OR REPLACE FUNCTION public.get_branch_menu(_branch_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  v_catalog jsonb;
  v_categories jsonb := '[]'::jsonb;
  v_category jsonb;
  v_products_out jsonb;
  v_product jsonb;
BEGIN
  v_catalog := public.get_branch_menu_legacy(_branch_id);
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
REVOKE ALL ON FUNCTION public.get_branch_menu(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_branch_menu(uuid) TO anon, authenticated, service_role;
