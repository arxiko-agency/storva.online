-- ============================================================================================================
-- STORVA Consolidated Idempotent Schema Repair & Upgrade Script (database/apply-missing.sql)
-- ============================================================================================================
-- Safe to re-run multiple times in Supabase SQL Editor. Preserves ALL existing data (no destructive drops).
-- Covers:
--   * Core schema, profiles, products, categories, plans, subscriptions, invoices
--   * Orders, order_items, order_refunds, customers, webhook_events, payment_logs
--   * Merchant payment providers, merchant bank accounts, COD pincodes/min, tracking_token, unique UTR index
--   * Design Studio tables (store_themes, theme_versions, ai_design_sessions, ai_design_messages)
--   * Notifications, outbox, audit_log, store_events, invoice_counters, rate_limits, admin PIN, coupons
--   * Part 0 additions: products.is_featured, products.sort_order, products.is_sample,
--     store_themes.title_size, store_themes.text_size, and product/storefront performance indexes.
-- ============================================================================================================

create extension if not exists pgcrypto;

-- 1. Core Profiles & Helper Functions
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  store_name text not null default 'My Store',
  store_slug text,
  order_alerts boolean not null default true,
  role text not null default 'merchant',
  mobile text,
  mobile_verified_at timestamptz,
  onboarding_completed boolean not null default false,
  onboarding_step integer not null default 0,
  business_country text,
  business_currency text,
  phone_country_code text,
  business_phone text,
  address_street text,
  address_city text,
  address_state text,
  address_pincode text,
  address_country text,
  business_category text,
  recommended_theme text,
  referral_source text,
  country_code text,
  country_name text,
  currency text,
  timezone text,
  calling_code text,
  phone text,
  street_address text,
  city text,
  state text,
  pin_code text,
  category text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists display_name text,
  add column if not exists store_name text not null default 'My Store',
  add column if not exists store_slug text,
  add column if not exists order_alerts boolean not null default true,
  add column if not exists role text not null default 'merchant',
  add column if not exists mobile text,
  add column if not exists mobile_verified_at timestamptz,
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

create unique index if not exists profiles_store_slug_key on public.profiles (store_slug);
create unique index if not exists profiles_mobile_key on public.profiles (mobile) where mobile is not null;

alter table public.profiles drop constraint if exists profiles_mobile_format;
alter table public.profiles add constraint profiles_mobile_format
  check (mobile is null or mobile ~ '^\+[1-9][0-9]{6,14}$') not valid;

grant select, insert, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;

drop policy if exists "own profile read" on public.profiles;
create policy "own profile read" on public.profiles for select to authenticated using (auth.uid() = id);
drop policy if exists "own profile insert" on public.profiles;
create policy "own profile insert" on public.profiles for insert to authenticated with check (auth.uid() = id);
drop policy if exists "own profile update" on public.profiles;
create policy "own profile update" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;

create or replace function public.profiles_fill_slug()
returns trigger language plpgsql set search_path = public as $fn$
begin
  if new.store_slug is null or btrim(new.store_slug) = '' then
    new.store_slug := 'store-' || substr(replace(new.id::text, '-', ''), 1, 8);
  end if;
  new.store_slug := lower(btrim(new.store_slug));
  new.store_name := coalesce(nullif(btrim(new.store_name), ''), 'My Store');
  return new;
end $fn$;

drop trigger if exists profiles_fill_slug on public.profiles;
create trigger profiles_fill_slug before insert or update on public.profiles
  for each row execute function public.profiles_fill_slug();

create or replace function public.protect_profile_privileged_columns()
returns trigger language plpgsql security definer set search_path = public as $fn$
begin
  if coalesce(current_setting('role', true), '') <> 'service_role' then
    new.role := old.role;
    new.id := old.id;
  end if;
  return new;
end $fn$;

drop trigger if exists profiles_protect_privileged on public.profiles;
create trigger profiles_protect_privileged before update on public.profiles
  for each row execute function public.protect_profile_privileged_columns();

-- 2. Plans, Subscriptions, Invoices
create table if not exists public.plans (
  id text primary key,
  name text not null,
  price_monthly integer not null default 0,
  price_yearly integer not null default 0,
  product_limit integer,
  order_limit integer,
  storage_mb integer not null default 100,
  ai_limit integer not null default 20,
  trial_days integer not null default 0,
  features jsonb not null default '[]'::jsonb,
  sort integer not null default 0,
  razorpay_plan_monthly text,
  razorpay_plan_yearly text,
  is_public boolean not null default true
);
alter table public.plans add column if not exists is_public boolean not null default true;
alter table public.plans enable row level security;
drop policy if exists "plans readable" on public.plans;
create policy "plans readable" on public.plans for select to anon, authenticated using (true);
grant select on public.plans to anon, authenticated;
grant all on public.plans to service_role;

insert into public.plans (id, name, price_monthly, price_yearly, product_limit, order_limit, storage_mb, ai_limit, trial_days, features, sort) values
  ('free',   'Free',   0,     0,       25,   50,   100,   20,   0,  '["basic_ai"]'::jsonb, 0),
  ('growth', 'Growth', 24900, 298800,  100,  500,  1024,  200,  14, '["basic_ai","image_ai"]'::jsonb, 1),
  ('pro',    'Pro',    89900, 1078800, 1000, 5000, 10240, 1000, 14, '["basic_ai","image_ai","marketing_ai"]'::jsonb, 2)
on conflict (id) do nothing;

create table if not exists public.subscriptions (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  plan_id text not null default 'free' references public.plans(id),
  billing_interval text not null default 'monthly',
  status text not null default 'free',
  trial_used boolean not null default false,
  trial_ends_at timestamptz,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  pending_plan_id text references public.plans(id),
  pending_interval text,
  razorpay_subscription_id text unique,
  razorpay_short_url text,
  last_payment_id text,
  last_payment_error text,
  updated_at timestamptz not null default now()
);
alter table public.subscriptions add column if not exists last_payment_id text;
alter table public.subscriptions enable row level security;
drop policy if exists "own sub read" on public.subscriptions;
create policy "own sub read" on public.subscriptions for select to authenticated using (auth.uid() = owner_id);
grant select on public.subscriptions to authenticated;
grant all on public.subscriptions to service_role;

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  razorpay_payment_id text,
  razorpay_invoice_id text,
  plan_id text,
  amount integer not null,
  currency text not null default 'INR',
  status text not null,
  invoice_url text,
  hosted_url text,
  failure_reason text,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.invoices
  add column if not exists razorpay_payment_id text,
  add column if not exists razorpay_invoice_id text,
  add column if not exists plan_id text,
  add column if not exists hosted_url text,
  add column if not exists paid_at timestamptz;
create unique index if not exists invoices_razorpay_payment_id_unique
  on public.invoices (razorpay_payment_id) where razorpay_payment_id is not null;
alter table public.invoices enable row level security;
drop policy if exists "own invoices read" on public.invoices;
create policy "own invoices read" on public.invoices for select to authenticated using (auth.uid() = owner_id);
grant select on public.invoices to authenticated;
grant all on public.invoices to service_role;

-- 3. Product Categories & Products (with featured/sort/sample + indexes)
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
grant select, insert, update, delete on public.product_categories to authenticated;
grant all on public.product_categories to service_role;
alter table public.product_categories enable row level security;
drop policy if exists "own categories" on public.product_categories;
create policy "own categories" on public.product_categories for all to authenticated
  using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title text not null,
  description text not null default '',
  price numeric(12,2) not null default 0,
  stock integer not null default 0,
  category text,
  category_id uuid references public.product_categories(id) on delete set null,
  compare_at_price numeric,
  hsn_code text,
  gst_rate numeric,
  is_active boolean not null default true,
  is_featured boolean not null default false,
  sort_order integer not null default 0,
  is_sample boolean not null default false,
  seo_title text,
  seo_description text,
  seo_keywords text,
  image_path text,
  image_size bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.products
  add column if not exists description text not null default '',
  add column if not exists price numeric(12,2) not null default 0,
  add column if not exists stock integer not null default 0,
  add column if not exists category text,
  add column if not exists category_id uuid references public.product_categories(id) on delete set null,
  add column if not exists compare_at_price numeric,
  add column if not exists hsn_code text,
  add column if not exists gst_rate numeric,
  add column if not exists is_active boolean not null default true,
  add column if not exists is_featured boolean not null default false,
  add column if not exists sort_order integer not null default 0,
  add column if not exists is_sample boolean not null default false,
  add column if not exists seo_title text,
  add column if not exists seo_description text,
  add column if not exists seo_keywords text,
  add column if not exists image_path text,
  add column if not exists image_size bigint not null default 0,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

alter table public.products drop constraint if exists products_compare_at_price_check;
alter table public.products add constraint products_compare_at_price_check
  check (compare_at_price is null or compare_at_price > price) not valid;
alter table public.products drop constraint if exists products_hsn_check;
alter table public.products add constraint products_hsn_check
  check (hsn_code is null or hsn_code ~ '^[0-9]{4,8}$') not valid;
alter table public.products drop constraint if exists products_gst_rate_check;
alter table public.products add constraint products_gst_rate_check
  check (gst_rate is null or gst_rate in (0, 0.25, 3, 5, 12, 18, 28)) not valid;

create index if not exists products_category_idx on public.products (category_id);
create index if not exists products_owner_created_idx on public.products (owner_id, created_at desc);
create index if not exists products_created_at_idx on public.products (created_at desc);
create index if not exists products_owner_title_idx on public.products (owner_id, title);
create index if not exists products_owner_active_idx on public.products (owner_id, is_active);
create index if not exists products_is_featured_idx on public.products (is_featured) where is_featured = true;
create index if not exists products_owner_featured_sort_idx on public.products (owner_id, is_featured, sort_order);

revoke all on public.products from public, anon;
grant select, insert, update, delete on public.products to authenticated;
grant all on public.products to service_role;
alter table public.products enable row level security;
drop policy if exists "own products" on public.products;
drop policy if exists "own products read" on public.products;
drop policy if exists "own products create" on public.products;
drop policy if exists "own products change" on public.products;
drop policy if exists "own products remove" on public.products;
create policy "own products read" on public.products
  for select to authenticated using (auth.uid() = owner_id);
create policy "own products create" on public.products
  for insert to authenticated with check (auth.uid() = owner_id);
create policy "own products change" on public.products
  for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "own products remove" on public.products
  for delete to authenticated using (auth.uid() = owner_id);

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
      on conflict do nothing returning id into v_id;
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

-- 4. Store Themes (with title_size & text_size columns), Theme Versions & AI Designer
create table if not exists public.store_themes (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  draft jsonb,
  published jsonb,
  title_size text not null default 'base',
  text_size text not null default 'balanced',
  published_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.store_themes
  add column if not exists title_size text not null default 'base',
  add column if not exists text_size text not null default 'balanced';
grant select, insert, update, delete on public.store_themes to authenticated;
grant all on public.store_themes to service_role;
alter table public.store_themes enable row level security;
drop policy if exists "own theme read" on public.store_themes;
create policy "own theme read" on public.store_themes for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "own theme create" on public.store_themes;
create policy "own theme create" on public.store_themes for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "own theme change" on public.store_themes;
create policy "own theme change" on public.store_themes for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "own theme remove" on public.store_themes;
create policy "own theme remove" on public.store_themes for delete to authenticated using (auth.uid() = owner_id);

create table if not exists public.theme_versions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  config jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists theme_versions_owner_created_idx on public.theme_versions (owner_id, created_at desc);
grant select, insert, update, delete on public.theme_versions to authenticated;
grant all on public.theme_versions to service_role;
alter table public.theme_versions enable row level security;
drop policy if exists "own versions read" on public.theme_versions;
create policy "own versions read" on public.theme_versions for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "own versions create" on public.theme_versions;
create policy "own versions create" on public.theme_versions for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "own versions change" on public.theme_versions;
create policy "own versions change" on public.theme_versions for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "own versions remove" on public.theme_versions;
create policy "own versions remove" on public.theme_versions for delete to authenticated using (auth.uid() = owner_id);

create table if not exists public.ai_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  kind text not null,
  input jsonb not null default '{}'::jsonb,
  output jsonb,
  status text not null,
  error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists ai_requests_owner_id_created_at_idx on public.ai_requests (owner_id, created_at desc);
alter table public.ai_requests enable row level security;
drop policy if exists "own ai read" on public.ai_requests;
create policy "own ai read" on public.ai_requests for select to authenticated using (auth.uid() = owner_id);
grant select on public.ai_requests to authenticated;
grant all on public.ai_requests to service_role;

create table if not exists public.ai_service_state (
  id text primary key default 'gateway',
  reason text not null default '',
  status_code integer not null default 503,
  blocked boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.ai_service_state enable row level security;
grant all on public.ai_service_state to service_role;

create table if not exists public.ai_design_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null default 'New design session',
  snapshot_theme jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ai_design_sessions_owner_updated_idx on public.ai_design_sessions (owner_id, updated_at desc);
grant select, insert, update, delete on public.ai_design_sessions to authenticated;
grant all on public.ai_design_sessions to service_role;
alter table public.ai_design_sessions enable row level security;
drop policy if exists "own ai design sessions" on public.ai_design_sessions;
create policy "own ai design sessions" on public.ai_design_sessions for all to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create table if not exists public.ai_design_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.ai_design_sessions(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null default '',
  has_reference_image boolean not null default false,
  image_kind text check (image_kind is null or image_kind in ('reference', 'banner', 'logo')),
  changes jsonb not null default '[]'::jsonb,
  patch jsonb,
  theme_before jsonb,
  theme_after jsonb,
  ai_request_id uuid references public.ai_requests(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists ai_design_messages_session_created_idx on public.ai_design_messages (session_id, created_at asc);
create index if not exists ai_design_messages_owner_idx on public.ai_design_messages (owner_id, created_at desc);
grant select, insert, delete on public.ai_design_messages to authenticated;
grant all on public.ai_design_messages to service_role;
alter table public.ai_design_messages enable row level security;
drop policy if exists "own ai design messages" on public.ai_design_messages;
create policy "own ai design messages" on public.ai_design_messages for all to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- 5. Store Settings, Commerce Settings, Payment Providers, Bank Accounts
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
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.store_settings to authenticated;
grant all on public.store_settings to service_role;
alter table public.store_settings enable row level security;
drop policy if exists "own settings read" on public.store_settings;
create policy "own settings read" on public.store_settings for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "own settings create" on public.store_settings;
create policy "own settings create" on public.store_settings for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "own settings change" on public.store_settings;
create policy "own settings change" on public.store_settings for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create table if not exists public.store_commerce_settings (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  legal_name text not null default '',
  gstin text,
  business_address text not null default '',
  business_state text not null default '',
  gst_enabled boolean not null default false,
  prices_include_gst boolean not null default true,
  default_gst_rate numeric not null default 18,
  invoice_prefix text not null default 'INV',
  shipping_flat_rate numeric not null default 0,
  free_shipping_above numeric,
  cod_enabled boolean not null default true,
  online_upi_enabled boolean not null default true,
  merchant_upi_id text not null default '',
  merchant_upi_name text not null default '',
  merchant_upi_note text not null default '',
  international_payments_enabled boolean not null default false,
  paypal_enabled boolean not null default false,
  international_currency text not null default 'USD',
  cod_fee numeric not null default 0,
  cod_min_order numeric(12,2),
  cod_max_order numeric,
  cod_pincodes text[] not null default array[]::text[],
  bank_transfer_enabled boolean not null default false,
  bank_transfer_instructions text not null default '',
  custom_method_enabled boolean not null default false,
  custom_method_name text not null default '',
  custom_method_instructions text not null default '',
  payment_capture_method text not null default 'automatic',
  payment_currency text not null default 'INR',
  payment_timeout_minutes integer not null default 30,
  refund_policy text not null default '',
  regions jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.store_commerce_settings
  add column if not exists online_upi_enabled boolean not null default true,
  add column if not exists merchant_upi_id text not null default '',
  add column if not exists merchant_upi_name text not null default '',
  add column if not exists merchant_upi_note text not null default '',
  add column if not exists international_payments_enabled boolean not null default false,
  add column if not exists paypal_enabled boolean not null default false,
  add column if not exists international_currency text not null default 'USD',
  add column if not exists cod_min_order numeric(12,2),
  add column if not exists cod_pincodes text[] not null default array[]::text[],
  add column if not exists bank_transfer_enabled boolean not null default false,
  add column if not exists bank_transfer_instructions text not null default '',
  add column if not exists custom_method_enabled boolean not null default false,
  add column if not exists custom_method_name text not null default '',
  add column if not exists custom_method_instructions text not null default '',
  add column if not exists custom_method_qr_url text not null default '',
  add column if not exists payment_capture_method text not null default 'automatic',
  add column if not exists payment_currency text not null default 'INR',
  add column if not exists payment_timeout_minutes integer not null default 30,
  add column if not exists refund_policy text not null default '';
alter table public.store_commerce_settings drop constraint if exists store_commerce_settings_intl_currency_check;
alter table public.store_commerce_settings add constraint store_commerce_settings_intl_currency_check
  check (international_currency in ('USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD')) not valid;
alter table public.store_commerce_settings drop constraint if exists store_commerce_settings_capture_check;
alter table public.store_commerce_settings add constraint store_commerce_settings_capture_check
  check (payment_capture_method in ('automatic', 'manual')) not valid;
alter table public.store_commerce_settings drop constraint if exists store_commerce_settings_pay_currency_check;
alter table public.store_commerce_settings add constraint store_commerce_settings_pay_currency_check
  check (payment_currency in ('INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD')) not valid;
alter table public.store_commerce_settings drop constraint if exists store_commerce_settings_timeout_check;
alter table public.store_commerce_settings add constraint store_commerce_settings_timeout_check
  check (payment_timeout_minutes between 5 and 1440) not valid;
drop trigger if exists store_commerce_settings_set_updated_at on public.store_commerce_settings;
create trigger store_commerce_settings_set_updated_at
  before update on public.store_commerce_settings
  for each row execute function public.set_updated_at();
grant select, insert, update, delete on public.store_commerce_settings to authenticated;
grant all on public.store_commerce_settings to service_role;
alter table public.store_commerce_settings enable row level security;
drop policy if exists "own commerce read" on public.store_commerce_settings;
create policy "own commerce read" on public.store_commerce_settings for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "own commerce create" on public.store_commerce_settings;
create policy "own commerce create" on public.store_commerce_settings for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "own commerce change" on public.store_commerce_settings;
create policy "own commerce change" on public.store_commerce_settings for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "own commerce remove" on public.store_commerce_settings;
create policy "own commerce remove" on public.store_commerce_settings for delete to authenticated using (auth.uid() = owner_id);

create table if not exists public.merchant_payment_providers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null check (provider in ('razorpay', 'cashfree', 'phonepe', 'paytm', 'paypal')),
  mode text not null default 'test' check (mode in ('test', 'live')),
  credentials_encrypted text not null default '',
  credentials_hint jsonb not null default '{}'::jsonb,
  enabled_methods text[] not null default array[]::text[],
  test_status text not null default 'untested' check (test_status in ('untested', 'passed', 'failed')),
  last_tested_at timestamptz,
  last_test_message text not null default '',
  is_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, provider)
);
alter table public.merchant_payment_providers drop constraint if exists merchant_payment_providers_enabled_requires_test;
alter table public.merchant_payment_providers add constraint merchant_payment_providers_enabled_requires_test
  check (not is_enabled or test_status = 'passed') not valid;
create index if not exists merchant_payment_providers_owner_idx on public.merchant_payment_providers (owner_id, is_enabled);
drop trigger if exists merchant_payment_providers_set_updated_at on public.merchant_payment_providers;
create trigger merchant_payment_providers_set_updated_at
  before update on public.merchant_payment_providers
  for each row execute function public.set_updated_at();
alter table public.merchant_payment_providers enable row level security;
revoke all on public.merchant_payment_providers from anon, authenticated;
grant all on public.merchant_payment_providers to service_role;
drop policy if exists "own merchant payment providers" on public.merchant_payment_providers;
create policy "own merchant payment providers" on public.merchant_payment_providers
  for all to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create table if not exists public.merchant_bank_accounts (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  account_holder_name text not null default '',
  account_number text not null default '',
  account_number_last4 text not null default '',
  ifsc_code text not null default '',
  bank_name text not null default '',
  upi_id text,
  updated_at timestamptz not null default now()
);
alter table public.merchant_bank_accounts drop constraint if exists merchant_bank_account_number_check;
alter table public.merchant_bank_accounts add constraint merchant_bank_account_number_check
  check (account_number = '' or account_number ~ '^[0-9]{6,18}$') not valid;
alter table public.merchant_bank_accounts drop constraint if exists merchant_bank_ifsc_check;
alter table public.merchant_bank_accounts add constraint merchant_bank_ifsc_check
  check (ifsc_code = '' or ifsc_code ~ '^[A-Z]{4}0[A-Z0-9]{6}$') not valid;
drop trigger if exists merchant_bank_accounts_set_updated_at on public.merchant_bank_accounts;
create trigger merchant_bank_accounts_set_updated_at
  before update on public.merchant_bank_accounts
  for each row execute function public.set_updated_at();
grant select, insert, update, delete on public.merchant_bank_accounts to authenticated;
grant all on public.merchant_bank_accounts to service_role;
alter table public.merchant_bank_accounts enable row level security;
drop policy if exists "own merchant bank account" on public.merchant_bank_accounts;
create policy "own merchant bank account" on public.merchant_bank_accounts
  for all to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create table if not exists public.merchant_payout_bank_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  account_holder_name text not null default '',
  bank_name text not null default '',
  account_number text not null default '',
  account_number_last4 text not null default '',
  ifsc_code text not null default '',
  account_type text not null default 'savings',
  branch text not null default '',
  upi_id text,
  instructions text not null default '',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.merchant_payout_bank_accounts drop constraint if exists merchant_payout_bank_account_number_check;
alter table public.merchant_payout_bank_accounts add constraint merchant_payout_bank_account_number_check
  check (account_number = '' or account_number ~ '^[0-9]{6,18}$') not valid;
alter table public.merchant_payout_bank_accounts drop constraint if exists merchant_payout_bank_ifsc_check;
alter table public.merchant_payout_bank_accounts add constraint merchant_payout_bank_ifsc_check
  check (ifsc_code = '' or ifsc_code ~ '^[A-Z]{4}0[A-Z0-9]{6}$') not valid;
alter table public.merchant_payout_bank_accounts drop constraint if exists merchant_payout_bank_type_check;
alter table public.merchant_payout_bank_accounts add constraint merchant_payout_bank_type_check
  check (account_type in ('savings', 'current')) not valid;
create index if not exists merchant_payout_bank_accounts_owner_idx
  on public.merchant_payout_bank_accounts (owner_id, is_default desc, created_at asc);
create unique index if not exists merchant_payout_bank_accounts_default_idx
  on public.merchant_payout_bank_accounts (owner_id)
  where is_default = true;
drop trigger if exists merchant_payout_bank_accounts_set_updated_at on public.merchant_payout_bank_accounts;
create trigger merchant_payout_bank_accounts_set_updated_at
  before update on public.merchant_payout_bank_accounts
  for each row execute function public.set_updated_at();
grant select, insert, update, delete on public.merchant_payout_bank_accounts to authenticated;
grant all on public.merchant_payout_bank_accounts to service_role;
alter table public.merchant_payout_bank_accounts enable row level security;
drop policy if exists "own payout bank accounts" on public.merchant_payout_bank_accounts;
create policy "own payout bank accounts" on public.merchant_payout_bank_accounts
  for all to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

insert into public.merchant_payout_bank_accounts (
  owner_id, account_holder_name, bank_name, account_number, account_number_last4,
  ifsc_code, account_type, branch, upi_id, instructions, is_default
)
select
  b.owner_id, b.account_holder_name, b.bank_name, b.account_number, b.account_number_last4,
  b.ifsc_code, 'savings', '', b.upi_id, coalesce(c.bank_transfer_instructions, ''), true
from public.merchant_bank_accounts b
left join public.store_commerce_settings c on c.owner_id = b.owner_id
where b.account_number <> ''
  and b.ifsc_code <> ''
  and not exists (
    select 1 from public.merchant_payout_bank_accounts m where m.owner_id = b.owner_id
  );

-- 6. Customers, Orders, Order Items, Order Refunds, Webhooks, Payment Logs
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  name text not null,
  email text,
  phone text,
  address jsonb,
  tags text[] not null default '{}'::text[],
  notes text not null default '',
  order_count integer not null default 0,
  total_spent numeric(12,2) not null default 0,
  first_order_at timestamptz,
  last_order_at timestamptz,
  cod_blocked boolean not null default false,
  erased_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.customers add column if not exists cod_blocked boolean not null default false;
create unique index if not exists customers_owner_phone_key on public.customers (owner_id, phone);
create index if not exists customers_owner_created_idx on public.customers (owner_id, created_at desc);
create index if not exists customers_owner_last_idx on public.customers (owner_id, last_order_at desc);
alter table public.customers enable row level security;
drop policy if exists "own customers read" on public.customers;
create policy "own customers read" on public.customers for select to authenticated using (owner_id = auth.uid());
drop policy if exists "own customers update" on public.customers;
create policy "own customers update" on public.customers for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
grant select, update on public.customers to authenticated;
grant all on public.customers to service_role;

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  order_number integer,
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text not null,
  customer_email text,
  customer_phone text,
  shipping_address jsonb,
  place_of_supply text,
  notes text not null default '',
  subtotal numeric(12,2) not null default 0,
  taxable_total numeric not null default 0,
  shipping_fee numeric not null default 0,
  cod_fee numeric not null default 0,
  tax_total numeric not null default 0,
  cgst numeric not null default 0,
  sgst numeric not null default 0,
  igst numeric not null default 0,
  gst_applied boolean not null default false,
  prices_include_gst boolean not null default true,
  total numeric(12,2) not null default 0,
  quantity integer not null default 1,
  status text not null default 'pending',
  payment_method text not null default 'cod',
  payment_status text not null default 'pending',
  payment_provider text,
  payment_currency text not null default 'INR',
  payment_issue text not null default '',
  provider_order_id text,
  provider_payment_id text,
  razorpay_order_id text,
  razorpay_payment_id text,
  paid_at timestamptz,
  payment_error text not null default '',
  refunded_amount numeric(12,2) not null default 0,
  payment_reconciled_at timestamptz,
  utr_reference text,
  tracking_token text default encode(gen_random_bytes(16), 'hex'),
  invoice_number text,
  invoiced_at timestamptz,
  courier text,
  tracking_number text,
  tracking_url text,
  confirmed_at timestamptz,
  shipped_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  stock_restored boolean not null default false,
  source text not null default 'storefront',
  checkout_key uuid,
  alert_sent_at timestamptz,
  alert_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.orders
  add column if not exists taxable_total numeric not null default 0,
  add column if not exists shipping_fee numeric not null default 0,
  add column if not exists cod_fee numeric not null default 0,
  add column if not exists tax_total numeric not null default 0,
  add column if not exists cgst numeric not null default 0,
  add column if not exists sgst numeric not null default 0,
  add column if not exists igst numeric not null default 0,
  add column if not exists gst_applied boolean not null default false,
  add column if not exists prices_include_gst boolean not null default true,
  add column if not exists place_of_supply text,
  add column if not exists razorpay_order_id text,
  add column if not exists razorpay_payment_id text,
  add column if not exists paid_at timestamptz,
  add column if not exists payment_error text not null default '',
  add column if not exists refunded_amount numeric(12,2) not null default 0,
  add column if not exists payment_reconciled_at timestamptz,
  add column if not exists payment_provider text,
  add column if not exists payment_currency text not null default 'INR',
  add column if not exists payment_issue text not null default '',
  add column if not exists provider_order_id text,
  add column if not exists provider_payment_id text,
  add column if not exists utr_reference text,
  add column if not exists tracking_token text default encode(gen_random_bytes(16), 'hex'),
  add column if not exists invoice_number text,
  add column if not exists invoiced_at timestamptz,
  add column if not exists courier text,
  add column if not exists tracking_number text,
  add column if not exists tracking_url text,
  add column if not exists confirmed_at timestamptz,
  add column if not exists shipped_at timestamptz,
  add column if not exists delivered_at timestamptz;

alter table public.orders drop constraint if exists orders_payment_method_check;
alter table public.orders add constraint orders_payment_method_check
  check (payment_method in ('cod', 'upi', 'bank_transfer', 'custom', 'international', 'paypal')) not valid;
alter table public.orders drop constraint if exists orders_payment_status_check;
alter table public.orders add constraint orders_payment_status_check
  check (payment_status in ('pending', 'paid', 'failed', 'refunded')) not valid;
alter table public.orders drop constraint if exists orders_payment_provider_check;
alter table public.orders add constraint orders_payment_provider_check
  check (payment_provider is null or payment_provider in ('razorpay', 'cashfree', 'phonepe', 'paytm', 'paypal')) not valid;

create unique index if not exists orders_owner_checkout_key on public.orders (owner_id, checkout_key);
create unique index if not exists orders_owner_number_key on public.orders (owner_id, order_number);
create index if not exists orders_razorpay_order_idx on public.orders (razorpay_order_id) where razorpay_order_id is not null;
create unique index if not exists orders_tracking_token_unique on public.orders (tracking_token) where tracking_token is not null;
create unique index if not exists orders_owner_utr_unique on public.orders (owner_id, lower(btrim(utr_reference)))
  where utr_reference is not null and btrim(utr_reference) <> '' and status <> 'cancelled';
create index if not exists orders_owner_created_idx on public.orders (owner_id, created_at desc);
create index if not exists orders_owner_status_idx on public.orders (owner_id, status, created_at desc);
create index if not exists orders_created_status_idx on public.orders (created_at desc, status);
create index if not exists orders_owner_payment_status_idx on public.orders (owner_id, payment_status, created_at desc);

alter table public.orders enable row level security;
drop policy if exists "own orders" on public.orders;
drop policy if exists "own orders read" on public.orders;
create policy "own orders read" on public.orders for select to authenticated using (auth.uid() = owner_id);
grant select on public.orders to authenticated;
grant all on public.orders to service_role;

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  owner_id uuid not null,
  product_id uuid references public.products(id) on delete set null,
  title text not null,
  unit_price numeric(12,2) not null,
  quantity integer not null,
  line_total numeric(12,2) not null,
  hsn_code text,
  gst_rate numeric,
  taxable_value numeric not null default 0,
  tax_amount numeric not null default 0,
  created_at timestamptz not null default now()
);
alter table public.order_items
  add column if not exists hsn_code text,
  add column if not exists gst_rate numeric,
  add column if not exists taxable_value numeric not null default 0,
  add column if not exists tax_amount numeric not null default 0;
create index if not exists order_items_order_idx on public.order_items (order_id);
create index if not exists order_items_product_idx on public.order_items (product_id);
create index if not exists order_items_owner_idx on public.order_items (owner_id);
alter table public.order_items enable row level security;
drop policy if exists "own order items read" on public.order_items;
create policy "own order items read" on public.order_items for select to authenticated using (owner_id = auth.uid());
grant select on public.order_items to authenticated;
grant all on public.order_items to service_role;

create table if not exists public.order_refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null default 'razorpay',
  gateway_order_id text,
  razorpay_refund_id text,
  razorpay_payment_id text,
  amount numeric(12,2) not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending', 'processed', 'failed')),
  reason text not null default '',
  idempotency_key text unique,
  source text not null default 'dashboard',
  error text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.order_refunds
  add column if not exists provider text not null default 'razorpay',
  add column if not exists gateway_order_id text;
alter table public.order_refunds drop constraint if exists order_refunds_provider_check;
alter table public.order_refunds add constraint order_refunds_provider_check
  check (provider in ('razorpay', 'cashfree', 'phonepe', 'paytm', 'paypal', 'cod')) not valid;
alter table public.order_refunds enable row level security;
drop policy if exists "Merchants read own order_refunds" on public.order_refunds;
create policy "Merchants read own order_refunds" on public.order_refunds for select to authenticated using (auth.uid() = owner_id);
grant select on public.order_refunds to authenticated;
grant all on public.order_refunds to service_role;

create table if not exists public.webhook_events (
  event_id text primary key,
  event text not null default '',
  received_at timestamptz not null default now()
);
alter table public.webhook_events enable row level security;
revoke all on public.webhook_events from anon, authenticated;
grant all on public.webhook_events to service_role;

create table if not exists public.payment_logs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  subscription_id text,
  provider text not null default 'system',
  event_type text not null,
  status text not null default 'info',
  gateway_order_id text,
  gateway_payment_id text,
  gateway_refund_id text,
  amount numeric(12,2),
  currency text,
  message text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists payment_logs_owner_created_idx on public.payment_logs (owner_id, created_at desc);
create index if not exists payment_logs_order_idx on public.payment_logs (order_id, created_at desc) where order_id is not null;
create or replace function public.prevent_payment_logs_mutation()
returns trigger
language plpgsql
as $fn$
begin
  raise exception 'IMMUTABLE: payment_logs is strictly append-only.';
end
$fn$;
drop trigger if exists payment_logs_no_update on public.payment_logs;
create trigger payment_logs_no_update
  before update on public.payment_logs
  for each row execute function public.prevent_payment_logs_mutation();
drop trigger if exists payment_logs_no_delete on public.payment_logs;
create trigger payment_logs_no_delete
  before delete on public.payment_logs
  for each row execute function public.prevent_payment_logs_mutation();
alter table public.payment_logs enable row level security;
revoke all on public.payment_logs from public, anon, authenticated;
grant select on public.payment_logs to authenticated;
grant insert, select on public.payment_logs to service_role;
drop policy if exists "merchants read own payment logs" on public.payment_logs;
create policy "merchants read own payment logs" on public.payment_logs for select to authenticated using (auth.uid() = owner_id);

-- 7. Operations Tables: Notifications, Outbox, Audit Log, Store Events, Counters, Rate Limits, Coupons, Admin
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null default '',
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_owner_created_idx on public.notifications (owner_id, created_at desc);
grant select, update, delete on public.notifications to authenticated;
grant all on public.notifications to service_role;
alter table public.notifications enable row level security;
drop policy if exists "own notifications read" on public.notifications;
create policy "own notifications read" on public.notifications for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "own notifications mark read" on public.notifications;
create policy "own notifications mark read" on public.notifications for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
drop policy if exists "own notifications clear" on public.notifications;
create policy "own notifications clear" on public.notifications for delete to authenticated using (auth.uid() = owner_id);

create table if not exists public.notification_preferences (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  new_order_in_app boolean not null default true,
  low_stock_in_app boolean not null default true,
  low_stock_email boolean not null default false,
  low_stock_threshold integer not null default 5,
  daily_summary_email boolean not null default false,
  customer_email_updates boolean not null default true,
  customer_whatsapp_updates boolean not null default false,
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.notification_preferences to authenticated;
grant all on public.notification_preferences to service_role;
alter table public.notification_preferences enable row level security;
drop policy if exists "own prefs read" on public.notification_preferences;
create policy "own prefs read" on public.notification_preferences for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "own prefs create" on public.notification_preferences;
create policy "own prefs create" on public.notification_preferences for insert to authenticated with check (auth.uid() = owner_id);
drop policy if exists "own prefs change" on public.notification_preferences;
create policy "own prefs change" on public.notification_preferences for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create table if not exists public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  channel text not null check (channel in ('email', 'whatsapp')),
  kind text not null,
  recipient text,
  subject text not null default '',
  body text not null default '',
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued',
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  sent_at timestamptz,
  dedupe_key text,
  created_at timestamptz not null default now(),
  unique (owner_id, dedupe_key)
);
grant select on public.notification_outbox to authenticated;
grant all on public.notification_outbox to service_role;
alter table public.notification_outbox enable row level security;
drop policy if exists "own deliveries read" on public.notification_outbox;
create policy "own deliveries read" on public.notification_outbox for select to authenticated using (auth.uid() = owner_id);

create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  action text not null,
  entity text,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  actor uuid,
  created_at timestamptz not null default now()
);
create index if not exists audit_log_owner_created_idx on public.audit_log (owner_id, created_at desc);
grant select, insert on public.audit_log to authenticated;
grant all on public.audit_log to service_role;
alter table public.audit_log enable row level security;
drop policy if exists "own activity read" on public.audit_log;
create policy "own activity read" on public.audit_log for select to authenticated using (auth.uid() = owner_id);
drop policy if exists "own activity insert" on public.audit_log;
create policy "own activity insert" on public.audit_log for insert to authenticated with check (auth.uid() = owner_id);

create table if not exists public.store_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  visitor text not null,
  event text not null,
  source text not null default 'direct',
  path text,
  product uuid,
  day date not null default (((now() at time zone 'utc') + interval '5 hours 30 minutes')::date),
  created_at timestamptz not null default now()
);
create index if not exists store_events_owner_day_idx on public.store_events (owner_id, day);
grant select on public.store_events to authenticated;
grant all on public.store_events to service_role;
alter table public.store_events enable row level security;
drop policy if exists "own events read" on public.store_events;
create policy "own events read" on public.store_events for select to authenticated using (auth.uid() = owner_id);

create table if not exists public.invoice_counters (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  prefix text not null,
  fy text not null,
  next_value bigint not null default 1 check (next_value > 0),
  primary key (owner_id, prefix, fy)
);
grant all on public.invoice_counters to service_role;
alter table public.invoice_counters enable row level security;

create table if not exists public.rate_limits (
  bucket text not null,
  subject text not null,
  window_key bigint not null,
  hits integer not null default 1 check (hits > 0),
  first_at timestamptz not null default now(),
  primary key (bucket, subject, window_key)
);
grant all on public.rate_limits to service_role;
alter table public.rate_limits enable row level security;

create table if not exists public.platform_admin_security (
  id text primary key default 'default',
  pin_hash text not null,
  pin_salt text not null,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
revoke all on public.platform_admin_security from public, anon, authenticated;
grant all on public.platform_admin_security to service_role;
alter table public.platform_admin_security enable row level security;

create table if not exists public.subscription_coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  discount_type text not null check (discount_type in ('free_plan', 'percent', 'fixed')),
  discount_value numeric(12,2) not null default 100 check (discount_value >= 0),
  plan_id text check (plan_id is null or plan_id in ('starter', 'growth', 'pro', 'enterprise')),
  billing_interval text check (billing_interval is null or billing_interval in ('monthly', 'yearly')),
  duration_days integer not null default 30 check (duration_days between 1 and 3650),
  is_single_use boolean not null default true,
  max_uses integer not null default 1 check (max_uses >= 1),
  used_count integer not null default 0 check (used_count >= 0),
  is_active boolean not null default true,
  expires_at timestamptz,
  note text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists subscription_coupons_code_upper_key on public.subscription_coupons (upper(btrim(code)));
revoke all on public.subscription_coupons from public, anon, authenticated;
grant all on public.subscription_coupons to service_role;
alter table public.subscription_coupons enable row level security;

create table if not exists public.subscription_coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.subscription_coupons(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  plan_id text not null,
  billing_interval text not null check (billing_interval in ('monthly', 'yearly')),
  original_amount_paise integer not null check (original_amount_paise >= 0),
  discount_amount_paise integer not null check (discount_amount_paise >= 0),
  final_amount_paise integer not null check (final_amount_paise >= 0),
  redeemed_at timestamptz not null default now()
);
create unique index if not exists subscription_coupon_redemptions_single_owner_key on public.subscription_coupon_redemptions (coupon_id, owner_id);
grant select on public.subscription_coupon_redemptions to authenticated;
grant all on public.subscription_coupon_redemptions to service_role;
alter table public.subscription_coupon_redemptions enable row level security;
drop policy if exists "own coupon redemptions" on public.subscription_coupon_redemptions;
create policy "own coupon redemptions" on public.subscription_coupon_redemptions for select to authenticated using (auth.uid() = owner_id);

create or replace function public.redeem_subscription_coupon(
  _code text,
  _owner_id uuid,
  _plan_id text default null,
  _interval text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_coupon public.subscription_coupons;
  v_plan public.plans;
  v_target_plan text;
  v_target_interval text;
  v_orig integer;
  v_discount integer;
  v_final integer;
  v_period_end timestamptz;
  v_redemption_id uuid;
begin
  if _owner_id is null then
    raise exception 'AUTH_REQUIRED: Sign in required.';
  end if;

  select * into v_coupon
  from public.subscription_coupons
  where upper(btrim(code)) = upper(btrim(_code))
  for update;

  if not found then
    raise exception 'COUPON_NOT_FOUND: This coupon code does not exist.';
  end if;

  if v_coupon.used_count >= v_coupon.max_uses or (v_coupon.is_single_use and v_coupon.used_count >= 1) then
    raise exception 'COUPON_USED: This coupon has reached its maximum redemption limit.';
  end if;

  if v_coupon.expires_at is not null and v_coupon.expires_at <= now() then
    raise exception 'COUPON_EXPIRED: This coupon has expired.';
  end if;

  if not v_coupon.is_active then
    raise exception 'COUPON_INACTIVE: This coupon has been deactivated.';
  end if;

  if exists (
    select 1 from public.subscription_coupon_redemptions r
    where r.coupon_id = v_coupon.id and r.owner_id = _owner_id
  ) then
    raise exception 'COUPON_ALREADY_REDEEMED: You have already redeemed this coupon on your store.';
  end if;

  v_target_plan := coalesce(nullif(lower(btrim(coalesce(v_coupon.plan_id, ''))), ''), nullif(lower(btrim(coalesce(_plan_id, ''))), ''), 'growth');
  v_target_interval := coalesce(nullif(lower(btrim(coalesce(v_coupon.billing_interval, ''))), ''), nullif(lower(btrim(coalesce(_interval, ''))), ''), 'monthly');

  if v_target_interval not in ('monthly', 'yearly') then
    raise exception 'INVALID_INTERVAL: Billing interval must be monthly or yearly.';
  end if;

  if _plan_id is not null and btrim(_plan_id) <> '' and v_coupon.plan_id is not null and v_coupon.plan_id <> lower(btrim(_plan_id)) then
    raise exception 'COUPON_PLAN_MISMATCH: This coupon is valid only for the % plan.', v_coupon.plan_id;
  end if;

  if _interval is not null and btrim(_interval) <> '' and v_coupon.billing_interval is not null and v_coupon.billing_interval <> lower(btrim(_interval)) then
    raise exception 'COUPON_INTERVAL_MISMATCH: This coupon is valid only for % billing.', v_coupon.billing_interval;
  end if;

  select * into v_plan from public.plans where id = v_target_plan;
  if not found or v_target_plan = 'free' then
    raise exception 'INVALID_PLAN: Choose a valid paid plan.';
  end if;

  v_orig := case when v_target_interval = 'yearly' then v_plan.price_yearly else v_plan.price_monthly end;

  if v_coupon.discount_type = 'free_plan' then
    v_discount := v_orig;
  elsif v_coupon.discount_type = 'percent' then
    v_discount := least(v_orig, round((v_orig::numeric * least(100, v_coupon.discount_value)) / 100.0)::integer);
  else
    v_discount := least(v_orig, round(v_coupon.discount_value * 100.0)::integer);
  end if;

  v_final := greatest(0, v_orig - v_discount);

  update public.subscription_coupons
  set used_count = used_count + 1,
      is_active = case when is_single_use or (used_count + 1 >= max_uses) then false else is_active end,
      updated_at = now()
  where id = v_coupon.id;

  insert into public.subscription_coupon_redemptions (
    coupon_id, owner_id, plan_id, billing_interval,
    original_amount_paise, discount_amount_paise, final_amount_paise
  )
  values (
    v_coupon.id, _owner_id, v_target_plan, v_target_interval,
    v_orig, v_discount, v_final
  )
  returning id into v_redemption_id;

  if v_final = 0 then
    v_period_end := now() + make_interval(days => greatest(1, v_coupon.duration_days));
    insert into public.subscriptions (
      owner_id, plan_id, billing_interval, status,
      current_period_start, current_period_end, cancel_at_period_end,
      pending_plan_id, last_payment_error, updated_at
    )
    values (
      _owner_id, v_target_plan, v_target_interval, 'active',
      now(), v_period_end, false,
      null, null, now()
    )
    on conflict (owner_id) do update set
      plan_id = excluded.plan_id,
      billing_interval = excluded.billing_interval,
      status = 'active',
      current_period_start = excluded.current_period_start,
      current_period_end = excluded.current_period_end,
      cancel_at_period_end = false,
      pending_plan_id = null,
      last_payment_error = null,
      updated_at = now();

    insert into public.invoices (owner_id, plan_id, amount, currency, status, paid_at)
    values (_owner_id, v_target_plan, 0, 'INR', 'paid', now());
  end if;

  insert into public.audit_log (owner_id, action, entity, entity_id, details, actor)
  values (
    _owner_id,
    'coupon.redeemed',
    'subscription_coupon',
    v_coupon.id,
    jsonb_build_object(
      'code', upper(btrim(v_coupon.code)),
      'plan_id', v_target_plan,
      'interval', v_target_interval,
      'duration_days', v_coupon.duration_days,
      'original_paise', v_orig,
      'discount_paise', v_discount,
      'final_paise', v_final
    ),
    _owner_id
  );

  return jsonb_build_object(
    'redemption_id', v_redemption_id,
    'coupon_id', v_coupon.id,
    'code', upper(btrim(v_coupon.code)),
    'plan_id', v_target_plan,
    'interval', v_target_interval,
    'duration_days', v_coupon.duration_days,
    'original_amount_paise', v_orig,
    'discount_amount_paise', v_discount,
    'final_amount_paise', v_final,
    'activated_immediately', (v_final = 0),
    'period_end', v_period_end
  );
end
$fn$;

revoke all on function public.redeem_subscription_coupon(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.redeem_subscription_coupon(text, uuid, text, text) to service_role;

-- 8. Storage Bucket & Policies for Product & Designer Photos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', false, 5242880, array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do nothing;

drop policy if exists "product images owner inserts own folder" on storage.objects;
create policy "product images owner inserts own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "product images owner reads own folder" on storage.objects;
create policy "product images owner reads own folder" on storage.objects for select to authenticated
  using (bucket_id = 'product-images' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "product images owner updates own folder" on storage.objects;
create policy "product images owner updates own folder" on storage.objects for update to authenticated
  using (bucket_id = 'product-images' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "product images owner deletes own folder" on storage.objects;
create policy "product images owner deletes own folder" on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and (storage.foldername(name))[1] = auth.uid()::text);

-- 9. Core Storefront, Usage & Rate-Limit RPCs
create or replace function public.effective_plan_id(_uid uuid)
returns text language sql stable security definer set search_path = public as $fn$
  select coalesce((
    select case
      when s.status = 'trialing' and s.trial_ends_at > now() then s.plan_id
      when s.status in ('active','cancelled') and s.current_period_end > now() then s.plan_id
      when s.status = 'past_due' and s.current_period_end + interval '7 days' > now() then s.plan_id
      else 'free' end
    from public.subscriptions s where s.owner_id = _uid), 'free')
$fn$;
revoke all on function public.effective_plan_id(uuid) from public, anon, authenticated;
grant execute on function public.effective_plan_id(uuid) to service_role;

create or replace function public.usage_summary(_uid uuid)
returns jsonb language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object(
    'products', (select count(*) from products where owner_id = _uid),
    'orders_month', (select count(*) from orders where owner_id = _uid and created_at >= date_trunc('month', now())),
    'storage_bytes', (select coalesce(sum(image_size),0) from products where owner_id = _uid),
    'ai_month', (select count(*) from ai_requests where owner_id = _uid and status = 'success' and created_at >= date_trunc('month', now()))
  )
$fn$;
revoke all on function public.usage_summary(uuid) from public, anon, authenticated;
grant execute on function public.usage_summary(uuid) to service_role;

create or replace function public.my_usage()
returns jsonb language sql stable security definer set search_path = public as $fn$
  select public.usage_summary(auth.uid()) || jsonb_build_object('plan_id', public.effective_plan_id(auth.uid()))
$fn$;
revoke all on function public.my_usage() from public, anon;
grant execute on function public.my_usage() to authenticated, service_role;

create or replace function public.hit_rate_limit(_bucket text, _subject text)
returns boolean language plpgsql security definer set search_path = public as $fn$
declare
  v_window_sec integer := case _bucket when 'track' then 60 when 'ai' then 300 else 600 end;
  v_window bigint := floor(extract(epoch from now()) / v_window_sec)::bigint;
  v_hits integer;
  v_allowed integer := case _bucket
    when 'checkout' then 15
    when 'track' then 120
    when 'storefront' then 40
    when 'login' then 12
    when 'coupon' then 15
    when 'ai' then 40
    else 30
  end;
begin
  insert into rate_limits (bucket, subject, window_key, hits)
  values (coalesce(_bucket, 'default'), left(coalesce(_subject, ''), 200), v_window, 1)
  on conflict (bucket, subject, window_key) do update set hits = rate_limits.hits + 1
  returning hits into v_hits;
  return v_hits <= v_allowed;
end $fn$;
revoke all on function public.hit_rate_limit(text, text) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, text) to service_role;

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
        'cod_min_order', c.cod_min_order,
        'cod_max_order', c.cod_max_order,
        'cod_pincodes', coalesce(c.cod_pincodes, array[]::text[]),
        'bank_transfer_enabled', coalesce(c.bank_transfer_enabled, false),
        'bank_transfer_instructions', coalesce(c.bank_transfer_instructions, ''),
        'custom_method_enabled', coalesce(c.custom_method_enabled, false),
        'custom_method_name', coalesce(c.custom_method_name, ''),
        'custom_method_instructions', coalesce(c.custom_method_instructions, ''),
        'custom_method_qr_url', coalesce(c.custom_method_qr_url, ''),
        'payment_capture_method', coalesce(c.payment_capture_method, 'automatic'),
        'payment_currency', coalesce(c.payment_currency, 'INR'),
        'payment_timeout_minutes', coalesce(c.payment_timeout_minutes, 30),
        'refund_policy', coalesce(c.refund_policy, ''),
        'regions', c.regions
      ), '{}'::jsonb),
    'products', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', x.id,
               'title', x.title,
               'description', x.description,
               'price', x.price,
               'compare_at_price', x.compare_at_price,
               'category', x.category,
               'image_path', x.image_path,
               'gst_rate', x.gst_rate,
               'is_featured', coalesce(x.is_featured, false),
               'sort_order', coalesce(x.sort_order, 0),
               'is_sample', coalesce(x.is_sample, false),
               'available', least(greatest(x.stock, 0), 99)
             ) order by coalesce(x.is_featured, false) desc, coalesce(x.sort_order, 0) asc, x.title asc)
      from public.products x
      where x.owner_id = p.id
        and coalesce(x.is_active, true) = true
    ), '[]'::jsonb)
  )
  from public.profiles p
  left join public.store_themes t on t.owner_id = p.id
  left join public.store_commerce_settings c on c.owner_id = p.id
  where lower(btrim(p.store_slug)) = lower(btrim(_slug))
$fn$;
revoke all on function public.storefront(text) from public;
grant execute on function public.storefront(text) to anon, authenticated, service_role;

-- 10. Payment & Order Notification / Checkout / Gateway Hardening RPCs (0029 + 0030)
create or replace function public.raise_new_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_np notification_preferences;
  v_profile profiles;
begin
  if tg_op = 'INSERT' and new.payment_method in ('upi', 'bank_transfer', 'custom', 'international', 'paypal') and new.payment_status <> 'paid' then
    return null;
  end if;
  if tg_op = 'UPDATE' and not (old.payment_status <> 'paid' and new.payment_status = 'paid') then
    return null;
  end if;

  begin
    select * into v_np from notification_preferences where owner_id = new.owner_id;
    select * into v_profile from profiles where id = new.owner_id;

    if coalesce(v_np.new_order_in_app, true) then
      insert into notifications (owner_id, kind, title, body, link)
      values (new.owner_id, 'new_order',
              'New order #' || new.order_number,
              new.customer_name || ' ordered ' || coalesce(new.quantity, 1)
                || ' item(s) for ' || coalesce(new.total, 0) || '.',
              '/orders');
    end if;
  exception when others then
    raise warning 'new order in-app notification failed: %', sqlerrm;
  end;

  begin
    insert into notification_outbox (owner_id, channel, kind, subject, body, payload, dedupe_key)
    values (new.owner_id, 'email', 'new_order',
            'New order #' || new.order_number,
            'A new order has arrived at ' || coalesce(v_profile.store_name, 'your store') || '.',
            jsonb_build_object('order_id', new.id, 'order_number', new.order_number,
                               'store', coalesce(v_profile.store_name, '')),
            new.id || ':new_order')
    on conflict (owner_id, dedupe_key) do nothing;
  exception when others then
    raise warning 'new order email queue failed for order %: %', new.id, sqlerrm;
  end;

  return null;
end
$fn$;

drop trigger if exists orders_new_order on public.orders;
create trigger orders_new_order
  after insert on public.orders
  for each row execute function public.raise_new_order();

drop trigger if exists orders_new_order_paid on public.orders;
create trigger orders_new_order_paid
  after update of payment_status on public.orders
  for each row execute function public.raise_new_order();

drop function if exists public.place_order(text, uuid, jsonb, jsonb, text);
drop function if exists public.place_order(text, uuid, jsonb, jsonb, text, text);
create or replace function public.place_order(
  _slug text,
  _checkout_key uuid,
  _customer jsonb,
  _items jsonb,
  _notes text default '',
  _payment_method text default 'cod',
  _utr_reference text default ''
) returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_owner uuid;
  v_cs store_commerce_settings;
  v_pm text;
  v_utr text;
  v_name text;
  v_phone text;
  v_email text;
  v_line1 text;
  v_city text;
  v_state text;
  v_pin text;
  v_gst boolean;
  v_incl boolean;
  v_def numeric;
  v_goods numeric := 0;
  v_taxable numeric := 0;
  v_tax numeric := 0;
  v_cgst numeric := 0;
  v_sgst numeric := 0;
  v_igst numeric := 0;
  v_shipping numeric;
  v_cod_fee numeric := 0;
  v_total numeric;
  v_region jsonb;
  v_deliverable boolean := true;
  v_cod boolean;
  v_blocked boolean := false;
  v_qty integer;
  v_pid uuid;
  v_prod products;
  v_line numeric;
  v_rate numeric;
  v_lt numeric;
  v_tx numeric;
  v_cust uuid;
  v_order uuid;
  v_num integer;
  v_dup jsonb;
  v_units integer := 0;
  v_token text;
begin
  select id into v_owner from profiles where store_slug = lower(btrim(_slug));
  if v_owner is null then raise exception 'INVALID: Unknown store.'; end if;
  if _checkout_key is null then raise exception 'INVALID: Missing checkout reference.'; end if;

  v_pm := lower(btrim(coalesce(_payment_method, 'cod')));
  if v_pm not in ('cod', 'upi', 'bank_transfer', 'custom', 'international', 'paypal') then
    raise exception 'INVALID: Unsupported payment method.';
  end if;

  v_utr := upper(btrim(coalesce(_utr_reference, '')));
  if v_utr <> '' and length(v_utr) < 6 then
    raise exception 'INVALID: Enter a valid transaction reference / UTR (at least 6 characters).';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_owner::text));

  select jsonb_build_object(
           'order_id', o.id,
           'order_number', o.order_number,
           'total', o.total,
           'payment_method', o.payment_method,
           'payment_status', o.payment_status,
           'razorpay_order_id', o.razorpay_order_id,
           'tracking_token', o.tracking_token,
           'duplicate', true
         )
    into v_dup
  from orders o where o.owner_id = v_owner and o.checkout_key = _checkout_key;
  if v_dup is not null then return v_dup; end if;

  if v_utr <> '' then
    if exists (
      select 1 from orders o
      where o.owner_id = v_owner
        and lower(btrim(o.utr_reference)) = lower(v_utr)
        and o.status <> 'cancelled'
    ) then
      raise exception 'UTR_DUPLICATE: This UTR / transaction reference has already been used for another order.';
    end if;
  end if;

  if jsonb_typeof(_items) <> 'array' or jsonb_typeof(_customer) <> 'object' then
    raise exception 'INVALID: The order details are not in the right shape.';
  end if;
  if (select count(*) from jsonb_array_elements(_items)) < 1 then raise exception 'INVALID: Your cart is empty.'; end if;
  if (select count(distinct e->>'product_id') from jsonb_array_elements(_items) e)
     <> (select count(*) from jsonb_array_elements(_items)) then
    raise exception 'INVALID: Your cart contains a duplicate item.';
  end if;

  v_name := btrim(coalesce(_customer->>'name', ''));
  v_phone := regexp_replace(coalesce(_customer->>'phone', ''), '[^0-9]', '', 'g');
  if length(v_phone) = 12 and v_phone like '91%' then v_phone := right(v_phone, 10); end if;
  v_email := lower(btrim(coalesce(_customer->>'email', '')));
  v_line1 := btrim(coalesce(_customer->>'line1', ''));
  v_city := btrim(coalesce(_customer->>'city', ''));
  v_state := btrim(coalesce(_customer->>'state', ''));
  v_pin := btrim(coalesce(_customer->>'pincode', ''));

  if length(v_name) < 2 or length(v_name) > 100 then raise exception 'INVALID: Enter your full name.'; end if;
  if v_phone !~ '^[6-9][0-9]{9}$' then raise exception 'INVALID: Enter a valid 10-digit mobile number.'; end if;
  if v_email <> '' and (length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then
    raise exception 'INVALID: Enter a valid email address.';
  end if;
  if length(v_line1) < 2 or length(v_line1) > 200 then raise exception 'INVALID: Enter your delivery address.'; end if;
  if length(v_city) < 2 then raise exception 'INVALID: Enter your city.'; end if;
  if length(v_state) < 2 then raise exception 'INVALID: Enter your state.'; end if;
  if v_pin !~ '^[1-9][0-9]{5}$' then raise exception 'INVALID: Enter a valid 6-digit PIN code.'; end if;
  if length(btrim(coalesce(_notes, ''))) > 500 then raise exception 'INVALID: Your note is too long.'; end if;

  select * into v_cs from store_commerce_settings where owner_id = v_owner;
  v_gst := coalesce(v_cs.gst_enabled, false);
  v_incl := coalesce(v_cs.prices_include_gst, true);
  v_def := coalesce(v_cs.default_gst_rate, 18);

  select e into v_region
  from jsonb_array_elements(coalesce(v_cs.regions, '[]'::jsonb)) e
  where lower(btrim(coalesce(e->>'state', ''))) = lower(v_state);
  if v_region is not null then
    v_deliverable := coalesce((v_region->>'deliver')::boolean, true);
  end if;
  if not v_deliverable then raise exception 'UNSERVICEABLE: This store does not deliver to your area yet.'; end if;

  for v_pid, v_qty in
    select (e->>'product_id')::uuid, coalesce((e->>'quantity')::int, 0) from jsonb_array_elements(_items) e
  loop
    if v_qty < 1 or v_qty > 99 then raise exception 'INVALID: Each item quantity must be between 1 and 99.'; end if;
    select * into v_prod from products where id = v_pid and owner_id = v_owner and coalesce(is_active, true) = true for update;
    if not found then raise exception 'INVALID: One of the items is no longer available.'; end if;
    if v_prod.stock < v_qty then
      raise exception 'OUT_OF_STOCK: Only % left of %.', v_prod.stock, v_prod.title;
    end if;
    v_line := round(v_prod.price * v_qty, 2);
    v_rate := case when v_gst then coalesce(v_prod.gst_rate, v_def) else 0 end;
    if v_gst and v_incl then
      v_lt := round(v_line / (1 + v_rate / 100), 2);
      v_tx := round(v_line - v_lt, 2);
    elsif v_gst then
      v_lt := v_line;
      v_tx := round(v_line * v_rate / 100, 2);
    else
      v_lt := v_line; v_tx := 0;
    end if;
    v_goods := v_goods + v_line;
    v_taxable := v_taxable + v_lt;
    v_tax := v_tax + v_tx;
    v_units := v_units + v_qty;
  end loop;

  v_goods := round(v_goods, 2);
  v_taxable := round(v_taxable, 2);
  v_tax := round(v_tax, 2);

  v_shipping := case
    when v_region is not null and v_region ? 'rate' and (v_region->>'rate') is not null
      then (v_region->>'rate')::numeric
    else coalesce(v_cs.shipping_flat_rate, 0)
  end;
  if v_cs.free_shipping_above is not null and v_goods >= v_cs.free_shipping_above then v_shipping := 0; end if;
  v_shipping := round(v_shipping, 2);

  if v_pm = 'cod' then
    v_cod_fee := coalesce(v_cs.cod_fee, 0);
    v_cod := coalesce(v_cs.cod_enabled, true)
      and coalesce((v_region->>'cod')::boolean, true)
      and (v_cs.cod_min_order is null or v_goods + v_shipping >= v_cs.cod_min_order)
      and (v_cs.cod_max_order is null or v_goods + v_shipping <= v_cs.cod_max_order)
      and (coalesce(array_length(v_cs.cod_pincodes, 1), 0) = 0 or v_pin = any(v_cs.cod_pincodes));
    if v_cod then
      select cod_blocked into v_blocked from customers where owner_id = v_owner and phone = v_phone;
      if coalesce(v_blocked, false) then v_cod := false; end if;
    end if;
    if not v_cod then raise exception 'COD_UNAVAILABLE: Cash on delivery is not available for this order or pincode.'; end if;
  elsif v_pm = 'upi' then
    if not coalesce(v_cs.online_upi_enabled, true) then
      raise exception 'UPI_UNAVAILABLE: Online UPI payments are not enabled for this store.';
    end if;
    v_cod_fee := 0;
  elsif v_pm = 'bank_transfer' then
    if not coalesce(v_cs.bank_transfer_enabled, false) then
      raise exception 'BANK_UNAVAILABLE: Bank transfer is not enabled for this store.';
    end if;
    v_cod_fee := 0;
  elsif v_pm = 'custom' then
    if not coalesce(v_cs.custom_method_enabled, false) or btrim(coalesce(v_cs.custom_method_name, '')) = '' then
      raise exception 'CUSTOM_UNAVAILABLE: This manual payment method is not enabled for this store.';
    end if;
    v_cod_fee := 0;
  elsif v_pm = 'international' then
    if not coalesce(v_cs.international_payments_enabled, false) then
      raise exception 'INTL_UNAVAILABLE: International payments are not enabled for this store.';
    end if;
    v_cod_fee := 0;
  elsif v_pm = 'paypal' then
    if not coalesce(v_cs.paypal_enabled, false) then
      raise exception 'PAYPAL_UNAVAILABLE: PayPal checkout is not enabled for this store.';
    end if;
    v_cod_fee := 0;
  end if;

  if v_gst then
    if coalesce(v_cs.business_state, '') <> '' and lower(btrim(v_cs.business_state)) = lower(v_state) then
      v_cgst := round(v_tax / 2, 2);
      v_sgst := round(v_tax - v_cgst, 2);
    else
      v_igst := v_tax;
    end if;
  end if;

  v_total := round(v_goods + (case when v_gst and not v_incl then v_tax else 0 end) + v_shipping + v_cod_fee, 2);

  insert into customers (owner_id, name, phone, email, address, tags, notes, order_count, total_spent, first_order_at, last_order_at)
  values (v_owner, v_name, v_phone, nullif(v_email, ''),
          jsonb_build_object('line1', v_line1, 'line2', coalesce(_customer->>'line2', ''), 'city', v_city, 'state', v_state, 'pincode', v_pin),
          '{}', '',
          case when v_pm = 'cod' then 1 else 0 end,
          case when v_pm = 'cod' then v_total else 0 end,
          case when v_pm = 'cod' then now() else null end,
          case when v_pm = 'cod' then now() else null end)
  on conflict (owner_id, phone) do update
    set name = case when customers.erased_at is not null then excluded.name else customers.name end,
        email = case when customers.erased_at is not null then excluded.email else coalesce(customers.email, nullif(excluded.email, '')) end,
        address = case when customers.erased_at is not null then excluded.address else customers.address end,
        order_count = customers.order_count + (case when v_pm = 'cod' then 1 else 0 end),
        total_spent = customers.total_spent + (case when v_pm = 'cod' then v_total else 0 end),
        last_order_at = case when v_pm = 'cod' then now() else customers.last_order_at end,
        first_order_at = case when v_pm = 'cod' then coalesce(customers.first_order_at, now()) else customers.first_order_at end,
        updated_at = now()
  returning id into v_cust;

  v_num := coalesce((select max(order_number) from orders where owner_id = v_owner), 1000) + 1;
  v_token := encode(gen_random_bytes(16), 'hex');

  insert into orders (owner_id, order_number, customer_id, customer_name, customer_phone, customer_email,
                      shipping_address, notes, subtotal, taxable_total, tax_total, cgst, sgst, igst,
                      gst_applied, prices_include_gst, shipping_fee, cod_fee, total, quantity,
                      status, payment_method, payment_status, source, checkout_key, utr_reference, tracking_token)
  values (v_owner, v_num, v_cust, v_name, v_phone, nullif(v_email, ''),
          jsonb_build_object('line1', v_line1, 'line2', coalesce(_customer->>'line2', ''), 'city', v_city, 'state', v_state, 'pincode', v_pin),
          btrim(coalesce(_notes, '')), v_goods, v_taxable, v_tax, v_cgst, v_sgst, v_igst,
          v_gst, v_incl, v_shipping, v_cod_fee, v_total, v_units,
          'pending', v_pm, 'pending', 'direct', _checkout_key, nullif(v_utr, ''), v_token)
  returning id into v_order;

  for v_pid, v_qty in
    select (e->>'product_id')::uuid, coalesce((e->>'quantity')::int, 0) from jsonb_array_elements(_items) e
  loop
    select * into v_prod from products where id = v_pid and owner_id = v_owner;
    update products set stock = stock - v_qty, updated_at = now() where id = v_pid and owner_id = v_owner;

    v_line := round(v_prod.price * v_qty, 2);
    v_rate := case when v_gst then coalesce(v_prod.gst_rate, v_def) else 0 end;
    if v_gst and v_incl then
      v_lt := round(v_line / (1 + v_rate / 100), 2);
      v_tx := round(v_line - v_lt, 2);
    elsif v_gst then
      v_lt := v_line;
      v_tx := round(v_line * v_rate / 100, 2);
    else
      v_lt := v_line; v_tx := 0;
    end if;

    insert into order_items (order_id, owner_id, product_id, title, unit_price, quantity, line_total, hsn_code, gst_rate, taxable_value, tax_amount)
    values (v_order, v_owner, v_pid, v_prod.title, v_prod.price, v_qty, v_line, v_prod.hsn_code, v_rate, v_lt, v_tx);
  end loop;

  begin
    if to_regprocedure('public.record_usage(uuid,text,integer)') is not null then
      perform public.record_usage(v_owner, 'orders', 1);
    end if;
  exception when undefined_function then
    null;
  end;

  return jsonb_build_object(
    'order_id', v_order,
    'order_number', v_num,
    'total', v_total,
    'payment_method', v_pm,
    'payment_status', 'pending',
    'tracking_token', v_token,
    'duplicate', false
  );
end
$fn$;
revoke all on function public.place_order(text, uuid, jsonb, jsonb, text, text, text) from public, anon, authenticated;
grant execute on function public.place_order(text, uuid, jsonb, jsonb, text, text, text) to service_role;

drop function if exists public.attach_razorpay_order(uuid, text);
create or replace function public.attach_razorpay_order(
  _order_id uuid,
  _razorpay_order_id text,
  _provider text default 'razorpay',
  _currency text default 'INR'
)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
begin
  update orders
  set razorpay_order_id = coalesce(razorpay_order_id, _razorpay_order_id),
      payment_provider = coalesce(payment_provider, nullif(btrim(_provider), '')),
      payment_currency = coalesce(nullif(upper(btrim(_currency)), ''), payment_currency, 'INR'),
      updated_at = now()
  where id = _order_id
    and payment_method in ('upi', 'international', 'paypal')
    and payment_status = 'pending';
end
$fn$;
revoke all on function public.attach_razorpay_order(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.attach_razorpay_order(uuid, text, text, text) to service_role;

create or replace function public.mark_order_payment_paid(
  _order_id uuid,
  _razorpay_payment_id text,
  _razorpay_order_id text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_order orders;
  v_needs_refund boolean := false;
  v_duplicate_payment boolean := false;
  v_issue text := '';
  v_prov text;
begin
  select * into v_order from orders where id = _order_id for update;
  if not found then
    raise exception 'NOT_FOUND: Order not found.';
  end if;

  v_prov := coalesce(v_order.payment_provider, case when v_order.payment_method = 'paypal' then 'paypal' else 'razorpay' end);

  if v_order.payment_status in ('paid', 'refunded') then
    if _razorpay_payment_id is not null
       and btrim(_razorpay_payment_id) <> ''
       and v_order.razorpay_payment_id is not null
       and btrim(v_order.razorpay_payment_id) <> btrim(_razorpay_payment_id) then
      v_duplicate_payment := true;
      update orders
      set payment_issue = 'paid_twice',
          updated_at = now()
      where id = v_order.id;

      insert into payment_logs (
        owner_id, order_id, provider, event_type, status,
        gateway_order_id, gateway_payment_id, amount, currency, message, metadata
      ) values (
        v_order.owner_id, v_order.id, v_prov, 'payment.duplicate_detected', 'warning',
        coalesce(_razorpay_order_id, v_order.razorpay_order_id), _razorpay_payment_id, v_order.total, v_order.payment_currency,
        'Second payment captured for an already paid order; refund required.',
        jsonb_build_object('primary_payment_id', v_order.razorpay_payment_id, 'duplicate_payment_id', _razorpay_payment_id)
      );
    end if;

    return jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'total', v_order.total,
      'currency', v_order.payment_currency,
      'provider', v_prov,
      'payment_status', v_order.payment_status,
      'already_paid', true,
      'needs_refund', false,
      'duplicate_payment', v_duplicate_payment,
      'refund_payment_id', case when v_duplicate_payment then _razorpay_payment_id else null end
    );
  end if;

  if v_order.status = 'cancelled' or v_order.stock_restored then
    v_needs_refund := true;
    v_issue := case when v_order.stock_restored then 'late_after_expiry' else 'cancelled_before_payment' end;
  end if;

  update orders
  set payment_status = 'paid',
      status = case when not v_needs_refund and status = 'pending' then 'confirmed' else status end,
      confirmed_at = case when not v_needs_refund and status = 'pending' and confirmed_at is null then now() else confirmed_at end,
      paid_at = coalesce(paid_at, now()),
      razorpay_payment_id = coalesce(razorpay_payment_id, _razorpay_payment_id),
      razorpay_order_id = coalesce(razorpay_order_id, _razorpay_order_id),
      payment_issue = case when v_needs_refund then v_issue else '' end,
      payment_error = '',
      payment_reconciled_at = now(),
      updated_at = now()
  where id = v_order.id;

  if v_order.customer_id is not null and not v_needs_refund then
    update customers
    set order_count = order_count + 1,
        total_spent = total_spent + v_order.total,
        first_order_at = coalesce(first_order_at, now()),
        last_order_at = now(),
        updated_at = now()
    where id = v_order.customer_id;
  end if;

  insert into audit_log (owner_id, action, entity, entity_id, details, actor)
  values (v_order.owner_id, 'order.payment_paid', 'order', v_order.id,
          jsonb_build_object('order_number', v_order.order_number, 'payment_id', _razorpay_payment_id, 'needs_refund', v_needs_refund, 'issue', v_issue),
          null);

  insert into payment_logs (
    owner_id, order_id, provider, event_type, status,
    gateway_order_id, gateway_payment_id, amount, currency, message, metadata
  ) values (
    v_order.owner_id, v_order.id, v_prov,
    case when v_needs_refund then 'payment.unfulfillable_paid' else 'payment.verified' end,
    case when v_needs_refund then 'warning' else 'success' end,
    coalesce(_razorpay_order_id, v_order.razorpay_order_id), _razorpay_payment_id, v_order.total, v_order.payment_currency,
    case when v_needs_refund then 'Payment succeeded after order expiry/cancellation; auto-refund flagged.' else 'Order payment verified and confirmed.' end,
    jsonb_build_object('order_number', v_order.order_number, 'issue', v_issue)
  );

  return jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'total', v_order.total,
    'currency', v_order.payment_currency,
    'provider', v_prov,
    'payment_status', 'paid',
    'already_paid', false,
    'needs_refund', v_needs_refund,
    'duplicate_payment', false,
    'issue', v_issue
  );
end
$fn$;
revoke all on function public.mark_order_payment_paid(uuid, text, text) from public, anon, authenticated;
grant execute on function public.mark_order_payment_paid(uuid, text, text) to service_role;

create or replace function public.mark_order_payment_failed(
  _order_id uuid,
  _reason text default 'Payment failed',
  _razorpay_payment_id text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_order orders;
  v_prov text;
begin
  select * into v_order from orders where id = _order_id for update;
  if not found then
    raise exception 'NOT_FOUND: Order not found.';
  end if;

  if v_order.payment_status in ('paid', 'refunded') then
    return jsonb_build_object('order_id', v_order.id, 'payment_status', v_order.payment_status, 'changed', false);
  end if;

  if not v_order.stock_restored then
    update products p
    set stock = p.stock + i.quantity, updated_at = now()
    from order_items i
    where i.order_id = v_order.id and i.product_id = p.id and p.owner_id = v_order.owner_id;
  end if;

  update orders
  set payment_status = 'failed',
      status = 'cancelled',
      cancelled_at = coalesce(cancelled_at, now()),
      stock_restored = true,
      payment_error = left(btrim(coalesce(nullif(_reason, ''), 'Payment failed')), 300),
      razorpay_payment_id = coalesce(razorpay_payment_id, _razorpay_payment_id),
      payment_reconciled_at = now(),
      updated_at = now()
  where id = v_order.id;

  v_prov := coalesce(v_order.payment_provider, v_order.payment_method);

  insert into audit_log (owner_id, action, entity, entity_id, details, actor)
  values (v_order.owner_id, 'order.payment_failed', 'order', v_order.id,
          jsonb_build_object('order_number', v_order.order_number, 'reason', left(coalesce(_reason, 'Payment failed'), 200)),
          null);

  insert into payment_logs (
    owner_id, order_id, provider, event_type, status,
    gateway_order_id, gateway_payment_id, amount, currency, message
  ) values (
    v_order.owner_id, v_order.id, v_prov, 'payment.failed', 'failed',
    v_order.razorpay_order_id, coalesce(_razorpay_payment_id, v_order.razorpay_payment_id), v_order.total, v_order.payment_currency,
    left(btrim(coalesce(nullif(_reason, ''), 'Payment failed')), 300)
  );

  return jsonb_build_object('order_id', v_order.id, 'payment_status', 'failed', 'changed', true);
end
$fn$;
revoke all on function public.mark_order_payment_failed(uuid, text, text) from public, anon, authenticated;
grant execute on function public.mark_order_payment_failed(uuid, text, text) to service_role;

-- Backfill existing auth accounts cleanly (never touches existing rows)
insert into public.profiles (id, display_name)
select u.id, coalesce(nullif(btrim(u.raw_user_meta_data->>'full_name'), ''), nullif(btrim(u.raw_user_meta_data->>'name'), ''), nullif(split_part(coalesce(u.email, ''), '@', 1), ''))
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id)
on conflict (id) do nothing;

insert into public.subscriptions (owner_id, plan_id, billing_interval, status)
select u.id, 'free', 'monthly', 'free'
from auth.users u
where not exists (select 1 from public.subscriptions s where s.owner_id = u.id)
on conflict (owner_id) do nothing;

insert into public.store_settings (owner_id)
select p.id from public.profiles p
where not exists (select 1 from public.store_settings s where s.owner_id = p.id)
on conflict (owner_id) do nothing;

-- Custom domain support for merchant storefronts
alter table public.profiles add column if not exists custom_domain text;
create unique index if not exists profiles_custom_domain_unique
  on public.profiles (lower(btrim(custom_domain)))
  where custom_domain is not null and btrim(custom_domain) <> '';

-- BYOG Phase 1: payment_gateways, payments, and webhook_events event_key idempotency
create table if not exists public.payment_gateways (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null check (provider in ('razorpay', 'cashfree', 'phonepe')),
  mode text not null default 'test' check (mode in ('test', 'live')),
  key_id text not null default '',
  encrypted_secret text not null default '',
  encrypted_webhook_secret text not null default '',
  enabled_methods text[] not null default array['upi','visa','mastercard','rupay','netbanking','wallets','paylater']::text[],
  test_status text not null default 'untested' check (test_status in ('untested', 'passed', 'failed')),
  last_tested_at timestamptz,
  last_test_message text not null default '',
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_id, provider)
);
alter table public.payment_gateways drop constraint if exists payment_gateways_active_requires_test;
alter table public.payment_gateways add constraint payment_gateways_active_requires_test
  check (not is_active or test_status = 'passed') not valid;
create index if not exists payment_gateways_store_active_idx on public.payment_gateways (store_id, is_active);
drop trigger if exists payment_gateways_set_updated_at on public.payment_gateways;
create trigger payment_gateways_set_updated_at
  before update on public.payment_gateways
  for each row execute function public.set_updated_at();
alter table public.payment_gateways enable row level security;
revoke all on public.payment_gateways from public, anon, authenticated;
grant select (id, store_id, provider, mode, key_id, enabled_methods, test_status, last_tested_at, last_test_message, is_active, created_at, updated_at) on public.payment_gateways to authenticated;
grant insert (store_id, provider, mode, key_id, enabled_methods) on public.payment_gateways to authenticated;
grant update (mode, key_id, enabled_methods) on public.payment_gateways to authenticated;
grant delete on public.payment_gateways to authenticated;
grant all on public.payment_gateways to service_role;
drop policy if exists "merchants access own payment_gateways" on public.payment_gateways;
create policy "merchants access own payment_gateways" on public.payment_gateways
  for all to authenticated using (auth.uid() = store_id) with check (auth.uid() = store_id);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.profiles(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  provider text not null check (provider in ('razorpay', 'cashfree', 'phonepe')),
  gateway_order_id text not null,
  gateway_payment_id text,
  amount numeric(12,2) not null check (amount >= 0),
  currency text not null default 'INR',
  status text not null default 'created' check (status in ('created', 'pending', 'paid', 'failed', 'refunded')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists payments_provider_gateway_order_uidx on public.payments (provider, gateway_order_id);
create index if not exists payments_store_created_idx on public.payments (store_id, created_at desc);
create index if not exists payments_order_idx on public.payments (order_id);
create index if not exists payments_pending_reconcile_idx on public.payments (status, created_at) where status in ('created', 'pending');
drop trigger if exists payments_set_updated_at on public.payments;
create trigger payments_set_updated_at
  before update on public.payments
  for each row execute function public.set_updated_at();
alter table public.payments enable row level security;
revoke all on public.payments from public, anon, authenticated;
grant select on public.payments to authenticated;
grant all on public.payments to service_role;
drop policy if exists "merchants read own payments" on public.payments;
create policy "merchants read own payments" on public.payments
  for select to authenticated using (auth.uid() = store_id);

alter table public.webhook_events add column if not exists provider text not null default 'system';
alter table public.webhook_events add column if not exists store_id uuid references public.profiles(id) on delete set null;
alter table public.webhook_events add column if not exists event_key text;
create unique index if not exists webhook_events_provider_event_key_uidx on public.webhook_events (provider, event_key) where event_key is not null;

-- Reload PostgREST schema cache so API queries immediately recognize all columns
notify pgrst, 'reload schema';
