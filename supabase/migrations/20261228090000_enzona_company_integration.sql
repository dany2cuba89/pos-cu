-- EnZona integration: one merchant configuration per tenant, shared by all branches.
create table if not exists public.enzona_configurations (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  merchant_uuid text not null,
  environment text not null default 'sandbox' check (environment in ('sandbox','production')),
  api_scope text not null,
  consumer_key_secret_id uuid not null,
  consumer_secret_secret_id uuid not null,
  enabled boolean not null default false,
  configured_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.enzona_payment_intents (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  branch_id uuid not null references public.branches(id),
  initiated_by uuid,
  merchant_op_id text not null,
  transaction_uuid text unique,
  amount numeric(14,2) not null check (amount > 0),
  currency text not null default 'CUP' check (currency = 'CUP'),
  status text not null default 'creating' check (status in ('creating','pending','confirmed','completed','cancelled','failed','expired')),
  confirmation_url text,
  return_url text not null,
  cancel_url text not null,
  request_payload jsonb not null default '{}'::jsonb,
  provider_response jsonb not null default '{}'::jsonb,
  sale_id uuid references public.sales(id),
  expires_at timestamptz not null default now() + interval '20 minutes',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, merchant_op_id)
);

create index if not exists enzona_payment_intents_tenant_status_idx
  on public.enzona_payment_intents(tenant_id, status, created_at desc);
create index if not exists enzona_payment_intents_branch_idx
  on public.enzona_payment_intents(branch_id, created_at desc);

alter table public.enzona_configurations enable row level security;
alter table public.enzona_payment_intents enable row level security;

drop policy if exists "tenant admins read enzona config" on public.enzona_configurations;
drop policy if exists "tenant owner reads enzona config" on public.enzona_configurations;
create policy "tenant owner reads enzona config"
on public.enzona_configurations for select to authenticated
using (
  public.has_branch_role(public.current_app_user_id(), tenant_id, null, array['owner']::public.app_role[])
  or exists (
    select 1
    from public.user_roles ur
    where ur.user_id = public.current_app_user_id()
      and ur.role = 'super_admin'::public.app_role
  )
);

drop policy if exists "tenant users read own enzona intents" on public.enzona_payment_intents;
create policy "tenant users read own enzona intents"
on public.enzona_payment_intents for select to authenticated
using (public.has_branch_role(public.current_app_user_id(), tenant_id, branch_id, array['owner','admin','manager','cashier']::public.app_role[]));

revoke all on public.enzona_configurations from anon, authenticated;
grant select on public.enzona_configurations to authenticated;
revoke all on public.enzona_payment_intents from anon, authenticated;
grant select on public.enzona_payment_intents to authenticated;

-- Only the service role (Edge Functions) can retrieve decrypted credentials.
create or replace function public.get_enzona_credentials(_tenant_id uuid)
returns table(merchant_uuid text, environment text, api_scope text, consumer_key text, consumer_secret text, enabled boolean)
language sql
security definer
set search_path = public, vault
as $$
  select c.merchant_uuid, c.environment, c.api_scope,
         k.decrypted_secret, s.decrypted_secret, c.enabled
  from public.enzona_configurations c
  join vault.decrypted_secrets k on k.id = c.consumer_key_secret_id
  join vault.decrypted_secrets s on s.id = c.consumer_secret_secret_id
  where c.tenant_id = _tenant_id
$$;
revoke all on function public.get_enzona_credentials(uuid) from public, anon, authenticated;
grant execute on function public.get_enzona_credentials(uuid) to service_role;

create or replace function public.set_enzona_configuration(
  _tenant_id uuid, _merchant_uuid text, _environment text, _api_scope text,
  _consumer_key_secret_id uuid, _consumer_secret_secret_id uuid, _configured_by uuid
) returns void
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.enzona_configurations
    (tenant_id, merchant_uuid, environment, api_scope, consumer_key_secret_id, consumer_secret_secret_id, enabled, configured_by, updated_at)
  values
    (_tenant_id, _merchant_uuid, _environment, _api_scope, _consumer_key_secret_id, _consumer_secret_secret_id, false, _configured_by, now())
  on conflict (tenant_id) do update set
    merchant_uuid = excluded.merchant_uuid,
    environment = excluded.environment,
    api_scope = excluded.api_scope,
    consumer_key_secret_id = excluded.consumer_key_secret_id,
    consumer_secret_secret_id = excluded.consumer_secret_secret_id,
    enabled = false,
    configured_by = excluded.configured_by,
    updated_at = now();
end;
$$;
revoke all on function public.set_enzona_configuration(uuid,text,text,text,uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.set_enzona_configuration(uuid,text,text,text,uuid,uuid,uuid) to service_role;

create or replace function public.set_enzona_enabled(_tenant_id uuid, _enabled boolean)
returns void language plpgsql security definer set search_path = public
as $$
begin
  update public.enzona_configurations set enabled = _enabled, updated_at = now()
  where tenant_id = _tenant_id;
  if not found then raise exception 'EnZona no está configurado'; end if;
end;
$$;
revoke all on function public.set_enzona_enabled(uuid,boolean) from public, anon, authenticated;
grant execute on function public.set_enzona_enabled(uuid,boolean) to service_role;
create or replace function public.vault_create_secret_proxy(_secret text, _name text)
returns uuid language sql security definer set search_path = public, vault
as $$ select vault.create_secret(_secret, _name, 'EnZona credentials') $$;
revoke all on function public.vault_create_secret_proxy(text,text) from public, anon, authenticated;
grant execute on function public.vault_create_secret_proxy(text,text) to service_role;
