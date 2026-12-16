-- 0028: Merchant-owned multi-gateway payment provider configurations.
-- Merchants connect their own Razorpay, Cashfree, PhonePe, Paytm, or PayPal credentials;
-- funds settle directly to their own gateway account & bank (0% STORVA holding).

create table if not exists public.merchant_payment_providers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null check (provider in ('razorpay', 'cashfree', 'phonepe', 'paytm', 'paypal')),
  mode text not null default 'test' check (mode in ('test', 'live')),
  credentials_encrypted text not null default '',
  credentials_hint jsonb not null default '{}'::jsonb,
  enabled_methods text[] not null default array[]::text[],
  test_status text not null default 'untested' check (test_status in ('untested', 'passed', 'failed')),
  last_tested_at timestamp with time zone,
  last_test_message text not null default '',
  is_enabled boolean not null default false,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  unique (owner_id, provider),
  constraint merchant_payment_providers_enabled_requires_test
    check (not is_enabled or test_status = 'passed')
);

drop trigger if exists merchant_payment_providers_set_updated_at on public.merchant_payment_providers;
create trigger merchant_payment_providers_set_updated_at
  before update on public.merchant_payment_providers
  for each row execute function public.set_updated_at();

alter table public.merchant_payment_providers enable row level security;

drop policy if exists "own merchant payment providers" on public.merchant_payment_providers;
create policy "own merchant payment providers" on public.merchant_payment_providers
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- Never grant direct client access to credentials_encrypted; server functions mediate masked hints.
revoke all on public.merchant_payment_providers from anon, authenticated;
grant all on public.merchant_payment_providers to service_role;

-- Optional payment provider tracking columns on orders (additive, nullable).
alter table public.orders
  add column if not exists payment_provider text,
  add column if not exists provider_order_id text,
  add column if not exists provider_payment_id text;
