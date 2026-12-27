alter table public.inventory_movements
  add column if not exists supplier_id uuid references public.suppliers(id) on delete set null;

create index if not exists idx_inventory_movements_supplier
  on public.inventory_movements (tenant_id, supplier_id, created_at desc)
  where supplier_id is not null;

create or replace function public.apply_inventory_purchase(
  _tenant_id uuid,
  _branch_id uuid,
  _product_id uuid,
  _quantity numeric,
  _reason text,
  _user_id uuid,
  _inventory_center_id uuid,
  _supplier_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  _movement_id uuid;
begin
  if not exists (
    select 1 from public.suppliers
    where id = _supplier_id
      and tenant_id = _tenant_id
      and status = 'active'
  ) then
    raise exception 'Selecciona un proveedor activo de esta empresa';
  end if;

  _movement_id := public.apply_inventory_movement(
    _tenant_id, _branch_id, _product_id, 'purchase'::public.movement_type,
    _quantity, _reason, 'supplier_purchase', null, _user_id, _inventory_center_id
  );

  update public.inventory_movements
  set supplier_id = _supplier_id
  where id = _movement_id
    and tenant_id = _tenant_id
    and branch_id = _branch_id;

  if not found then
    raise exception 'No se pudo asociar el proveedor al movimiento';
  end if;

  return _movement_id;
end;
$$;

revoke all on function public.apply_inventory_purchase(uuid,uuid,uuid,numeric,text,uuid,uuid,uuid) from public, anon;
grant execute on function public.apply_inventory_purchase(uuid,uuid,uuid,numeric,text,uuid,uuid,uuid) to authenticated;
