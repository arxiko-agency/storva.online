-- 0025: close the refund race in record_order_refund.
--
-- Before: refundOrder checked "remaining" in application code from a stale read and inserted its own pending row
-- outside the order lock, so two concurrent refunds could both pass the check and both reach Razorpay.
--
-- Now record_order_refund is the single gate, and every caller that is about to call Razorpay must call it FIRST:
--
--   1. RESERVE  record_order_refund(_status => 'pending', no _razorpay_refund_id, _idempotency_key => K)
--               Under the existing per-order lock (select ... for update on orders) it checks that
--               pending + processed refunds + the new amount <= order total, then inserts the pending row.
--               Returns created = true. A retry with the same key returns created = false and touches nothing,
--               so the caller must NOT call Razorpay again.
--   2. Call Razorpay.
--   3. FINALIZE record_order_refund(same _idempotency_key, real _status, _razorpay_refund_id)
--               Updates the reserved row (or records 'failed' if Razorpay rejected the call).
--
-- Rows from source = 'gateway' (webhook / reconcile) describe money that has ALREADY moved, so they are always
-- recorded and never rejected by the limit; they adopt a matching unlinked reservation instead of double counting.
--
-- Signature is unchanged, so grants and the generated types.ts stay valid.

create or replace function public.record_order_refund(
  _order_id uuid,
  _amount numeric,
  _status text,
  _razorpay_refund_id text default null,
  _razorpay_payment_id text default null,
  _reason text default '',
  _idempotency_key text default null,
  _source text default 'dashboard',
  _error text default ''
) returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_order orders;
  v_refund order_refunds;
  v_amount numeric := round(coalesce(_amount, 0), 2);
  v_committed numeric;
  v_refunded numeric;
  v_pending numeric;
  v_next_status text;
  v_created boolean := false;
  v_noop boolean := false;
begin
  if _status is null or _status not in ('pending', 'processed', 'failed') then
    raise exception 'INVALID: Unknown refund status.';
  end if;
  if _source is null or _source not in ('dashboard', 'gateway', 'auto') then
    raise exception 'INVALID: Unknown refund source.';
  end if;

  -- The per-order lock. Every reservation and every update for this order is serialized here.
  select * into v_order from orders where id = _order_id for update;
  if not found then raise exception 'NOT_FOUND: Order not found.'; end if;

  -- 1. Find an existing ledger row: by gateway refund id, then by idempotency key.
  if _razorpay_refund_id is not null then
    select * into v_refund from order_refunds where razorpay_refund_id = _razorpay_refund_id for update;
  end if;
  if v_refund.id is null and _idempotency_key is not null then
    select * into v_refund from order_refunds where order_id = v_order.id and idempotency_key = _idempotency_key for update;
  end if;

  -- 2. A gateway-reported refund we have no row for may be one of our own reservations whose finalize has not run yet
  --    (the webhook can beat our own response). Adopt it instead of inserting a second row for the same money.
  if v_refund.id is null and _source = 'gateway' and _razorpay_refund_id is not null then
    select * into v_refund
    from order_refunds
    where order_id = v_order.id
      and status = 'pending'
      and razorpay_refund_id is null
      and source <> 'gateway'
      and amount = v_amount
      and razorpay_payment_id is not distinct from _razorpay_payment_id
    order by created_at
    limit 1
    for update;
  end if;

  if v_refund.id is not null then
    -- Existing row.
    if v_refund.status = 'failed' and _razorpay_refund_id is null and _status <> 'failed' then
      -- A retry of an attempt that already failed. Never re-open it without gateway proof; the caller starts a new attempt
      -- with a new key. Nothing changes.
      v_noop := true;
    elsif v_refund.razorpay_refund_id is null and _razorpay_refund_id is null and _status = 'pending' then
      -- Same reservation requested again (double click / retry). Nothing changes; the caller must not hit Razorpay again.
      v_noop := true;
    else
      update order_refunds
      set status = case when v_refund.status = 'processed' then 'processed' else _status end,
          razorpay_refund_id = coalesce(razorpay_refund_id, _razorpay_refund_id),
          razorpay_payment_id = coalesce(razorpay_payment_id, _razorpay_payment_id),
          error = left(coalesce(_error, ''), 300),
          updated_at = now()
      where id = v_refund.id
      returning * into v_refund;
    end if;
  else
    -- New row.
    if v_amount <= 0 then raise exception 'INVALID: Refund amount must be greater than zero.'; end if;

    if _source <> 'gateway' and _status in ('pending', 'processed') then
      -- Our own refund: reserve it, but only if it fits. Pending reservations count the same as processed refunds.
      if _idempotency_key is null then
        raise exception 'INVALID: A refund needs an idempotency key.';
      end if;

      select coalesce(sum(amount), 0) into v_committed
      from order_refunds
      where order_id = v_order.id and status in ('pending', 'processed');

      if v_committed + v_amount > v_order.total then
        raise exception 'REFUND_LIMIT: Only ₹% of this order can still be refunded (₹% is already refunded or pending).',
          to_char(greatest(v_order.total - v_committed, 0), 'FM999999990.00'),
          to_char(v_committed, 'FM999999990.00');
      end if;
    end if;

    insert into order_refunds (order_id, owner_id, razorpay_refund_id, razorpay_payment_id, amount, status, reason, idempotency_key, source, error)
    values (v_order.id, v_order.owner_id, _razorpay_refund_id, _razorpay_payment_id, v_amount, _status,
            left(coalesce(_reason, ''), 200), _idempotency_key, _source, left(coalesce(_error, ''), 300))
    returning * into v_refund;
    v_created := true;
  end if;

  -- 3. Totals. refunded_amount on the order stays "money actually refunded" (processed only); pending is reported separately.
  select coalesce(sum(amount) filter (where status = 'processed'), 0),
         coalesce(sum(amount) filter (where status = 'pending'), 0)
    into v_refunded, v_pending
  from order_refunds
  where order_id = v_order.id;

  v_refunded := least(v_order.total, round(v_refunded, 2));
  v_next_status := case
    when v_refunded >= v_order.total and v_order.total > 0 then 'refunded'
    else v_order.payment_status
  end;

  -- A bare reservation or a no-op retry changes nothing on the order, so leave it (and payment_reconciled_at) alone.
  if not v_noop and not (v_created and _status = 'pending' and _razorpay_refund_id is null) then
    update orders
    set refunded_amount = v_refunded,
        payment_status = v_next_status,
        payment_reconciled_at = now(),
        updated_at = now()
    where id = v_order.id;
  end if;

  return jsonb_build_object(
    'refund_id', v_refund.id,
    'created', v_created,
    'refund_status', v_refund.status,
    'razorpay_refund_id', v_refund.razorpay_refund_id,
    'refunded_amount', v_refunded,
    'pending_amount', round(v_pending, 2),
    'remaining_refundable', greatest(v_order.total - v_refunded - round(v_pending, 2), 0),
    'payment_status', v_next_status
  );
end
$fn$;

revoke all on function public.record_order_refund(uuid, numeric, text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.record_order_refund(uuid, numeric, text, text, text, text, text, text, text) to service_role;
