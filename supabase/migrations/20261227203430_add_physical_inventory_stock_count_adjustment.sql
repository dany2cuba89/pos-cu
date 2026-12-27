create or replace function public.set_inventory_stock_count(
  _tenant_id uuid,
  _branch_id uuid,
  _inventory_center_id uuid,
  _product_id uuid,
  _counted_quantity numeric,
  _reason text,
  _user_id uuid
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
begin
  if _counted_quantity is null or _counted_quantity < 0 then
    raise exception 'La existencia física no puede ser negativa';
  end if;

  if not exists (
    select 1 from public.inventory_centers
    where id = _inventory_center_id
      and tenant_id = _tenant_id
      and branch_id = _branch_id
      and status = 'active'
  ) then
    raise exception 'Centro de inventario inválido';
  end if;

  if not exists (
    select 1 from public.products
    where id = _product_id and tenant_id = _tenant_id
  ) then
    raise exception 'Producto inválido';
  end if;

  if coalesce(auth.role(), '') <> 'service_role'
     and not public.has_branch_role(
       coalesce(public.current_app_user_id(), _user_id),
       _tenant_id,
       _branch_id,
       array['owner','admin','manager','inventory']::public.app_role[]
     ) then
    raise exception 'No tienes permiso para ajustar el inventario';
  end if;

  insert into public.inventory_stocks
    (tenant_id, branch_id, inventory_center_id, product_id, quantity)
  values
    (_tenant_id, _branch_id, _inventory_center_id, _product_id, 0)
  on conflict (inventory_center_id, product_id) do nothing;

  select quantity into _previous
  from public.inventory_stocks
  where inventory_center_id = _inventory_center_id
    and product_id = _product_id
  for update;

  select coalesce(sum(quantity), 0) into _reserved
  from public.qr_inventory_reservations
  where inventory_center_id = _inventory_center_id
    and product_id = _product_id
    and released_at is null;

  if _counted_quantity < _reserved then
    raise exception 'La existencia contada (%) no puede ser inferior a las unidades reservadas (%)', _counted_quantity, _reserved;
  end if;

  _delta := _counted_quantity - coalesce(_previous, 0);

  if _delta = 0 then
    return query select coalesce(_previous, 0), _counted_quantity, 0::numeric, null::uuid;
    return;
  end if;

  update public.inventory_stocks
  set quantity = _counted_quantity, updated_at = now()
  where inventory_center_id = _inventory_center_id
    and product_id = _product_id;

  insert into public.inventory_movements
    (tenant_id, branch_id, inventory_center_id, product_id, movement_type, quantity, reason, reference_type, user_id)
  values
    (_tenant_id, _branch_id, _inventory_center_id, _product_id, 'adjustment', _delta,
     coalesce(nullif(trim(_reason), ''), 'Corrección por conteo físico'),
     'stock_count', _user_id)
  returning id into _movement;

  return query select coalesce(_previous, 0), _counted_quantity, _delta, _movement;
end;
$$;

revoke all on function public.set_inventory_stock_count(uuid,uuid,uuid,uuid,numeric,text,uuid) from public, anon;
grant execute on function public.set_inventory_stock_count(uuid,uuid,uuid,uuid,numeric,text,uuid) to authenticated;
