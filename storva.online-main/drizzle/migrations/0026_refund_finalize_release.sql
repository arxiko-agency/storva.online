-- 0026: explicit finalize / release for a refund reservation made by record_order_refund (0025).
-- Apply AFTER 0025. record_order_refund itself is unchanged.
--
--   finalize_order_refund(order, key, status, razorpay_refund_id)   call after Razorpay answered
--   release_order_refund_reservation(order, key, error)             call when the Razorpay call FAILED
--
-- Both address the reservation by (order id, idempotency key), take the same per-order lock, and are idempotent:
-- calling them again with the same arguments returns the same result and changes nothing.

create or replace function public.finalize_order_refund(
  _order_id uuid,
  _idempotency_key text,
  _status text,
  _razorpay_refund_id text,
  _razorpay_payment_id text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_order orders;
  v_row order_refunds;
  v_res jsonb;
begin
  if _idempotency_key is null or btrim(_idempotency_key) = '' then raise exception 'INVALID: A refund needs an idempotency key.'; end if;
  if _status is null or _status not in ('pending', 'processed', 'failed') then raise exception 'INVALID: Unknown refund status.'; end if;
  if _razorpay_refund_id is null or btrim(_razorpay_refund_id) = '' then
    raise exception 'INVALID: Finalizing a refund needs the Razorpay refund id. To give up a reservation use release_order_refund_reservation.';
  end if;

  select * into v_order from orders where id = _order_id for update;   -- same per-order lock as record_order_refund
  if not found then raise exception 'NOT_FOUND: Order not found.'; end if;

  select * into v_row from order_refunds where order_id = v_order.id and idempotency_key = _idempotency_key for update;
  if v_row.id is null then raise exception 'NOT_FOUND: No refund reservation exists for this key.'; end if;

  -- Already finalized with this same gateway refund id and nothing new to say: pure replay.
  if v_row.razorpay_refund_id = _razorpay_refund_id and (v_row.status = _status or v_row.status = 'processed') then
    return jsonb_build_object('refund_id', v_row.id, 'refund_status', v_row.status, 'razorpay_refund_id', v_row.razorpay_refund_id,
                              'finalized', false, 'replay', true);
  end if;

  -- A different gateway refund id on an already-linked row means the key was reused for different money. Refuse.
  if v_row.razorpay_refund_id is not null and v_row.razorpay_refund_id <> _razorpay_refund_id then
    raise exception 'INVALID: This reservation is already linked to a different Razorpay refund.';
  end if;

  -- Reuse the ledger/total logic of record_order_refund (same lock, same transaction).
  v_res := public.record_order_refund(v_order.id, v_row.amount, _status, _razorpay_refund_id,
                                      coalesce(_razorpay_payment_id, v_row.razorpay_payment_id),
                                      v_row.reason, _idempotency_key, v_row.source, '');
  return v_res || jsonb_build_object('finalized', true, 'replay', false);
end
$fn$;

create or replace function public.release_order_refund_reservation(
  _order_id uuid,
  _idempotency_key text,
  _error text default ''
) returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_order orders;
  v_row order_refunds;
begin
  if _idempotency_key is null or btrim(_idempotency_key) = '' then raise exception 'INVALID: A refund needs an idempotency key.'; end if;

  select * into v_order from orders where id = _order_id for update;
  if not found then raise exception 'NOT_FOUND: Order not found.'; end if;

  select * into v_row from order_refunds where order_id = v_order.id and idempotency_key = _idempotency_key for update;
  if v_row.id is null then
    return jsonb_build_object('released', false, 'reason', 'no_reservation');
  end if;
  if v_row.status = 'failed' then
    return jsonb_build_object('refund_id', v_row.id, 'released', false, 'reason', 'already_released', 'refund_status', 'failed');
  end if;
  -- Never release money that moved or may have moved: only a still-pending row with no gateway refund id.
  if v_row.status <> 'pending' or v_row.razorpay_refund_id is not null then
    return jsonb_build_object('refund_id', v_row.id, 'released', false, 'reason', 'already_finalized', 'refund_status', v_row.status);
  end if;

  update order_refunds
  set status = 'failed', error = left(coalesce(_error, ''), 300), updated_at = now()
  where id = v_row.id;

  return jsonb_build_object('refund_id', v_row.id, 'released', true, 'reason', 'released', 'refund_status', 'failed');
end
$fn$;

revoke all on function public.finalize_order_refund(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.finalize_order_refund(uuid, text, text, text, text) to service_role;
revoke all on function public.release_order_refund_reservation(uuid, text, text) from public, anon, authenticated;
grant execute on function public.release_order_refund_reservation(uuid, text, text) to service_role;
