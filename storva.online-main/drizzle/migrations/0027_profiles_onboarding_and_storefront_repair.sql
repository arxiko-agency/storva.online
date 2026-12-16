-- 0027: Add onboarding/contact profile columns, ensure profiles INSERT RLS,
-- idempotent signup/slug triggers, backfill missing profiles, and reload PostgREST schema cache.
-- Safe to re-run; never drops tables or deletes existing data.

-- 1. Ensure all onboarding & store contact columns exist on public.profiles
alter table public.profiles
  add column if not exists onboarding_completed boolean not null default false,
  add column if not exists onboarding_step integer not null default 0,
  add column if not exists business_country text,
  add column if not exists business_currency text,
  add column if not exists phone_country_code text,
  add column if not exists business_phone text,
  add column if not exists address_street text,
  add column if not exists address_city text,
  add column if not exists address_state text,
  add column if not exists address_pincode text,
  add column if not exists address_country text,
  add column if not exists business_category text,
  add column if not exists recommended_theme text,
  add column if not exists referral_source text,
  add column if not exists country_code text,
  add column if not exists country_name text,
  add column if not exists currency text,
  add column if not exists timezone text,
  add column if not exists calling_code text,
  add column if not exists phone text,
  add column if not exists street_address text,
  add column if not exists city text,
  add column if not exists state text,
  add column if not exists pin_code text,
  add column if not exists category text,
  add column if not exists avatar_url text,
  add column if not exists updated_at timestamptz not null default now();

-- 2. Ensure authenticated merchants can read, insert, and update their own profile row
grant select, insert, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

drop policy if exists "own profile read" on public.profiles;
create policy "own profile read"
  on public.profiles for select to authenticated
  using (auth.uid() = id);

drop policy if exists "own profile insert" on public.profiles;
create policy "own profile insert"
  on public.profiles for insert to authenticated
  with check (auth.uid() = id);

drop policy if exists "own profile update" on public.profiles;
create policy "own profile update"
  on public.profiles for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- 3. Ensure slug normalization & default slug assignment on profiles insert/update
create or replace function public.profiles_fill_slug()
returns trigger
language plpgsql
set search_path = public
as $function$
begin
  if new.store_slug is null or btrim(new.store_slug) = '' then
    new.store_slug := 'store-' || substr(replace(new.id::text, '-', ''), 1, 8);
  end if;
  new.store_slug := lower(btrim(new.store_slug));
  new.store_name := coalesce(nullif(btrim(new.store_name), ''), 'My Store');
  return new;
end
$function$;

drop trigger if exists profiles_fill_slug on public.profiles;
create trigger profiles_fill_slug
  before insert or update on public.profiles
  for each row execute function public.profiles_fill_slug();

-- 4. Make handle_new_user() conflict-safe and ensure single signup trigger
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      nullif(btrim(new.raw_user_meta_data->>'full_name'), ''),
      nullif(btrim(new.raw_user_meta_data->>'name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), '')
    )
  )
  on conflict (id) do nothing;

  insert into public.subscriptions (owner_id, plan_id, billing_interval, status)
  values (new.id, 'free', 'monthly', 'free')
  on conflict (owner_id) do nothing;

  return new;
end
$function$;

drop trigger if exists on_auth_user_created_profile on auth.users;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 5. Backfill any existing accounts that missed profile / slug / subscription rows
insert into public.profiles (id, display_name)
select
  u.id,
  coalesce(
    nullif(btrim(u.raw_user_meta_data->>'full_name'), ''),
    nullif(btrim(u.raw_user_meta_data->>'name'), ''),
    nullif(split_part(coalesce(u.email, ''), '@', 1), '')
  )
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id)
on conflict (id) do nothing;

update public.profiles
set store_slug = 'store-' || substr(replace(id::text, '-', ''), 1, 8)
where store_slug is null or btrim(store_slug) = '';

update public.profiles
set store_slug = lower(btrim(store_slug))
where store_slug is not null and store_slug <> lower(btrim(store_slug));

insert into public.subscriptions (owner_id, plan_id, billing_interval, status)
select u.id, 'free', 'monthly', 'free'
from auth.users u
where not exists (select 1 from public.subscriptions s where s.owner_id = u.id)
on conflict (owner_id) do nothing;

insert into public.store_settings (owner_id)
select p.id from public.profiles p
where not exists (select 1 from public.store_settings s where s.owner_id = p.id)
on conflict (owner_id) do nothing;

-- 6. Ensure public storefront RPC is executable by logged-out visitors and case/whitespace-safe
create or replace function public.storefront(_slug text)
returns jsonb language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object(
    'store_name', p.store_name,
    'slug', p.store_slug,
    'theme', t.published,
    'commerce', nullif(jsonb_build_object(
        'gst_enabled', c.gst_enabled,
        'prices_include_gst', c.prices_include_gst,
        'default_gst_rate', c.default_gst_rate,
        'business_state', c.business_state,
        'shipping_flat_rate', c.shipping_flat_rate,
        'free_shipping_above', c.free_shipping_above,
        'cod_enabled', c.cod_enabled,
        'online_upi_enabled', coalesce(c.online_upi_enabled, true),
        'international_payments_enabled', coalesce(c.international_payments_enabled, false),
        'paypal_enabled', coalesce(c.paypal_enabled, false),
        'international_currency', coalesce(c.international_currency, 'USD'),
        'cod_fee', c.cod_fee,
        'cod_max_order', c.cod_max_order,
        'regions', c.regions
      ), '{}'::jsonb),
    'products', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', x.id, 'title', x.title, 'description', x.description,
               'price', x.price, 'compare_at_price', x.compare_at_price,
               'category', x.category, 'image_path', x.image_path, 'gst_rate', x.gst_rate,
               'available', least(greatest(x.stock, 0), 99)
             ) order by x.title)
      from public.products x
      where x.owner_id = p.id and coalesce(x.is_active, true)
    ), '[]'::jsonb)
  )
  from public.profiles p
  left join public.store_themes t on t.owner_id = p.id
  left join public.store_commerce_settings c on c.owner_id = p.id
  where lower(btrim(p.store_slug)) = lower(btrim(_slug))
$fn$;
revoke all on function public.storefront(text) from public;
grant execute on function public.storefront(text) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
