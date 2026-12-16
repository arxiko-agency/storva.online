-- 0018: Online UPI (Razorpay) + COD checkout, payment verification, refunds, reconciliation,
-- and accurate revenue separation in analytics.
-- Backward-compatible: preserves existing orders (which default to payment_method='cod') and
-- existing 5-argument callers of public.place_order by defaulting _payment_method to 'cod'.

-- 1. Store commerce settings: allow enabling/disabling Online UPI independently of COD
alter table public.store_commerce_settings
  add column if not exists online_upi_enabled boolean not null default true;

create or replace function public.storefront(_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $fn$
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
        'cod_fee', c.cod_fee,
        'cod_max_order', c.cod_max_order,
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
               'available', least(greatest(x.stock, 0), 99)
             ) order by x.title)
      from public.products x
      where x.owner_id = p.id
    ), '[]'::jsonb)
  )
  from public.profiles p
  left join public.store_themes t on t.owner_id = p.id
  left join public.store_commerce_settings c on c.owner_id = p.id
  where p.store_slug = lower(btrim(_slug))
$fn$;

revoke all on function public.storefront(text) from public;
grant execute on function public.storefront(text) to anon, authenticated, service_role;

-- 2. Orders: support 'upi' and 'cod', 'failed' payment status, gateway IDs, and refund tracking
alter table public.orders
  add column if not exists razorpay_order_id text,
  add column if not exists razorpay_payment_id text,
  add column if not exists paid_at timestamp with time zone,
  add column if not exists payment_error text not null default '',
  add column if not exists refunded_amount numeric(12,2) not null default 0,
  add column if not exists payment_reconciled_at timestamp with time zone;

alter table public.orders drop constraint if exists orders_payment_method_check;
alter table public.orders add constraint orders_payment_method_check
  check (payment_method in ('cod', 'upi'));

alter table public.orders drop constraint if exists orders_payment_status_check;
alter table public.orders add constraint orders_payment_status_check
  check (payment_status in ('pending', 'paid', 'failed', 'refunded'));

alter table public.orders drop constraint if exists orders_refunded_amount_check;
alter table public.orders add constraint orders_refunded_amount_check
  check (refunded_amount >= 0);

create unique index if not exists orders_razorpay_order_id_key
  on public.orders (razorpay_order_id) where razorpay_order_id is not null;

create unique index if not exists orders_razorpay_payment_id_key
  on public.orders (razorpay_payment_id) where razorpay_payment_id is not null;

create index if not exists orders_owner_payment_idx
  on public.orders (owner_id, payment_method, payment_status, created_at desc);

-- 3. Order refunds ledger
create table if not exists public.order_refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  razorpay_refund_id text,
  razorpay_payment_id text,
  amount numeric(12,2) not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending', 'processed', 'failed')),
  reason text not null default '',
  idempotency_key text,
  source text not null default 'dashboard' check (source in ('dashboard', 'gateway', 'auto')),
  error text not null default '',
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now()
);

create unique index if not exists order_refunds_rz_refund_id_key
  on public.order_refunds (razorpay_refund_id) where razorpay_refund_id is not null;

create unique index if not exists order_refunds_order_idempotency_key
  on public.order_refunds (order_id, idempotency_key) where idempotency_key is not null;

create index if not exists order_refunds_order_idx
  on public.order_refunds (order_id, created_at desc);

drop trigger if exists order_refunds_set_updated_at on public.order_refunds;
create trigger order_refunds_set_updated_at
  before update on public.order_refunds
  for each row execute function public.set_updated_at();

grant select on public.order_refunds to authenticated;
grant all on public.order_refunds to service_role;
alter table public.order_refunds enable row level security;
drop policy if exists "own order refunds" on public.order_refunds;
create policy "own order refunds" on public.order_refunds
  for select to authenticated using (auth.uid() = owner_id);

-- 4. Merchant new-order notifications: trigger immediately for COD, or on payment verification for UPI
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
  -- Online UPI orders must NOT alert the merchant or count as confirmed before payment is verified.
  if tg_op = 'INSERT' and new.payment_method = 'upi' and new.payment_status <> 'paid' then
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
    raise warning 'new order email queue failed: %', sqlerrm;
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

-- 5. Updated place_order supporting both 'cod' and 'upi' (with default 'cod' for backward compatibility)
drop function if exists public.place_order(text, uuid, jsonb, jsonb, text);

create or replace function public.place_order(
  _slug text,
  _checkout_key uuid,
  _customer jsonb,
  _items jsonb,
  _notes text default '',
  _payment_method text default 'cod'
) returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_owner uuid;
  v_cs store_commerce_settings;
  v_pm text;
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
begin
  select id into v_owner from profiles where store_slug = lower(btrim(_slug));
  if v_owner is null then raise exception 'INVALID: Unknown store.'; end if;
  if _checkout_key is null then raise exception 'INVALID: Missing checkout reference.'; end if;

  v_pm := lower(btrim(coalesce(_payment_method, 'cod')));
  if v_pm not in ('cod', 'upi') then
    raise exception 'INVALID: Unsupported payment method.';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_owner::text));

  -- the same cart submitted twice must not create two orders
  select jsonb_build_object(
           'order_id', o.id,
           'order_number', o.order_number,
           'total', o.total,
           'payment_method', o.payment_method,
           'payment_status', o.payment_status,
           'razorpay_order_id', o.razorpay_order_id,
           'duplicate', true
         )
    into v_dup
  from orders o where o.owner_id = v_owner and o.checkout_key = _checkout_key;
  if v_dup is not null then return v_dup; end if;

  if jsonb_typeof(_items) <> 'array' or jsonb_typeof(_customer) <> 'object' then
    raise exception 'INVALID: The order details are not in the right shape.';
  end if;
  if (select count(*) from jsonb_array_elements(_items)) < 1 then raise exception 'INVALID: Your cart is empty.'; end if;
  if (select count(distinct e->>'product_id') from jsonb_array_elements(_items) e)
     <> (select count(*) from jsonb_array_elements(_items)) then
    raise exception 'INVALID: Your cart contains a duplicate item.';
  end if;

  -- customer details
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
  if length(v_line1) < 5 or length(v_line1) > 200 then raise exception 'INVALID: Enter your delivery address.'; end if;
  if length(v_city) < 2 then raise exception 'INVALID: Enter your city.'; end if;
  if length(v_state) < 2 then raise exception 'INVALID: Enter your state.'; end if;
  if v_pin !~ '^[1-9][0-9]{5}$' then raise exception 'INVALID: Enter a valid 6-digit PIN code.'; end if;
  if length(btrim(coalesce(_notes, ''))) > 500 then raise exception 'INVALID: Your note is too long.'; end if;

  select * into v_cs from store_commerce_settings where owner_id = v_owner;
  v_gst := coalesce(v_cs.gst_enabled, false);
  v_incl := coalesce(v_cs.prices_include_gst, true);
  v_def := coalesce(v_cs.default_gst_rate, 18);

  -- delivery area
  select e into v_region
  from jsonb_array_elements(coalesce(v_cs.regions, '[]'::jsonb)) e
  where lower(btrim(coalesce(e->>'state', ''))) = lower(v_state);
  if v_region is not null then
    v_deliverable := coalesce((v_region->>'deliver')::boolean, true);
  end if;
  if not v_deliverable then raise exception 'UNSERVICEABLE: This store does not deliver to your area yet.'; end if;

  -- first pass: lock the rows, check stock, work out the money
  for v_pid, v_qty in
    select (e->>'product_id')::uuid, coalesce((e->>'quantity')::int, 0) from jsonb_array_elements(_items) e
  loop
    if v_qty < 1 or v_qty > 99 then raise exception 'INVALID: Each item quantity must be between 1 and 99.'; end if;
    select * into v_prod from products where id = v_pid and owner_id = v_owner for update;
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

  -- shipping: the state's own rate when listed, otherwise the flat rate; free above the threshold
  v_shipping := case
    when v_region is not null and v_region ? 'rate' and (v_region->>'rate') is not null
      then (v_region->>'rate')::numeric
    else coalesce(v_cs.shipping_flat_rate, 0)
  end;
  if v_cs.free_shipping_above is not null and v_goods >= v_cs.free_shipping_above then v_shipping := 0; end if;
  v_shipping := round(v_shipping, 2);

  -- payment method eligibility and COD fee
  if v_pm = 'cod' then
    v_cod_fee := coalesce(v_cs.cod_fee, 0);
    v_cod := coalesce(v_cs.cod_enabled, true)
      and coalesce((v_region->>'cod')::boolean, true)
      and (v_cs.cod_max_order is null or v_goods + v_shipping <= v_cs.cod_max_order);
    if v_cod then
      select cod_blocked into v_blocked from customers where owner_id = v_owner and phone = v_phone;
      if coalesce(v_blocked, false) then v_cod := false; end if;
    end if;
    if not v_cod then raise exception 'COD_UNAVAILABLE: Cash on delivery is not available for this order. Please pay online with UPI instead.'; end if;
  else
    if not coalesce(v_cs.online_upi_enabled, true) then
      raise exception 'UPI_UNAVAILABLE: Online UPI payments are not enabled for this store.';
    end if;
    v_cod_fee := 0;
  end if;

  -- GST split: same state means CGST + SGST, anywhere else means IGST
  if v_gst then
    if coalesce(v_cs.business_state, '') <> '' and lower(btrim(v_cs.business_state)) = lower(v_state) then
      v_cgst := round(v_tax / 2, 2);
      v_sgst := round(v_tax - v_cgst, 2);
    else
      v_igst := v_tax;
    end if;
  end if;

  v_total := round(v_goods + v_shipping + v_cod_fee, 2);

  -- customer record: COD orders count immediately; UPI orders increment spend/count only when payment is verified
  insert into customers (owner_id, name, phone, email, address, tags, notes, order_count, total_spent, first_order_at, last_order_at)
  values (v_owner, v_name, v_phone, nullif(v_email, ''),
          jsonb_build_object('line1', v_line1, 'line2', coalesce(_customer->>'line2', ''), 'city', v_city, 'state', v_state, 'pincode', v_pin),
          '{}', '',
          case when v_pm = 'cod' then 1 else 0 end,
          case when v_pm = 'cod' then v_total else 0 end,
          case when v_pm = 'cod' then now() else null end,
          case when v_pm = 'cod' then now() else null end)
  on conflict (owner_id, phone) do update
    set name = excluded.name,
        email = coalesce(nullif(excluded.email, ''), customers.email),
        address = excluded.address,
        erased_at = null,
        order_count = customers.order_count + (case when v_pm = 'cod' then 1 else 0 end),
        total_spent = customers.total_spent + (case when v_pm = 'cod' then v_total else 0 end),
        last_order_at = case when v_pm = 'cod' then now() else customers.last_order_at end,
        first_order_at = case when v_pm = 'cod' then coalesce(customers.first_order_at, now()) else customers.first_order_at end,
        updated_at = now()
  returning id into v_cust;

  v_num := coalesce((select max(order_number) from orders where owner_id = v_owner), 1000) + 1;

  insert into orders (owner_id, order_number, customer_id, customer_name, customer_phone, customer_email,
                      shipping_address, notes, subtotal, taxable_total, tax_total, cgst, sgst, igst,
                      gst_applied, prices_include_gst, shipping_fee, cod_fee, total, quantity,
                      status, payment_method, payment_status, source, checkout_key)
  values (v_owner, v_num, v_cust, v_name, v_phone, nullif(v_email, ''),
          jsonb_build_object('line1', v_line1, 'line2', coalesce(_customer->>'line2', ''), 'city', v_city, 'state', v_state, 'pincode', v_pin),
          btrim(coalesce(_notes, '')), v_goods, v_taxable, v_tax, v_cgst, v_sgst, v_igst,
          v_gst, v_incl, v_shipping, v_cod_fee, v_total, v_units,
          'pending', v_pm, 'pending', 'direct', _checkout_key)
  returning id into v_order;

  -- second pass: write the line items with their own tax detail, and reserve the stock
  for v_pid, v_qty in
    select (e->>'product_id')::uuid, coalesce((e->>'quantity')::int, 0) from jsonb_array_elements(_items) e
  loop
    select * into v_prod from products where id = v_pid and owner_id = v_owner;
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
    update products set stock = stock - v_qty, updated_at = now() where id = v_pid and owner_id = v_owner;
  end loop;

  return jsonb_build_object(
    'order_id', v_order,
    'order_number', v_num,
    'total', v_total,
    'payment_method', v_pm,
    'payment_status', 'pending',
    'razorpay_order_id', null,
    'duplicate', false
  );
end
$fn$;

revoke all on function public.place_order(text, uuid, jsonb, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.place_order(text, uuid, jsonb, jsonb, text, text) to service_role;

-- 6. Server-only Razorpay order attachment & payment state transition RPCs
create or replace function public.attach_razorpay_order(_order_id uuid, _razorpay_order_id text)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
begin
  update orders
  set razorpay_order_id = coalesce(razorpay_order_id, _razorpay_order_id),
      updated_at = now()
  where id = _order_id
    and payment_method = 'upi'
    and payment_status = 'pending';
end
$fn$;

revoke all on function public.attach_razorpay_order(uuid, text) from public, anon, authenticated;
grant execute on function public.attach_razorpay_order(uuid, text) to service_role;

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
begin
  select * into v_order from orders where id = _order_id for update;
  if not found then
    raise exception 'NOT_FOUND: Order not found.';
  end if;

  if v_order.payment_status in ('paid', 'refunded') then
    return jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'total', v_order.total,
      'payment_status', v_order.payment_status,
      'already_paid', true,
      'needs_refund', false
    );
  end if;

  -- If the order was cancelled/expired while payment completed late at the gateway,
  -- record the captured payment and flag it for automatic/manual refund.
  if v_order.status = 'cancelled' or v_order.stock_restored then
    v_needs_refund := true;
  end if;

  update orders
  set payment_status = 'paid',
      paid_at = coalesce(paid_at, now()),
      razorpay_payment_id = coalesce(razorpay_payment_id, _razorpay_payment_id),
      razorpay_order_id = coalesce(razorpay_order_id, _razorpay_order_id),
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
          jsonb_build_object('order_number', v_order.order_number, 'payment_id', _razorpay_payment_id, 'needs_refund', v_needs_refund),
          null);

  return jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'total', v_order.total,
    'payment_status', 'paid',
    'already_paid', false,
    'needs_refund', v_needs_refund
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
begin
  select * into v_order from orders where id = _order_id for update;
  if not found then
    raise exception 'NOT_FOUND: Order not found.';
  end if;

  -- Never downgrade a paid or refunded order to failed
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

  insert into audit_log (owner_id, action, entity, entity_id, details, actor)
  values (v_order.owner_id, 'order.payment_failed', 'order', v_order.id,
          jsonb_build_object('order_number', v_order.order_number, 'reason', left(coalesce(_reason, 'Payment failed'), 200)),
          null);

  return jsonb_build_object('order_id', v_order.id, 'payment_status', 'failed', 'changed', true);
end
$fn$;

revoke all on function public.mark_order_payment_failed(uuid, text, text) from public, anon, authenticated;
grant execute on function public.mark_order_payment_failed(uuid, text, text) to service_role;

-- 7. Merchant action: mark Cash on Delivery payment collected
create or replace function public.mark_cod_collected(_order_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_uid uuid := auth.uid();
  v_order orders;
begin
  if v_uid is null then raise exception 'NOT_FOUND: Order not found.'; end if;

  select * into v_order from orders where id = _order_id and owner_id = v_uid for update;
  if not found then raise exception 'NOT_FOUND: Order not found.'; end if;
  if v_order.payment_method <> 'cod' then raise exception 'INVALID: Only Cash on Delivery orders can be marked collected here.'; end if;
  if v_order.status = 'cancelled' then raise exception 'INVALID: Cancelled orders cannot be marked paid.'; end if;
  if v_order.payment_status = 'paid' then return; end if;

  update orders
  set payment_status = 'paid',
      paid_at = coalesce(paid_at, now()),
      updated_at = now()
  where id = v_order.id;

  insert into audit_log (owner_id, action, entity, entity_id, details, actor)
  values (v_uid, 'order.cod_collected', 'order', v_order.id,
          jsonb_build_object('order_number', v_order.order_number, 'total', v_order.total),
          v_uid);
end
$fn$;

revoke all on function public.mark_cod_collected(uuid) from public, anon;
grant execute on function public.mark_cod_collected(uuid) to authenticated, service_role;

-- 8. Record refund ledger updates and sync order refunded_amount / payment_status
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
  v_refunded numeric;
  v_next_status text;
begin
  select * into v_order from orders where id = _order_id for update;
  if not found then raise exception 'NOT_FOUND: Order not found.'; end if;

  if _razorpay_refund_id is not null then
    select * into v_refund from order_refunds where razorpay_refund_id = _razorpay_refund_id for update;
  end if;
  if v_refund.id is null and _idempotency_key is not null then
    select * into v_refund from order_refunds where order_id = v_order.id and idempotency_key = _idempotency_key for update;
  end if;

  if v_refund.id is not null then
    update order_refunds
    set status = case when v_refund.status = 'processed' then 'processed' else _status end,
        razorpay_refund_id = coalesce(razorpay_refund_id, _razorpay_refund_id),
        razorpay_payment_id = coalesce(razorpay_payment_id, _razorpay_payment_id),
        error = left(coalesce(_error, ''), 300),
        updated_at = now()
    where id = v_refund.id
    returning * into v_refund;
  else
    insert into order_refunds (order_id, owner_id, razorpay_refund_id, razorpay_payment_id, amount, status, reason, idempotency_key, source, error)
    values (v_order.id, v_order.owner_id, _razorpay_refund_id, _razorpay_payment_id, round(_amount, 2), _status,
            left(coalesce(_reason, ''), 200), _idempotency_key, _source, left(coalesce(_error, ''), 300))
    returning * into v_refund;
  end if;

  select coalesce(sum(amount), 0) into v_refunded
  from order_refunds
  where order_id = v_order.id and status = 'processed';

  v_refunded := least(v_order.total, round(v_refunded, 2));
  v_next_status := case
    when v_refunded >= v_order.total and v_order.total > 0 then 'refunded'
    else v_order.payment_status
  end;

  update orders
  set refunded_amount = v_refunded,
      payment_status = v_next_status,
      payment_reconciled_at = now(),
      updated_at = now()
  where id = v_order.id;

  return jsonb_build_object(
    'refund_id', v_refund.id,
    'refunded_amount', v_refunded,
    'payment_status', v_next_status
  );
end
$fn$;

revoke all on function public.record_order_refund(uuid, numeric, text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.record_order_refund(uuid, numeric, text, text, text, text, text, text, text) to service_role;

-- 9. Harden set_order_status: prevent confirming/shipping unpaid UPI orders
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

  if v_order.payment_method = 'upi' and v_order.payment_status <> 'paid' and _status in ('confirmed', 'packed', 'shipped', 'delivered') then
    raise exception 'PAYMENT_REQUIRED: Verify the online UPI payment before confirming or shipping this order.';
  end if;

  select * into v_prefs from notification_preferences where owner_id = v_uid;
  select * into v_cs from store_commerce_settings where owner_id = v_uid;
  select * into v_profile from profiles where id = v_uid;

  if _status = 'cancelled' and not v_order.stock_restored then
    update products p set stock = p.stock + i.quantity, updated_at = now()
    from order_items i
    where i.order_id = v_order.id and i.product_id = p.id and p.owner_id = v_uid;
    update orders set stock_restored = true where id = v_order.id;
  end if;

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

-- 10. Part 3: Accurate revenue separation in analytics_report
create or replace function public.analytics_report(_from text, _to text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_uid uuid := auth.uid();
  v_from date;
  v_to date;
  v_range jsonb;
  v_daily jsonb;
  v_totals jsonb;
  v_funnel jsonb;
  v_sources jsonb;
  v_status jsonb;
  v_top jsonb;
begin
  if v_uid is null then raise exception 'Sign in required'; end if;

  if _from !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or _to !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'INVALID: Pick a start and end date.';
  end if;
  v_from := to_date(_from, 'YYYY-MM-DD');
  v_to := to_date(_to, 'YYYY-MM-DD');
  if v_to < v_from then raise exception 'INVALID: The start date must be before the end date.'; end if;
  if v_to - v_from > 366 then raise exception 'INVALID: A report can cover at most one year.'; end if;

  v_range := jsonb_build_object('from', v_from, 'to', v_to);

  select coalesce(jsonb_agg(jsonb_build_object(
           'day', d::text,
           'visitors', (select count(distinct e.visitor) from store_events e
                         where e.owner_id = v_uid and e.day = d),
           'orders', (select count(*) from orders o
                       where o.owner_id = v_uid and o.payment_status <> 'failed'
                         and (o.created_at at time zone 'utc' + interval '5 hours 30 minutes')::date = d),
           'order_value', coalesce((select sum(o.total) from orders o
                       where o.owner_id = v_uid and o.status <> 'cancelled' and o.payment_status <> 'failed'
                         and (o.created_at at time zone 'utc' + interval '5 hours 30 minutes')::date = d), 0),
           'revenue', coalesce((select sum(
                         case
                           when o.payment_status in ('paid', 'refunded') then
                             greatest(0, o.total - least(o.total, greatest(coalesce(o.refunded_amount, 0), case when o.payment_status = 'refunded' then o.total else 0 end)))
                           else 0
                         end
                       ) from orders o
                       where o.owner_id = v_uid
                         and (o.created_at at time zone 'utc' + interval '5 hours 30 minutes')::date = d), 0)
         ) order by d), '[]'::jsonb)
    into v_daily
  from generate_series(v_from, v_to, interval '1 day') d;

  with scoped as (
    select
      o.*,
      least(o.total, greatest(coalesce(o.refunded_amount, 0), case when o.payment_status = 'refunded' then o.total else 0 end)) as eff_refunded
    from orders o
    where o.owner_id = v_uid
      and (o.created_at at time zone 'utc' + interval '5 hours 30 minutes')::date between v_from and v_to
  ),
  agg as (
    select
      count(*) filter (where payment_status <> 'failed') as orders_cnt,
      count(*) filter (where status = 'cancelled' and payment_status <> 'failed') as cancelled_cnt,
      count(*) filter (where payment_status = 'failed') as failed_cnt,
      count(*) filter (where payment_status = 'pending' and status <> 'cancelled') as pending_cnt,
      count(*) filter (where payment_method = 'cod' and payment_status = 'pending' and status <> 'cancelled') as cod_pending_cnt,
      coalesce(sum(total) filter (where status <> 'cancelled' and payment_status <> 'failed'), 0) as total_order_value,
      coalesce(sum(total) filter (where payment_status in ('paid', 'refunded')), 0) as collected_revenue,
      coalesce(sum(total) filter (where payment_status = 'pending' and status <> 'cancelled'), 0) as pending_payments,
      coalesce(sum(total) filter (where payment_method = 'cod' and payment_status = 'pending' and status <> 'cancelled'), 0) as cod_pending_collections,
      coalesce(sum(total) filter (where payment_method = 'upi' and payment_status = 'pending' and status <> 'cancelled'), 0) as upi_pending_payments,
      coalesce(sum(total) filter (where payment_status = 'failed'), 0) as failed_payments,
      coalesce(sum(total) filter (where status = 'cancelled' and payment_status <> 'failed'), 0) as cancelled_orders_value,
      coalesce(sum(eff_refunded), 0) as refunded_amount,
      coalesce(sum(tax_total) filter (where status <> 'cancelled' and payment_status <> 'failed'), 0) as tax_total,
      coalesce(sum(shipping_fee) filter (where status <> 'cancelled' and payment_status <> 'failed'), 0) as shipping_total,
      coalesce(sum(greatest(0, total - eff_refunded)) filter (where status = 'delivered' and payment_status in ('paid', 'refunded')), 0) as delivered_revenue
    from scoped
  )
  select jsonb_build_object(
           'visitors', coalesce((select count(distinct e.visitor) from store_events e
                                  where e.owner_id = v_uid and e.day between v_from and v_to), 0),
           'orders', a.orders_cnt,
           'cancelled', a.cancelled_cnt,
           'failed_count', a.failed_cnt,
           'pending_count', a.pending_cnt,
           'cod_pending_count', a.cod_pending_cnt,
           'total_order_value', a.total_order_value,
           'collected_revenue', a.collected_revenue,
           'pending_payments', a.pending_payments,
           'cod_pending_collections', a.cod_pending_collections,
           'upi_pending_payments', a.upi_pending_payments,
           'failed_payments', a.failed_payments,
           'cancelled_orders_value', a.cancelled_orders_value,
           'refunded_amount', a.refunded_amount,
           'net_collected_revenue', greatest(0, a.collected_revenue - a.refunded_amount),
           'revenue', greatest(0, a.collected_revenue - a.refunded_amount),
           'tax', a.tax_total,
           'shipping', a.shipping_total,
           'delivered_revenue', a.delivered_revenue,
           'customers', coalesce((select count(*) from customers c where c.owner_id = v_uid and c.erased_at is null
                                  and c.last_order_at is not null
                                  and (c.last_order_at at time zone 'utc' + interval '5 hours 30 minutes')::date between v_from and v_to), 0),
           'repeat_customers', coalesce((select count(*) from customers c where c.owner_id = v_uid and c.erased_at is null
                                  and c.order_count >= 2 and c.last_order_at is not null
                                  and (c.last_order_at at time zone 'utc' + interval '5 hours 30 minutes')::date between v_from and v_to), 0)
         )
    into v_totals
  from agg a;

  select jsonb_build_object(
           'view', coalesce((select count(distinct e.visitor) from store_events e where e.owner_id = v_uid and e.event = 'view' and e.day between v_from and v_to), 0),
           'add_to_cart', coalesce((select count(distinct e.visitor) from store_events e where e.owner_id = v_uid and e.event = 'add_to_cart' and e.day between v_from and v_to), 0),
           'checkout_start', coalesce((select count(distinct e.visitor) from store_events e where e.owner_id = v_uid and e.event = 'checkout_start' and e.day between v_from and v_to), 0),
           'order', coalesce((select count(*) from orders o where o.owner_id = v_uid and o.payment_status <> 'failed'
                                  and (o.created_at at time zone 'utc' + interval '5 hours 30 minutes')::date between v_from and v_to), 0)
         )
    into v_funnel;

  select coalesce(jsonb_agg(jsonb_build_object('source', s.source, 'visitors', s.visitors)
                            order by s.visitors desc), '[]'::jsonb)
    into v_sources
  from (
    select e.source, count(distinct e.visitor) as visitors
    from store_events e
    where e.owner_id = v_uid and e.day between v_from and v_to
    group by e.source
  ) s;

  select coalesce(jsonb_object_agg(o.status, o.n), '{}'::jsonb)
    into v_status
  from (
    select o.status, count(*) as n from orders o
    where o.owner_id = v_uid and o.payment_status <> 'failed'
      and (o.created_at at time zone 'utc' + interval '5 hours 30 minutes')::date between v_from and v_to
    group by o.status
  ) o;

  select coalesce(jsonb_agg(jsonb_build_object('title', t.title, 'units', t.units, 'revenue', t.revenue)
                            order by t.revenue desc), '[]'::jsonb)
    into v_top
  from (
    select i.title, sum(i.quantity) as units, sum(i.line_total) as revenue
    from order_items i
    join orders o on o.id = i.order_id
    where o.owner_id = v_uid
      and o.status <> 'cancelled'
      and o.payment_status <> 'failed'
      and not (o.payment_method = 'upi' and o.payment_status = 'pending')
      and (o.created_at at time zone 'utc' + interval '5 hours 30 minutes')::date between v_from and v_to
    group by i.title
    order by sum(i.line_total) desc
    limit 10
  ) t;

  return jsonb_build_object('range', v_range, 'daily', v_daily, 'totals', v_totals,
                            'funnel', v_funnel, 'sources', v_sources, 'status', v_status,
                            'top_products', v_top);
end
$fn$;

revoke all on function public.analytics_report(text, text) from public, anon;
grant execute on function public.analytics_report(text, text) to authenticated, service_role;
