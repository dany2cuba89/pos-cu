-- Enable Realtime for tenant-owned operational data.
-- Do not publish auth/session, employee credential, audit, or email-control tables.
do $$
declare
  table_name text;
  realtime_tables text[] := array[
    'branches','branch_products','cash_movements','cash_registers','cash_sessions',
    'categories','customers','delivery_orders','digital_order_items','discount_codes',
    'employee_shifts','employees','expense_categories','expenses','inventory_centers',
    'inventory_movements','inventory_stocks','inventory_transfers','modifier_groups',
    'payments','product_channel_prices','product_complementaries','product_components',
    'production_consumptions','production_orders','products','purchase_order_items',
    'purchase_orders','qr_inventory_reservations','sale_items','sale_returns','sales',
    'suppliers','tables','units','user_roles','wa_quick_replies'
  ];
begin
  foreach table_name in array realtime_tables loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = table_name
    ) then
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    end if;
  end loop;
end $$;
