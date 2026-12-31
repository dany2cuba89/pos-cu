-- Public offers must contain only products with positive stock at the selected branch.
-- Keep the category-level availability check and enforce the same rule in the
-- product aggregation so zero-stock products are never returned by the public RPC.
CREATE OR REPLACE FUNCTION public.get_public_branch_catalog(_branch_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
WITH branch_row AS (
  SELECT b.id, b.tenant_id, b.name, b.address, b.branch_type,
         t.name AS tenant_name, t.logo_url AS tenant_logo, t.primary_color AS tenant_color
  FROM public.branches b
  JOIN public.tenants t ON t.id = b.tenant_id
  WHERE b.id = _branch_id
    AND b.status = 'active'
    AND b.branch_type = 'retail'
    AND t.status = 'active'
),
branch_stock AS (
  SELECT s.product_id, GREATEST(COALESCE(SUM(s.quantity), 0), 0) AS total_stock
  FROM public.inventory_stocks s
  JOIN public.inventory_centers ic
    ON ic.id = s.inventory_center_id
   AND ic.branch_id = s.branch_id
   AND ic.tenant_id = s.tenant_id
   AND ic.status = 'active'
  WHERE s.branch_id = _branch_id
  GROUP BY s.product_id
)
SELECT CASE
  WHEN NOT EXISTS (SELECT 1 FROM branch_row) THEN NULL
  ELSE jsonb_build_object(
    'branch', (
      SELECT jsonb_build_object(
        'id', id, 'name', name, 'address', address, 'branch_type', branch_type,
        'tenant_name', tenant_name, 'tenant_logo', tenant_logo, 'tenant_color', tenant_color
      )
      FROM branch_row
    ),
    'categories', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'name', c.name,
          'color', c.color,
          'products', COALESCE((
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', p.id,
                'name', p.name,
                'description', p.description,
                'price', COALESCE(bp.local_price, p.price),
                'image_url', p.image_url,
                'stock', bs.total_stock,
                'unit_code', p.unit_code,
                'related_products', COALESCE((
                  SELECT jsonb_agg(
                    jsonb_build_object(
                      'id', rp.id,
                      'name', rp.name,
                      'description', rp.description,
                      'price', COALESCE(rbp.local_price, rp.price),
                      'image_url', rp.image_url,
                      'stock', rbs.total_stock,
                      'unit_code', rp.unit_code,
                      'category', COALESCE(rc.name, 'Otros')
                    )
                    ORDER BY pc.sort_order, rp.name
                  )
                  FROM public.product_complementaries pc
                  JOIN public.products rp
                    ON rp.id = pc.complementary_id
                   AND rp.tenant_id = pc.tenant_id
                  JOIN branch_stock rbs
                    ON rbs.product_id = rp.id
                   AND rbs.total_stock > 0
                  LEFT JOIN public.categories rc
                    ON rc.id = rp.category_id
                   AND rc.tenant_id = rp.tenant_id
                  LEFT JOIN public.branch_products rbp
                    ON rbp.product_id = rp.id
                   AND rbp.branch_id = _branch_id
                   AND rbp.tenant_id = rp.tenant_id
                  WHERE pc.product_id = p.id
                    AND pc.tenant_id = p.tenant_id
                    AND rp.status = 'active'
                    AND rp.product_type <> 'ingredient'
                    AND COALESCE(rbp.is_available, true) = true
                ), '[]'::jsonb)
              )
              ORDER BY p.sort_order, p.name
            )
            FROM public.products p
            JOIN branch_stock bs
              ON bs.product_id = p.id
             AND bs.total_stock > 0
            LEFT JOIN public.branch_products bp
              ON bp.product_id = p.id
             AND bp.branch_id = _branch_id
             AND bp.tenant_id = p.tenant_id
            WHERE p.tenant_id = c.tenant_id
              AND p.category_id = c.id
              AND p.status = 'active'
              AND p.product_type <> 'ingredient'
              AND COALESCE(bp.is_available, true) = true
          ), '[]'::jsonb)
        )
        ORDER BY c.sort_order, c.name
      )
      FROM public.categories c
      JOIN branch_row br ON br.tenant_id = c.tenant_id
      WHERE c.status = 'active'
        AND EXISTS (
          SELECT 1
          FROM public.products p
          JOIN branch_stock bs
            ON bs.product_id = p.id
           AND bs.total_stock > 0
          LEFT JOIN public.branch_products bp
            ON bp.product_id = p.id
           AND bp.branch_id = _branch_id
           AND bp.tenant_id = p.tenant_id
          WHERE p.tenant_id = c.tenant_id
            AND p.category_id = c.id
            AND p.status = 'active'
            AND p.product_type <> 'ingredient'
            AND COALESCE(bp.is_available, true) = true
        )
    ), '[]'::jsonb)
  )
END;
$function$;

REVOKE ALL ON FUNCTION public.get_public_branch_catalog(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_branch_catalog(uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_branch_catalog(uuid) TO anon, authenticated;
