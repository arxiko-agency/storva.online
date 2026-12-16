-- BYOG Phase 1: payment_gateways, payments, and webhook_events idempotency schema
-- Safe to run repeatedly; preserves all existing store & merchant_payment_providers rows.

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

create index if not exists payment_gateways_store_active_idx
  on public.payment_gateways (store_id, is_active);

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
  for all to authenticated
  using (auth.uid() = store_id)
  with check (auth.uid() = store_id);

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

create unique index if not exists payments_provider_gateway_order_uidx
  on public.payments (provider, gateway_order_id);
create index if not exists payments_store_created_idx
  on public.payments (store_id, created_at desc);
create index if not exists payments_order_idx
  on public.payments (order_id);
create index if not exists payments_pending_reconcile_idx
  on public.payments (status, created_at)
  where status in ('created', 'pending');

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
  for select to authenticated
  using (auth.uid() = store_id);

alter table public.webhook_events add column if not exists provider text not null default 'system';
alter table public.webhook_events add column if not exists store_id uuid references public.profiles(id) on delete set null;
alter table public.webhook_events add column if not exists event_key text;

create unique index if not exists webhook_events_provider_event_key_uidx
  on public.webhook_events (provider, event_key)
  where event_key is not null;

alter table public.webhook_events enable row level security;
revoke all on public.webhook_events from public, anon, authenticated;
grant all on public.webhook_events to service_role;
