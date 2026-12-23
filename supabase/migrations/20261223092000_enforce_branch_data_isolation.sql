-- Enforce branch-scoped access for operational records.
-- A tenant-wide membership (branch_id IS NULL) can access every branch;
-- a branch-scoped membership can access only its assigned branch.
CREATE OR REPLACE FUNCTION public.has_branch_access(
  _user_id uuid,
  _tenant_id uuid,
  _branch_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE _user_id IS NOT DISTINCT FROM auth.uid()
      AND ur.user_id = _user_id
    WHERE ur.user_id = _user_id
      AND (
        ur.role = 'super_admin'::public.app_role
        OR (
          ur.tenant_id = _tenant_id
          AND (ur.branch_id IS NULL OR ur.branch_id = _branch_id)
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.has_branch_access(uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_branch_access(uuid, uuid, uuid) TO authenticated;

-- Branch directory
DROP POLICY IF EXISTS branches_member_select ON public.branches;
CREATE POLICY branches_member_select ON public.branches
  FOR SELECT TO authenticated
  USING (public.has_branch_access(auth.uid(), tenant_id, id));

DROP POLICY IF EXISTS branches_admin_all ON public.branches;
CREATE POLICY branches_admin_all ON public.branches
  FOR ALL TO authenticated
  USING (public.has_branch_role(auth.uid(), tenant_id, id, ARRAY['owner','admin']::public.app_role[]))
  WITH CHECK (public.has_branch_role(auth.uid(), tenant_id, id, ARRAY['owner','admin']::public.app_role[]));

-- Tables and table orders
DROP POLICY IF EXISTS tables_member_select ON public.tables;
CREATE POLICY tables_member_select ON public.tables
  FOR SELECT TO authenticated
  USING (public.has_branch_access(auth.uid(), tenant_id, branch_id));

DROP POLICY IF EXISTS tables_mgr_all ON public.tables;
CREATE POLICY tables_mgr_all ON public.tables
  FOR ALL TO authenticated
  USING (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager']::public.app_role[]))
  WITH CHECK (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager']::public.app_role[]));

DROP POLICY IF EXISTS table_orders_member_select ON public.table_orders;
CREATE POLICY table_orders_member_select ON public.table_orders
  FOR SELECT TO authenticated
  USING (public.has_branch_access(auth.uid(), tenant_id, branch_id));

DROP POLICY IF EXISTS table_orders_member_all ON public.table_orders;
CREATE POLICY table_orders_member_all ON public.table_orders
  FOR ALL TO authenticated
  USING (public.has_branch_access(auth.uid(), tenant_id, branch_id))
  WITH CHECK (public.has_branch_access(auth.uid(), tenant_id, branch_id));

DROP POLICY IF EXISTS toi_member_select ON public.table_order_items;
CREATE POLICY toi_member_select ON public.table_order_items
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.table_orders o
    WHERE o.id = order_id
      AND public.has_branch_access(auth.uid(), o.tenant_id, o.branch_id)
  ));

DROP POLICY IF EXISTS toi_member_all ON public.table_order_items;
CREATE POLICY toi_member_all ON public.table_order_items
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.table_orders o
    WHERE o.id = order_id
      AND public.has_branch_access(auth.uid(), o.tenant_id, o.branch_id)
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.table_orders o
    WHERE o.id = order_id
      AND public.has_branch_access(auth.uid(), o.tenant_id, o.branch_id)
  ));

-- Sales, line items and payments
DROP POLICY IF EXISTS sales_member_select ON public.sales;
CREATE POLICY sales_member_select ON public.sales
  FOR SELECT TO authenticated
  USING (public.has_branch_access(auth.uid(), tenant_id, branch_id));

DROP POLICY IF EXISTS sales_member_insert ON public.sales;
CREATE POLICY sales_member_insert ON public.sales
  FOR INSERT TO authenticated
  WITH CHECK (public.has_branch_access(auth.uid(), tenant_id, branch_id));

DROP POLICY IF EXISTS sales_mgr_update ON public.sales;
CREATE POLICY sales_mgr_update ON public.sales
  FOR UPDATE TO authenticated
  USING (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager']::public.app_role[]))
  WITH CHECK (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager']::public.app_role[]));

DROP POLICY IF EXISTS sale_items_member_select ON public.sale_items;
CREATE POLICY sale_items_member_select ON public.sale_items
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sales s
    WHERE s.id = sale_id
      AND public.has_branch_access(auth.uid(), s.tenant_id, s.branch_id)
  ));

DROP POLICY IF EXISTS sale_items_member_insert ON public.sale_items;
CREATE POLICY sale_items_member_insert ON public.sale_items
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.sales s
    WHERE s.id = sale_id
      AND public.has_branch_access(auth.uid(), s.tenant_id, s.branch_id)
  ));

DROP POLICY IF EXISTS payments_member_select ON public.payments;
CREATE POLICY payments_member_select ON public.payments
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.sales s
    WHERE s.id = sale_id
      AND public.has_branch_access(auth.uid(), s.tenant_id, s.branch_id)
  ));

DROP POLICY IF EXISTS payments_member_insert ON public.payments;
CREATE POLICY payments_member_insert ON public.payments
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.sales s
    WHERE s.id = sale_id
      AND public.has_branch_access(auth.uid(), s.tenant_id, s.branch_id)
  ));

-- Cash sessions and movements
DROP POLICY IF EXISTS cash_sessions_member_select ON public.cash_sessions;
CREATE POLICY cash_sessions_member_select ON public.cash_sessions
  FOR SELECT TO authenticated
  USING (public.has_branch_access(auth.uid(), tenant_id, branch_id));

DROP POLICY IF EXISTS cash_sessions_member_all ON public.cash_sessions;
CREATE POLICY cash_sessions_member_all ON public.cash_sessions
  FOR ALL TO authenticated
  USING (public.has_branch_access(auth.uid(), tenant_id, branch_id))
  WITH CHECK (public.has_branch_access(auth.uid(), tenant_id, branch_id));

DROP POLICY IF EXISTS cash_moves_member_select ON public.cash_movements;
CREATE POLICY cash_moves_member_select ON public.cash_movements
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.cash_sessions cs
    WHERE cs.id = session_id
      AND public.has_branch_access(auth.uid(), cs.tenant_id, cs.branch_id)
  ));

DROP POLICY IF EXISTS cash_moves_member_all ON public.cash_movements;
CREATE POLICY cash_moves_member_all ON public.cash_movements
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.cash_sessions cs
    WHERE cs.id = session_id
      AND public.has_branch_access(auth.uid(), cs.tenant_id, cs.branch_id)
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.cash_sessions cs
    WHERE cs.id = session_id
      AND public.has_branch_access(auth.uid(), cs.tenant_id, cs.branch_id)
  ));

-- Inventory by branch
DROP POLICY IF EXISTS stocks_member_select ON public.inventory_stocks;
CREATE POLICY stocks_member_select ON public.inventory_stocks
  FOR SELECT TO authenticated
  USING (public.has_branch_access(auth.uid(), tenant_id, branch_id));

DROP POLICY IF EXISTS stocks_inv_all ON public.inventory_stocks;
CREATE POLICY stocks_inv_all ON public.inventory_stocks
  FOR ALL TO authenticated
  USING (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager','inventory','cashier']::public.app_role[]))
  WITH CHECK (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager','inventory','cashier']::public.app_role[]));

DROP POLICY IF EXISTS movements_member_select ON public.inventory_movements;
CREATE POLICY movements_member_select ON public.inventory_movements
  FOR SELECT TO authenticated
  USING (public.has_branch_access(auth.uid(), tenant_id, branch_id));

DROP POLICY IF EXISTS movements_inv_insert ON public.inventory_movements;
CREATE POLICY movements_inv_insert ON public.inventory_movements
  FOR INSERT TO authenticated
  WITH CHECK (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager','inventory','cashier']::public.app_role[]));

DROP POLICY IF EXISTS centers_member_select ON public.inventory_centers;
CREATE POLICY centers_member_select ON public.inventory_centers
  FOR SELECT TO authenticated
  USING (public.has_branch_access(auth.uid(), tenant_id, branch_id));

DROP POLICY IF EXISTS centers_admin_all ON public.inventory_centers;
CREATE POLICY centers_admin_all ON public.inventory_centers
  FOR ALL TO authenticated
  USING (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager','inventory']::public.app_role[]))
  WITH CHECK (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager','inventory']::public.app_role[]));

-- Branch-specific product availability/pricing
DROP POLICY IF EXISTS branch_products_member_select ON public.branch_products;
CREATE POLICY branch_products_member_select ON public.branch_products
  FOR SELECT TO authenticated
  USING (public.has_branch_access(auth.uid(), tenant_id, branch_id));

DROP POLICY IF EXISTS branch_products_mgr_all ON public.branch_products;
CREATE POLICY branch_products_mgr_all ON public.branch_products
  FOR ALL TO authenticated
  USING (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager']::public.app_role[]))
  WITH CHECK (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager']::public.app_role[]));

-- Digital and delivery orders
DROP POLICY IF EXISTS digital_orders_member_select ON public.digital_orders;
CREATE POLICY digital_orders_member_select ON public.digital_orders
  FOR SELECT TO authenticated
  USING (public.has_branch_access(auth.uid(), tenant_id, branch_id));

DROP POLICY IF EXISTS digital_orders_member_all ON public.digital_orders;
CREATE POLICY digital_orders_member_all ON public.digital_orders
  FOR ALL TO authenticated
  USING (public.has_branch_access(auth.uid(), tenant_id, branch_id))
  WITH CHECK (public.has_branch_access(auth.uid(), tenant_id, branch_id));

DROP POLICY IF EXISTS delivery_orders_member_select ON public.delivery_orders;
CREATE POLICY delivery_orders_member_select ON public.delivery_orders
  FOR SELECT TO authenticated
  USING (public.has_branch_access(auth.uid(), tenant_id, branch_id));

DROP POLICY IF EXISTS delivery_orders_member_all ON public.delivery_orders;
CREATE POLICY delivery_orders_member_all ON public.delivery_orders
  FOR ALL TO authenticated
  USING (public.has_branch_access(auth.uid(), tenant_id, branch_id))
  WITH CHECK (public.has_branch_access(auth.uid(), tenant_id, branch_id));

-- Production and employee operations
DROP POLICY IF EXISTS prod_orders_member_select ON public.production_orders;
CREATE POLICY prod_orders_member_select ON public.production_orders
  FOR SELECT TO authenticated
  USING (public.has_branch_access(auth.uid(), tenant_id, branch_id));

DROP POLICY IF EXISTS prod_orders_kitchen_all ON public.production_orders;
CREATE POLICY prod_orders_kitchen_all ON public.production_orders
  FOR ALL TO authenticated
  USING (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager','kitchen']::public.app_role[]))
  WITH CHECK (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager','kitchen']::public.app_role[]));

DROP POLICY IF EXISTS prod_cons_member_select ON public.production_consumptions;
CREATE POLICY prod_cons_member_select ON public.production_consumptions
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.production_orders po
    WHERE po.id = order_id
      AND public.has_branch_access(auth.uid(), po.tenant_id, po.branch_id)
  ));

DROP POLICY IF EXISTS prod_cons_kitchen_insert ON public.production_consumptions;
CREATE POLICY prod_cons_kitchen_insert ON public.production_consumptions
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.production_orders po
    WHERE po.id = order_id
      AND public.has_branch_role(auth.uid(), po.tenant_id, po.branch_id, ARRAY['owner','admin','manager','kitchen']::public.app_role[])
  ));

DROP POLICY IF EXISTS shifts_member_select ON public.employee_shifts;
CREATE POLICY shifts_member_select ON public.employee_shifts
  FOR SELECT TO authenticated
  USING (public.has_branch_access(auth.uid(), tenant_id, branch_id));

DROP POLICY IF EXISTS shifts_mgr_all ON public.employee_shifts;
CREATE POLICY shifts_mgr_all ON public.employee_shifts
  FOR ALL TO authenticated
  USING (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager']::public.app_role[]))
  WITH CHECK (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager']::public.app_role[]));

DROP POLICY IF EXISTS attendance_member_select ON public.attendance_logs;
CREATE POLICY attendance_member_select ON public.attendance_logs
  FOR SELECT TO authenticated
  USING (public.has_branch_access(auth.uid(), tenant_id, branch_id));

DROP POLICY IF EXISTS attendance_member_insert ON public.attendance_logs;
CREATE POLICY attendance_member_insert ON public.attendance_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.has_branch_access(auth.uid(), tenant_id, branch_id));

-- Cash writes require an operational cash role; branch members retain read access.
DROP POLICY IF EXISTS cash_sessions_member_all ON public.cash_sessions;
CREATE POLICY cash_sessions_member_all ON public.cash_sessions
  FOR ALL TO authenticated
  USING (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager','cashier']::public.app_role[]))
  WITH CHECK (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager','cashier']::public.app_role[]));

DROP POLICY IF EXISTS cash_moves_member_all ON public.cash_movements;
CREATE POLICY cash_moves_member_all ON public.cash_movements
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.cash_sessions cs
    WHERE cs.id = session_id
      AND public.has_branch_role(auth.uid(), cs.tenant_id, cs.branch_id, ARRAY['owner','admin','manager','cashier']::public.app_role[])
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.cash_sessions cs
    WHERE cs.id = session_id
      AND public.has_branch_role(auth.uid(), cs.tenant_id, cs.branch_id, ARRAY['owner','admin','manager','cashier']::public.app_role[])
  ));

-- Employee records are visible only within their branch; unassigned records remain tenant-visible.
DROP POLICY IF EXISTS employees_member_select ON public.employees;
CREATE POLICY employees_member_select ON public.employees
  FOR SELECT TO authenticated
  USING (
    (branch_id IS NULL AND public.is_tenant_member(auth.uid(), tenant_id))
    OR public.has_branch_access(auth.uid(), tenant_id, branch_id)
  );

DROP POLICY IF EXISTS employees_admin_all ON public.employees;
CREATE POLICY employees_admin_all ON public.employees
  FOR ALL TO authenticated
  USING (
    (branch_id IS NULL AND public.has_branch_access(auth.uid(), tenant_id, NULL) AND public.has_any_role(auth.uid(), tenant_id, ARRAY['owner','admin','manager']::public.app_role[]))
    OR public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager']::public.app_role[])
  )
  WITH CHECK (
    (branch_id IS NULL AND public.has_any_role(auth.uid(), tenant_id, ARRAY['owner','admin','manager']::public.app_role[]))
    OR public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager']::public.app_role[])
  );

-- Channel-specific prices: global rows remain tenant-visible, local rows are branch-scoped.
DROP POLICY IF EXISTS pcp_member_select ON public.product_channel_prices;
CREATE POLICY pcp_member_select ON public.product_channel_prices
  FOR SELECT TO authenticated
  USING (
    (branch_id IS NULL AND public.is_tenant_member(auth.uid(), tenant_id))
    OR (branch_id IS NOT NULL AND public.has_branch_access(auth.uid(), tenant_id, branch_id))
  );

DROP POLICY IF EXISTS pcp_mgr_all ON public.product_channel_prices;
CREATE POLICY pcp_mgr_all ON public.product_channel_prices
  FOR ALL TO authenticated
  USING (
    public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager']::public.app_role[])
  )
  WITH CHECK (
    public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager']::public.app_role[])
  );

-- Cash registers belong to one branch.
DROP POLICY IF EXISTS registers_member_select ON public.cash_registers;
CREATE POLICY registers_member_select ON public.cash_registers
  FOR SELECT TO authenticated
  USING (public.has_branch_access(auth.uid(), tenant_id, branch_id));

DROP POLICY IF EXISTS registers_admin_all ON public.cash_registers;
CREATE POLICY registers_admin_all ON public.cash_registers
  FOR ALL TO authenticated
  USING (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager']::public.app_role[]))
  WITH CHECK (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager']::public.app_role[]));

-- Purchasing, expenses and returns are branch-scoped financial records.
DROP POLICY IF EXISTS purchase_orders_member_select ON public.purchase_orders;
CREATE POLICY purchase_orders_member_select ON public.purchase_orders
  FOR SELECT TO authenticated
  USING (public.has_branch_access(auth.uid(), tenant_id, branch_id));

DROP POLICY IF EXISTS purchase_orders_admin_all ON public.purchase_orders;
CREATE POLICY purchase_orders_admin_all ON public.purchase_orders
  FOR ALL TO authenticated
  USING (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager','inventory']::public.app_role[]))
  WITH CHECK (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager','inventory']::public.app_role[]));

DROP POLICY IF EXISTS poi_member_select ON public.purchase_order_items;
CREATE POLICY poi_member_select ON public.purchase_order_items
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.purchase_orders po
    WHERE po.id = order_id
      AND public.has_branch_access(auth.uid(), po.tenant_id, po.branch_id)
  ));

DROP POLICY IF EXISTS poi_admin_all ON public.purchase_order_items;
CREATE POLICY poi_admin_all ON public.purchase_order_items
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.purchase_orders po
    WHERE po.id = order_id
      AND public.has_branch_role(auth.uid(), po.tenant_id, po.branch_id, ARRAY['owner','admin','manager','inventory']::public.app_role[])
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.purchase_orders po
    WHERE po.id = order_id
      AND public.has_branch_role(auth.uid(), po.tenant_id, po.branch_id, ARRAY['owner','admin','manager','inventory']::public.app_role[])
  ));

DROP POLICY IF EXISTS expenses_member_select ON public.expenses;
CREATE POLICY expenses_member_select ON public.expenses
  FOR SELECT TO authenticated
  USING (public.has_branch_access(auth.uid(), tenant_id, branch_id));

DROP POLICY IF EXISTS expenses_admin_all ON public.expenses;
CREATE POLICY expenses_admin_all ON public.expenses
  FOR ALL TO authenticated
  USING (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager','cashier']::public.app_role[]))
  WITH CHECK (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager','cashier']::public.app_role[]));

DROP POLICY IF EXISTS returns_member_select ON public.sale_returns;
CREATE POLICY returns_member_select ON public.sale_returns
  FOR SELECT TO authenticated
  USING (public.has_branch_access(auth.uid(), tenant_id, branch_id));

DROP POLICY IF EXISTS returns_admin_all ON public.sale_returns;
CREATE POLICY returns_admin_all ON public.sale_returns
  FOR ALL TO authenticated
  USING (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager','cashier']::public.app_role[]))
  WITH CHECK (public.has_branch_role(auth.uid(), tenant_id, branch_id, ARRAY['owner','admin','manager','cashier']::public.app_role[]));
