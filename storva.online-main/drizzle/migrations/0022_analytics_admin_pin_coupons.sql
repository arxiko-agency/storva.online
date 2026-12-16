-- 0022: Super Admin 6-digit PIN security, single-use subscription coupons & live visitor insights.
-- Additive & idempotent: safe to re-run without dropping existing data.

-- 1. Platform Super Admin 6-Digit PIN Security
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

drop trigger if exists platform_admin_security_set_updated_at on public.platform_admin_security;
create trigger platform_admin_security_set_updated_at
  before update on public.platform_admin_security
  for each row execute function public.set_updated_at();

revoke all on public.platform_admin_security from public, anon, authenticated;
grant all on public.platform_admin_security to service_role;
alter table public.platform_admin_security enable row level security;

-- 2. Single-Use (and capped) Subscription Coupons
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

drop trigger if exists subscription_coupons_set_updated_at on public.subscription_coupons;
create trigger subscription_coupons_set_updated_at
  before update on public.subscription_coupons
  for each row execute function public.set_updated_at();

revoke all on public.subscription_coupons from public, anon, authenticated;
grant all on public.subscription_coupons to service_role;
alter table public.subscription_coupons enable row level security;

-- 3. Coupon Redemptions Audit Table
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

create unique index if not exists subscription_coupon_redemptions_single_owner_key
  on public.subscription_coupon_redemptions (coupon_id, owner_id);

create index if not exists subscription_coupon_redemptions_owner_idx
  on public.subscription_coupon_redemptions (owner_id, redeemed_at desc);

grant select on public.subscription_coupon_redemptions to authenticated;
grant all on public.subscription_coupon_redemptions to service_role;
alter table public.subscription_coupon_redemptions enable row level security;

drop policy if exists "own coupon redemptions" on public.subscription_coupon_redemptions;
create policy "own coupon redemptions" on public.subscription_coupon_redemptions
  for select to authenticated using (auth.uid() = owner_id);

-- 4. Atomic single-use coupon redemption RPC (prevents race-condition double redemptions)
create or replace function public.redeem_subscription_coupon(
  _code text,
  _owner_id uuid,
  _plan_id text,
  _interval text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_coupon subscription_coupons;
  v_plan plans;
  v_orig integer;
  v_discount integer;
  v_final integer;
  v_period_end timestamp with time zone;
  v_redemption_id uuid;
begin
  if _owner_id is null then
    raise exception 'AUTH_REQUIRED: Sign in required.';
  end if;

  if _interval not in ('monthly', 'yearly') then
    raise exception 'INVALID_INTERVAL: Billing interval must be monthly or yearly.';
  end if;

  select * into v_coupon
  from subscription_coupons
  where upper(btrim(code)) = upper(btrim(_code))
  for update;

  if not found then
    raise exception 'COUPON_NOT_FOUND: This coupon code does not exist.';
  end if;

  if v_coupon.used_count >= v_coupon.max_uses or (v_coupon.is_single_use and v_coupon.used_count >= 1) then
    raise exception 'COUPON_USED: This single-use coupon has already been redeemed.';
  end if;

  if v_coupon.expires_at is not null and v_coupon.expires_at <= now() then
    raise exception 'COUPON_EXPIRED: This coupon has expired.';
  end if;

  if not v_coupon.is_active then
    raise exception 'COUPON_INACTIVE: This coupon has been deactivated.';
  end if;

  if exists (
    select 1 from subscription_coupon_redemptions r
    where r.coupon_id = v_coupon.id and r.owner_id = _owner_id
  ) then
    raise exception 'COUPON_ALREADY_REDEEMED: You have already redeemed this coupon on your store.';
  end if;

  if v_coupon.plan_id is not null and v_coupon.plan_id <> _plan_id then
    raise exception 'COUPON_PLAN_MISMATCH: This coupon is valid only for the % plan.', v_coupon.plan_id;
  end if;

  if v_coupon.billing_interval is not null and v_coupon.billing_interval <> _interval then
    raise exception 'COUPON_INTERVAL_MISMATCH: This coupon is valid only for % billing.', v_coupon.billing_interval;
  end if;

  select * into v_plan from plans where id = _plan_id;
  if not found or _plan_id = 'free' then
    raise exception 'INVALID_PLAN: Choose a valid paid plan.';
  end if;

  v_orig := case when _interval = 'yearly' then v_plan.price_yearly else v_plan.price_monthly end;

  if v_coupon.discount_type = 'free_plan' then
    v_discount := v_orig;
  elsif v_coupon.discount_type = 'percent' then
    v_discount := least(v_orig, round((v_orig::numeric * least(100, v_coupon.discount_value)) / 100.0)::integer);
  else
    v_discount := least(v_orig, round(v_coupon.discount_value * 100.0)::integer);
  end if;

  v_final := greatest(0, v_orig - v_discount);

  update subscription_coupons
  set used_count = used_count + 1,
      is_active = case when is_single_use or (used_count + 1 >= max_uses) then false else is_active end,
      updated_at = now()
  where id = v_coupon.id;

  insert into subscription_coupon_redemptions (
    coupon_id, owner_id, plan_id, billing_interval,
    original_amount_paise, discount_amount_paise, final_amount_paise
  )
  values (
    v_coupon.id, _owner_id, _plan_id, _interval,
    v_orig, v_discount, v_final
  )
  returning id into v_redemption_id;

  if v_final = 0 then
    v_period_end := now() + make_interval(days => greatest(1, v_coupon.duration_days));
    insert into subscriptions (
      owner_id, plan_id, billing_interval, status,
      current_period_start, current_period_end, cancel_at_period_end,
      pending_plan_id, last_payment_error, updated_at
    )
    values (
      _owner_id, _plan_id, _interval, 'active',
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

    insert into invoices (owner_id, plan_id, amount, currency, status, paid_at)
    values (_owner_id, _plan_id, 0, 'INR', 'paid', now());
  end if;

  insert into audit_log (owner_id, action, entity, entity_id, details, actor)
  values (
    _owner_id,
    'coupon.redeemed',
    'subscription_coupon',
    v_coupon.id,
    jsonb_build_object(
      'code', upper(btrim(v_coupon.code)),
      'plan_id', _plan_id,
      'interval', _interval,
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
    'plan_id', _plan_id,
    'interval', _interval,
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

-- 5. Live visitors helper (last 15 minutes from store_events)
create or replace function public.live_visitors_count()
returns integer
language sql
stable
security definer
set search_path = public
as $fn$
  select coalesce(count(distinct e.visitor), 0)::integer
  from store_events e
  where e.owner_id = auth.uid()
    and e.created_at >= now() - interval '15 minutes';
$fn$;

revoke all on function public.live_visitors_count() from public, anon;
grant execute on function public.live_visitors_count() to authenticated, service_role;
