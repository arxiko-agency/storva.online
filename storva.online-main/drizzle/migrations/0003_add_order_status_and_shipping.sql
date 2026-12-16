-- Indian financial year label (April–March, India time), e.g. '2026-27'
create or replace function public.financial_year()
returns text
language sql
stable
set search_path = public
as $fn$
  select case
    when extract(month from (now() at time zone 'utc') + interval '5 hours 30 minutes') >= 4
      then extract(year from (now() at time zone 'utc') + interval '5 hours 30 minutes')::int
    else extract(year from (now() at time zone 'utc') + interval '5 hours 30 minutes')::int - 1
  end || '-' || lpad(
    (((case
        when extract(month from (now() at time zone 'utc') + interval '5 hours 30 minutes') >= 4
          then extract(year from (now() at time zone 'utc') + interval '5 hours 30 minutes')::int
        else extract(year from (now() at time zone 'utc') + interval '5 hours 30 minutes')::int - 1
      end) + 1) % 100)::text, 2, '0');
$fn$;

-- ============ set_order_status: the only way an order moves along ============
create or replace function public.set_order_status(_order_id uuid, _status text)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_uid uuid := auth.uid();
  v_order orders;
  v_prefs notification_preferences;
  v_cs store_commerce_settings;
  v_profile profiles;
  v_next bigint;
  v_invoice text;
  v_label text;
begin
  if v_uid is null then raise exception 'NOT_FOUND: Order not found.'; end if;

  select * into v_order from orders where id = _order_id and owner_id = v_uid for update;
  if not found then raise exception 'NOT_FOUND: Order not found.'; end if;

  if _status not in ('pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled') then
    raise exception 'INVALID_TRANSITION: That is not a recognised order status.';
  end if;

  if not (
    (v_order.status = 'pending'   and _status in ('confirmed', 'cancelled')) or
    (v_order.status = 'confirmed' and _status in ('packed', 'cancelled')) or
    (v_order.status = 'packed'    and _status in ('shipped', 'cancelled')) or
    (v_order.status = 'shipped'   and _status = 'delivered')
  ) then
    raise exception 'INVALID_TRANSITION: An order cannot go from % to %.', v_order.status, _status;
  end if;

  select * into v_prefs from notification_preferences where owner_id = v_uid;
  select * into v_cs from store_commerce_settings where owner_id = v_uid;
  select * into v_profile from profiles where id = v_uid;

  -- cancelling puts the sold quantities back on the shelf, once only
  if _status = 'cancelled' and not v_order.stock_restored then
    update products p set stock = p.stock + i.quantity, updated_at = now()
    from order_items i
    where i.order_id = v_order.id and i.product_id = p.id and p.owner_id = v_uid;
    update orders set stock_restored = true where id = v_order.id;
  end if;

  -- the first confirmation issues the invoice number
  if _status = 'confirmed' and v_order.invoice_number is null then
    insert into invoice_counters (owner_id, prefix, fy, next_value)
    values (v_uid, coalesce(nullif(v_cs.invoice_prefix, ''), 'INV'), public.financial_year(), 1)
    on conflict (owner_id, prefix, fy) do update set next_value = invoice_counters.next_value + 1
    returning next_value into v_next;
    v_invoice := coalesce(nullif(v_cs.invoice_prefix, ''), 'INV') || '/' || public.financial_year() || '/' || lpad(v_next::text, 5, '0');
  end if;

  v_label := case _status
    when 'confirmed' then 'Confirmed'
    when 'packed' then 'Packed'
    when 'shipped' then 'Shipped'
    when 'delivered' then 'Delivered'
    when 'cancelled' then 'Cancelled'
    else 'New' end;

  update orders set
    status = _status,
    updated_at = now(),
    confirmed_at = case when _status = 'confirmed' and confirmed_at is null then now() else confirmed_at end,
    shipped_at = case when _status = 'shipped' and shipped_at is null then now() else shipped_at end,
    delivered_at = case when _status = 'delivered' and delivered_at is null then now() else delivered_at end,
    cancelled_at = case when _status = 'cancelled' and cancelled_at is null then now() else cancelled_at end,
    invoice_number = coalesce(v_invoice, invoice_number),
    invoiced_at = case when v_invoice is not null then now() else invoiced_at end
  where id = v_order.id;

  insert into audit_log (owner_id, action, entity, entity_id, details, actor)
  values (v_uid, 'order.' || _status, 'order', v_order.id,
          jsonb_build_object('order_number', v_order.order_number, 'from', v_order.status, 'to', _status),
          v_uid);

  -- tell the customer, if the owner allows it
  if v_order.customer_email is not null and coalesce(v_prefs.customer_email_updates, true) then
    insert into notification_outbox (owner_id, channel, kind, recipient, subject, body, payload, dedupe_key)
    values (v_uid, 'email', 'order_status', v_order.customer_email,
            'Order #' || v_order.order_number || ' is ' || lower(v_label),
            'Hi ' || v_order.customer_name || ', your order #' || v_order.order_number || ' at '
              || coalesce(v_profile.store_name, 'our store') || ' is now ' || lower(v_label) || '.

Thank you for shopping with us.',
            jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number,
                               'store', coalesce(v_profile.store_name, ''), 'status', _status),
            v_order.id || ':email:' || _status)
    on conflict (owner_id, dedupe_key) do nothing;
  end if;

  if v_order.customer_phone is not null and coalesce(v_prefs.customer_whatsapp_updates, false) then
    insert into notification_outbox (owner_id, channel, kind, recipient, subject, body, payload, dedupe_key)
    values (v_uid, 'whatsapp', 'order_status', v_order.customer_phone,
            'Order #' || v_order.order_number,
            'Order #' || v_order.order_number || ' is now ' || lower(v_label) || '.',
            jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number,
                               'store', coalesce(v_profile.store_name, ''), 'status', _status),
            v_order.id || ':whatsapp:' || _status)
    on conflict (owner_id, dedupe_key) do nothing;
  end if;
end
$fn$;

revoke all on function public.set_order_status(uuid, text) from public, anon;
grant execute on function public.set_order_status(uuid, text) to authenticated, service_role;

-- ============ update_order_shipping: courier and tracking details ============
create or replace function public.update_order_shipping(
  _order_id uuid,
  _courier text,
  _tracking_number text,
  _tracking_url text
)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_uid uuid := auth.uid();
  v_found boolean;
begin
  if v_uid is null then raise exception 'NOT_FOUND: Order not found.'; end if;

  update orders set
    courier = nullif(btrim(coalesce(_courier, '')), ''),
    tracking_number = nullif(btrim(coalesce(_tracking_number, '')), ''),
    tracking_url = nullif(btrim(coalesce(_tracking_url, '')), ''),
    updated_at = now()
  where id = _order_id and owner_id = v_uid
  returning true into v_found;

  if not v_found then raise exception 'NOT_FOUND: Order not found.'; end if;

  insert into audit_log (owner_id, action, entity, entity_id, details, actor)
  values (v_uid, 'order.tracking_updated', 'order', _order_id,
          jsonb_build_object('courier', nullif(btrim(coalesce(_courier, '')), ''),
                             'tracking_number', nullif(btrim(coalesce(_tracking_number, '')), '')),
          v_uid);
end
$fn$;

revoke all on function public.update_order_shipping(uuid, text, text, text) from public, anon;
grant execute on function public.update_order_shipping(uuid, text, text, text) to authenticated, service_role;