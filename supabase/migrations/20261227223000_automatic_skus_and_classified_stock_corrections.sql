-- Automatic, tenant-scoped SKU generation and classified physical stock corrections.

create or replace function public.assign_product_sku()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  next_number bigint;
begin
  if nullif(trim(new.sku), '') is not null then
    new.sku := upper(trim(new.sku));
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(new.tenant_id::text, 0));

  select coalesce(max((substring(p.sku from '^SKU-([0-9]+)$'))::bigint), 0) + 1
    into next_number
  from public.products p
  where p.tenant_id = new.tenant_id
    and p.sku ~ '^SKU-[0-9]+$';

  new.sku := 'SKU-' || lpad(next_number::text, 6, '0');
  return new;
end;
$$;

drop trigger if exists products_assign_sku on public.products;
create trigger products_assign_sku
before insert or update of sku on public.products
for each row execute function public.assign_product_sku();

create unique index if not exists products_tenant_sku_unique
  on public.products (tenant_id, lower(sku))
  where nullif(trim(sku), '') is not null;

update public.products p
set sku = null
where nullif(trim(p.sku), '') is null
  and exists (select 1 from public.inventory_stocks s where s.product_id = p.id);

alter table public.inventory_movements
  add column if not exists adjustment_category text,
  add column if not exists affects_business_results boolean not null default false,
  add column if not exists business_impact_amount numeric(14,2) not null default 0;

alter table public.inventory_movements
  drop constraint if exists inventory_movements_adjustment_category_check;
alter table public.inventory_movements
  add constraint inventory_movements_adjustment_category_check
  check (
    adjustment_category is null or adjustment_category in (
      'data_entry_error','opening_balance','count_surplus',
      'waste','expired','damage','theft','internal_consumption'
    )
  );

drop function if exists public.set_inventory_stock_count(uuid,uuid,uuid,uuid,numeric,text,uuid);

create or replace function public.set_inventory_stock_count(
  _tenant_id uuid,
  _branch_id uuid,
  _inventory_center_id uuid,
  _product_id uuid,
  _counted_quantity numeric,
  _reason text,
  _user_id uuid,
  _adjustment_category text default 'data_entry_error'
)
returns table(previous_quantity numeric, counted_quantity numeric, difference numeric, movement_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  _previous numeric;
  _reserved numeric;
  _delta numeric;
  _movement uuid;
  _cost numeric;
  _affects_results boolean;
begin
  if _counted_quantity is null or _counted_quantity < 0 then
    raise exception 'La existencia física no puede ser negativa';
  end if;

  if _adjustment_category not in (
    'data_entry_error','opening_balance','count_surplus',
    'waste','expired','damage','theft','internal_consumption'
  ) then
    raise exception 'Tipo de corrección inválido';
  end if;

  if not exists (
    select 1 from public.inventory_centers
    where id = _inventory_center_id and tenant_id = _tenant_id
      and branch_id = _branch_id and status = 'active'
  ) then
    raise exception 'Centro de inventario inválido';
  end if;

  select coalesce(cost, 0) into _cost
  from public.products where id = _product_id and tenant_id = _tenant_id;
  if not found then raise exception 'Producto inválido'; end if;

  if coalesce(auth.role(), '') <> 'service_role'
     and not public.has_branch_role(
       coalesce(public.current_app_user_id(), _user_id),
       _tenant_id, _branch_id,
       array['owner','admin','manager','inventory']::public.app_role[]
     ) then
    raise exception 'No tienes permiso para ajustar el inventario';
  end if;

  insert into public.inventory_stocks
    (tenant_id, branch_id, inventory_center_id, product_id, quantity)
  values (_tenant_id, _branch_id, _inventory_center_id, _product_id, 0)
  on conflict (inventory_center_id, product_id) do nothing;

  select quantity into _previous
  from public.inventory_stocks
  where inventory_center_id = _inventory_center_id and product_id = _product_id
  for update;

  select coalesce(sum(quantity), 0) into _reserved
  from public.qr_inventory_reservations
  where inventory_center_id = _inventory_center_id and product_id = _product_id
    and released_at is null;

  if _counted_quantity < _reserved then
    raise exception 'La existencia contada (%) no puede ser inferior a las unidades reservadas (%)', _counted_quantity, _reserved;
  end if;

  _delta := _counted_quantity - coalesce(_previous, 0);

  if _adjustment_category = 'count_surplus' and _delta <= 0 then
    raise exception 'El sobrante detectado debe aumentar la existencia';
  end if;
  if _adjustment_category in ('waste','expired','damage','theft','internal_consumption') and _delta >= 0 then
    raise exception 'Esta categoría debe reducir la existencia';
  end if;

  if _delta = 0 then
    return query select coalesce(_previous, 0), _counted_quantity, 0::numeric, null::uuid;
    return;
  end if;

  _affects_results := _adjustment_category in ('waste','expired','damage','theft','internal_consumption');

  update public.inventory_stocks
  set quantity = _counted_quantity, updated_at = now()
  where inventory_center_id = _inventory_center_id and product_id = _product_id;

  insert into public.inventory_movements
    (tenant_id, branch_id, inventory_center_id, product_id, movement_type, quantity,
     reason, reference_type, user_id, adjustment_category, affects_business_results, business_impact_amount)
  values
    (_tenant_id, _branch_id, _inventory_center_id, _product_id, 'adjustment', _delta,
     coalesce(nullif(trim(_reason), ''), 'Corrección de existencia'),
     'stock_count', _user_id, _adjustment_category, _affects_results,
     case when _affects_results then round(abs(least(_delta, 0)) * _cost, 2) else 0 end)
  returning id into _movement;

  return query select coalesce(_previous, 0), _counted_quantity, _delta, _movement;
end;
$$;

revoke all on function public.set_inventory_stock_count(uuid,uuid,uuid,uuid,numeric,text,uuid,text) from public, anon;
grant execute on function public.set_inventory_stock_count(uuid,uuid,uuid,uuid,numeric,text,uuid,text) to authenticated;
