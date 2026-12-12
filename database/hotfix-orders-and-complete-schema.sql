-- ============================================================================================================
-- STORVA Idempotent Repair Script: Orders, Order Refunds, Audit Log, Plans & Schema Cache Reload
-- ============================================================================================================
-- Safe & backward-compatible: uses ADD COLUMN IF NOT EXISTS / CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS.
-- Preserves all existing customer, product, order, and payment records.
-- Run in Supabase SQL Editor if verify-schema.sql reports missing columns, tables, or functions.
-- ============================================================================================================

-- 1. Ensure all optional/newer columns exist on public.orders (safe additive backfill)
alter table if exists public.orders
  add column if not exists order_number bigint,
  add column if not exists customer_id uuid,
  add column if not exists customer_name text not null default 'Customer',
  add column if not exists customer_email text,
  add column if not exists customer_phone text,
  add column if not exists shipping_address jsonb,
  add column if not exists notes text,
  add column if not exists subtotal numeric(12,2) not null default 0,
  add column if not exists total numeric(12,2) not null default 0,
  add column if not exists quantity integer not null default 1,
  add column if not exists status text not null default 'pending',
  add column if not exists payment_method text not null default 'cod',
  add column if not exists payment_status text not null default 'pending',
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists razorpay_order_id text,
  add column if not exists razorpay_payment_id text,
  add column if not exists paid_at timestamptz,
  add column if not exists payment_error text,
  add column if not exists refunded_amount numeric(12,2) not null default 0,
  add column if not exists payment_reconciled_at timestamptz,
  add column if not exists source text not null default 'storefront',
  add column if not exists alert_sent_at timestamptz,
  add column if not exists alert_error text,
  add column if not exists shipping_fee numeric(12,2) not null default 0,
  add column if not exists cod_fee numeric(12,2) not null default 0,
  add column if not exists tax_total numeric(12,2) not null default 0,
  add column if not exists cgst numeric(12,2) not null default 0,
  add column if not exists sgst numeric(12,2) not null default 0,
  add column if not exists igst numeric(12,2) not null default 0,
  add column if not exists gst_applied boolean not null default false,
  add column if not exists prices_include_gst boolean not null default true,
  add column if not exists invoice_number text,
  add column if not exists invoiced_at timestamptz,
  add column if not exists courier text,
  add column if not exists tracking_number text,
  add column if not exists tracking_url text,
  add column if not exists confirmed_at timestamptz,
  add column if not exists shipped_at timestamptz,
  add column if not exists delivered_at timestamptz,
  add column if not exists cancelled_at timestamptz;

-- 2. Ensure order_items tax columns exist
alter table if exists public.order_items
  add column if not exists gst_rate numeric(5,2),
  add column if not exists taxable_value numeric(12,2),
  add column if not exists tax_amount numeric(12,2);

-- 3. Ensure order_refunds exists with indexes & owner read RLS
create table if not exists public.order_refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  razorpay_refund_id text,
  amount numeric(12,2) not null check (amount > 0),
  status text not null default 'pending',
  reason text,
  source text not null default 'merchant',
  error text,
  idempotency_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.order_refunds enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'order_refunds' and policyname = 'Merchants read own order_refunds'
  ) then
    create policy "Merchants read own order_refunds"
      on public.order_refunds for select
      using (auth.uid() = owner_id);
  end if;
end $$;

-- 4. Ensure audit_log exists (used for non-blocking order stage/cancel timeline)
create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  entity text not null,
  entity_id uuid,
  actor uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.audit_log enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'audit_log' and policyname = 'Merchants manage own audit_log'
  ) then
    create policy "Merchants manage own audit_log"
      on public.audit_log for all
      using (auth.uid() = owner_id)
      with check (auth.uid() = owner_id);
  end if;
end $$;

-- 5. Ensure store_commerce_settings & merchant_bank_accounts payment columns exist cleanly
alter table if exists public.store_commerce_settings
  add column if not exists online_upi_enabled boolean not null default true,
  add column if not exists international_payments_enabled boolean not null default false,
  add column if not exists paypal_enabled boolean not null default false,
  add column if not exists international_currency text not null default 'USD';

create table if not exists public.merchant_bank_accounts (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  account_holder_name text not null,
  account_number text not null,
  account_number_last4 text not null,
  ifsc_code text not null,
  bank_name text not null default '',
  upi_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.merchant_bank_accounts enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'merchant_bank_accounts' and policyname = 'Merchants manage own bank account'
  ) then
    create policy "Merchants manage own bank account"
      on public.merchant_bank_accounts for all
      using (auth.uid() = owner_id)
      with check (auth.uid() = owner_id);
  end if;
end $$;

-- 6. Safe query-performance indexes for Dashboard Recent Orders & Orders page
create index if not exists idx_orders_owner_created_at
  on public.orders (owner_id, created_at desc);

create index if not exists idx_order_items_order_id
  on public.order_items (order_id);

create index if not exists idx_order_refunds_order_id
  on public.order_refunds (owner_id, order_id, created_at desc);

create index if not exists idx_audit_log_owner_entity
  on public.audit_log (owner_id, entity, created_at desc);

-- 6b. Ensure Migration 0022 tables (Admin 6-digit PIN & single-use coupons) exist
create table if not exists public.platform_admin_security (
  id text primary key default 'default',
  pin_hash text not null,
  pin_salt text not null,
  failed_attempts integer not null default 0,
  locked_until timestamp with time zone,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now()
);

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
  expires_at timestamp with time zone,
  note text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now()
);

create unique index if not exists subscription_coupons_code_upper_key
  on public.subscription_coupons (upper(btrim(code)));

create table if not exists public.subscription_coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.subscription_coupons(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  plan_id text not null,
  billing_interval text not null check (billing_interval in ('monthly', 'yearly')),
  original_amount_paise integer not null check (original_amount_paise >= 0),
  discount_amount_paise integer not null check (discount_amount_paise >= 0),
  final_amount_paise integer not null check (final_amount_paise >= 0),
  redeemed_at timestamp with time zone not null default now()
);

-- 7. Reload PostgREST schema cache so API queries immediately recognize new columns/tables
notify pgrst, 'reload schema';
