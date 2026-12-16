-- 0030: Phase 4 Payment Backend Hardening
-- Append-only payment_logs, multi-provider order/refund metadata, atomic payment & stock transitions,
-- duplicate/late/unfulfillable payment detection, and multi-method attach_razorpay_order.

-- 1. Track payment provider, currency, and fulfillment/refund flags cleanly on orders & order_refunds
alter table public.orders
  add column if not exists payment_provider text,
  add column if not exists payment_currency text not null default 'INR',
  add column if not exists payment_issue text not null default '';

alter table public.orders drop constraint if exists orders_payment_provider_check;
alter table public.orders add constraint orders_payment_provider_check
  check (payment_provider is null or payment_provider in ('razorpay', 'cashfree', 'phonepe', 'paytm', 'paypal'));

alter table public.order_refunds
  add column if not exists provider text not null default 'razorpay',
  add column if not exists gateway_order_id text;

alter table public.order_refunds drop constraint if exists order_refunds_provider_check;
alter table public.order_refunds add constraint order_refunds_provider_check
  check (provider in ('razorpay', 'cashfree', 'phonepe', 'paytm', 'paypal', 'cod'));

-- 2. Append-only payment_logs table (no secrets ever persisted; updates & deletes blocked at DB level)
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
  created_at timestamp with time zone not null default now()
);

create index if not exists payment_logs_owner_created_idx
  on public.payment_logs (owner_id, created_at desc);

create index if not exists payment_logs_order_idx
  on public.payment_logs (order_id, created_at desc)
  where order_id is not null;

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
create policy "merchants read own payment logs" on public.payment_logs
  for select to authenticated using (auth.uid() = owner_id);

-- 3. Fix attach_razorpay_order so international & paypal orders also bind gateway session IDs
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

-- 4. Upgrade mark_order_payment_paid:
--    - Runs under row lock (single DB transaction)
--    - Promotes status pending -> confirmed when fulfillable
--    - Flags paid_twice (different payment ID on already-paid/refunded order) & late_after_expiry (cancelled/stock_restored)
--    - Appends immutable entry to payment_logs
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

-- 5. Keep mark_order_payment_failed logging into append-only payment_logs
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
