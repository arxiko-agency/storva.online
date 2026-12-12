create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;

create table if not exists public.product_categories (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  slug text not null,
  description text not null default '',
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_categories_name_check check (char_length(btrim(name)) between 1 and 80),
  constraint product_categories_slug_check check (slug ~ '^[a-z0-9][a-z0-9-]{0,78}$')
);
create unique index if not exists product_categories_owner_slug_key on public.product_categories (owner_id, slug);
create unique index if not exists product_categories_owner_name_key on public.product_categories (owner_id, lower(name));

alter table public.products add column if not exists category_id uuid references public.product_categories(id) on delete set null;
create index if not exists products_category_idx on public.products (category_id);
create index if not exists products_owner_created_idx on public.products (owner_id, created_at desc);

insert into public.product_categories (owner_id, name, slug)
select distinct on (p.owner_id, lower(btrim(p.category)))
  p.owner_id, left(btrim(p.category), 80),
  coalesce(nullif(left(regexp_replace(lower(btrim(p.category)), '[^a-z0-9]+', '-', 'g'), 79), ''), 'category')
from public.products p
where p.category is not null and btrim(p.category) <> ''
on conflict do nothing;

update public.products p set category_id = c.id
from public.product_categories c
where p.category_id is null and p.category is not null and c.owner_id = p.owner_id and lower(c.name) = lower(btrim(p.category));

create or replace function public.products_sync_category()
returns trigger language plpgsql set search_path = public as $$
declare v_id uuid;
begin
  if new.category is null or btrim(new.category) = '' then
    new.category_id := null;
  else
    select id into v_id from public.product_categories where owner_id = new.owner_id and lower(name) = lower(btrim(new.category));
    if v_id is null then
      insert into public.product_categories (owner_id, name, slug)
      values (new.owner_id, left(btrim(new.category), 80),
              coalesce(nullif(left(regexp_replace(lower(btrim(new.category)), '[^a-z0-9]+', '-', 'g'), 79), ''), 'category'))
      on conflict do nothing
      returning id into v_id;
      if v_id is null then
        select id into v_id from public.product_categories where owner_id = new.owner_id and lower(name) = lower(btrim(new.category));
      end if;
    end if;
    new.category_id := v_id;
  end if;
  return new;
end $$;
drop trigger if exists products_sync_category on public.products;
create trigger products_sync_category before insert or update of category on public.products
  for each row execute function public.products_sync_category();

grant select, insert, update, delete on public.product_categories to authenticated;
grant all on public.product_categories to service_role;
alter table public.product_categories enable row level security;
drop policy if exists "own categories" on public.product_categories;
create policy "own categories" on public.product_categories for all to authenticated
  using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create table if not exists public.store_settings (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  contact_email text,
  contact_phone text,
  currency text not null default 'INR',
  timezone text not null default 'Asia/Kolkata',
  support_hours text not null default '',
  announcement text not null default '',
  store_open boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint store_settings_currency_check check (currency ~ '^[A-Z]{3}$'),
  constraint store_settings_email_check check (contact_email is null or contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);
grant select, insert, update, delete on public.store_settings to authenticated;
grant all on public.store_settings to service_role;
alter table public.store_settings enable row level security;
drop policy if exists "own settings read" on public.store_settings;
drop policy if exists "own settings create" on public.store_settings;
drop policy if exists "own settings change" on public.store_settings;
create policy "own settings read"   on public.store_settings for select to authenticated using (auth.uid() = owner_id);
create policy "own settings create" on public.store_settings for insert to authenticated with check (auth.uid() = owner_id);
create policy "own settings change" on public.store_settings for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

insert into public.store_settings (owner_id) select id from public.profiles on conflict (owner_id) do nothing;

create or replace function public.store_settings_on_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.store_settings (owner_id) values (new.id) on conflict (owner_id) do nothing;
  return new;
end $$;
revoke all on function public.store_settings_on_profile() from public, anon, authenticated;
drop trigger if exists store_settings_on_profile on public.profiles;
create trigger store_settings_on_profile after insert on public.profiles
  for each row execute function public.store_settings_on_profile();

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'products_owner_id_fkey') then
    alter table public.products add constraint products_owner_id_fkey foreign key (owner_id) references public.profiles(id) on delete cascade not valid; end if;
  if not exists (select 1 from pg_constraint where conname = 'orders_owner_id_fkey') then
    alter table public.orders add constraint orders_owner_id_fkey foreign key (owner_id) references public.profiles(id) on delete cascade not valid; end if;
  if not exists (select 1 from pg_constraint where conname = 'customers_owner_id_fkey') then
    alter table public.customers add constraint customers_owner_id_fkey foreign key (owner_id) references public.profiles(id) on delete cascade not valid; end if;
  if not exists (select 1 from pg_constraint where conname = 'order_items_owner_id_fkey') then
    alter table public.order_items add constraint order_items_owner_id_fkey foreign key (owner_id) references public.profiles(id) on delete cascade not valid; end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'products_price_stock_check') then
    alter table public.products add constraint products_price_stock_check check (price >= 0 and stock >= 0) not valid; end if;
  if not exists (select 1 from pg_constraint where conname = 'orders_total_check') then
    alter table public.orders add constraint orders_total_check check (total >= 0 and subtotal >= 0 and quantity > 0) not valid; end if;
  if not exists (select 1 from pg_constraint where conname = 'order_items_qty_check') then
    alter table public.order_items add constraint order_items_qty_check check (quantity > 0 and unit_price >= 0 and line_total >= 0) not valid; end if;
end $$;

create index if not exists products_owner_title_idx on public.products (owner_id, title);
create index if not exists orders_owner_status_idx on public.orders (owner_id, status, created_at desc);
create index if not exists order_items_product_idx on public.order_items (product_id);
create index if not exists order_items_owner_idx on public.order_items (owner_id);
create index if not exists customers_owner_created_idx on public.customers (owner_id, created_at desc);

alter table public.profiles add column if not exists updated_at timestamptz not null default now();
do $$ declare t text; begin
  foreach t in array array['profiles','products','orders','customers','product_categories','store_settings','store_commerce_settings'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_set_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_set_updated_at', t);
  end loop;
end $$;
