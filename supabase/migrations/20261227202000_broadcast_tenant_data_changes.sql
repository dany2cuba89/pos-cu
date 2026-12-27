-- Send a minimal tenant invalidation signal over Broadcast.
-- No business row contents are ever placed on the public channel.
create or replace function public.broadcast_tenant_data_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, realtime, pg_temp
as $$
declare
  v_tenant_id uuid;
begin
  if tg_op = 'DELETE' then
    v_tenant_id := old.tenant_id;
  else
    v_tenant_id := new.tenant_id;
  end if;

  if v_tenant_id is not null then
    perform realtime.send(
      jsonb_build_object('tenant_id', v_tenant_id, 'table', tg_table_name),
      'tenant-data-changed',
      'tenant-data:' || v_tenant_id::text,
      false
    );
  end if;

  return null;
end;
$$;

-- Trigger functions are only invoked by their table triggers, never by API roles.
revoke all on function public.broadcast_tenant_data_change() from public, anon, authenticated;

do $$
declare
  table_name text;
  tenant_tables text[] := array[
    'ai_channel_configs','ai_conversations','ai_messages','ai_order_drafts',
    'app_users','attendance_logs','branch_products','branches','cash_movements',
    'cash_registers','cash_sessions','categories','customers','delivery_orders',
    'digital_order_items','digital_orders','discount_codes','employee_shifts',
    'employees','expense_categories','expenses','inventory_centers',
    'inventory_movements','inventory_stocks','inventory_transfers','modifier_groups',
    'operation_log','payments','product_channel_prices','product_complementaries',
    'product_components','production_consumptions','production_orders','products',
    'purchase_order_items','purchase_orders','qr_inventory_reservations',
    'rappi_integrations','rappi_webhook_logs','sale_items','sale_returns','sales',
    'suppliers','table_order_items','table_orders','tables','units','user_roles',
    'wa_quick_replies','waiter_calls'
  ];
  publication_only_tables text[] := array[
    'branches','branch_products','cash_movements','cash_registers','cash_sessions',
    'categories','customers','delivery_orders','digital_order_items','discount_codes',
    'employee_shifts','employees','expense_categories','expenses','inventory_centers',
    'inventory_movements','inventory_stocks','inventory_transfers','modifier_groups',
    'payments','product_channel_prices','product_complementaries','product_components',
    'production_consumptions','production_orders','products','purchase_order_items',
    'purchase_orders','sale_items','sale_returns','sales','suppliers','tables','units',
    'user_roles','wa_quick_replies'
  ];
begin
  foreach table_name in array tenant_tables loop
    if to_regclass('public.' || quote_ident(table_name)) is not null then
      execute format('drop trigger if exists tenant_realtime_broadcast on public.%I', table_name);
      execute format(
        'create trigger tenant_realtime_broadcast after insert or update or delete on public.%I for each row execute function public.broadcast_tenant_data_change()',
        table_name
      );
    end if;
  end loop;

  -- Postgres Changes remains enabled only for the original QR/waiter subscriptions.
  foreach table_name in array publication_only_tables loop
    if exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = table_name
    ) then
      execute format('alter publication supabase_realtime drop table public.%I', table_name);
    end if;
  end loop;
end $$;
