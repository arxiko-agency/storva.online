-- 0031: Phase 5 & Phase 6 Security and Billing Hardening
-- 1. Lock public.orders so authenticated users can ONLY read their own rows (all mutations go through SECURITY DEFINER RPCs / service_role).
-- 2. Lock public.profiles so clients cannot escalate roles or alter immutable identifiers.
-- 3. Add subscriptions.last_payment_id & invoices.razorpay_payment_id for full Premium auditability.
-- 4. Extend hit_rate_limit with 'login', 'coupon', and 'ai' buckets.

-- 1. Strict SELECT-only RLS on orders for authenticated merchants (no direct INSERT/UPDATE/DELETE from client JWTs)
drop policy if exists "own orders" on public.orders;
drop policy if exists "own orders read" on public.orders;
create policy "own orders read" on public.orders
  for select to authenticated
  using (auth.uid() = owner_id);

-- 2. Prevent client-side modifications to role/id on profiles if a role column exists
alter table public.profiles
  add column if not exists role text not null default 'merchant';

create or replace function public.protect_profile_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if coalesce(current_setting('role', true), '') <> 'service_role' then
    new.role := old.role;
    new.id := old.id;
  end if;
  return new;
end
$fn$;

drop trigger if exists profiles_protect_privileged on public.profiles;
create trigger profiles_protect_privileged
  before update on public.profiles
  for each row execute function public.protect_profile_privileged_columns();

-- 3. Subscriptions & Invoices billing proof columns
alter table public.subscriptions
  add column if not exists last_payment_id text;

alter table public.invoices
  add column if not exists razorpay_payment_id text,
  add column if not exists razorpay_invoice_id text,
  add column if not exists plan_id text,
  add column if not exists hosted_url text;

create unique index if not exists invoices_razorpay_payment_id_unique
  on public.invoices (razorpay_payment_id)
  where razorpay_payment_id is not null;

-- 4. Extend hit_rate_limit with 'login', 'coupon', and 'ai' server buckets using public.rate_limits(bucket, subject, window_key, hits)
create or replace function public.hit_rate_limit(_bucket text, _subject text)
returns boolean
language plpgsql
security definer
set search_path = public
as $fn$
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
  on conflict (bucket, subject, window_key) do update
    set hits = rate_limits.hits + 1
  returning hits into v_hits;

  return v_hits <= v_allowed;
end
$fn$;

revoke all on function public.hit_rate_limit(text, text) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, text) to service_role;
