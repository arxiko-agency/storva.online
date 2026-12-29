-- 0021: Merchant bank account linking (tenant-isolated) + International & PayPal payment options.
-- Additive & backward-compatible: existing profiles, commerce settings, and orders are preserved.

-- 1. Merchant bank accounts (strictly isolated per merchant; never exposed in public storefront RPC)
create table if not exists public.merchant_bank_accounts (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  account_holder_name text not null default '',
  account_number text not null default '',
  account_number_last4 text not null default '',
  ifsc_code text not null default '',
  bank_name text not null default '',
  upi_id text,
  updated_at timestamp with time zone not null default now(),
  constraint merchant_bank_account_number_check
    check (account_number = '' or account_number ~ '^[0-9]{6,18}$'),
  constraint merchant_bank_ifsc_check
    check (ifsc_code = '' or ifsc_code ~ '^[A-Z]{4}0[A-Z0-9]{6}$')
);

drop trigger if exists merchant_bank_accounts_set_updated_at on public.merchant_bank_accounts;
create trigger merchant_bank_accounts_set_updated_at
  before update on public.merchant_bank_accounts
  for each row execute function public.set_updated_at();

grant select, insert, update on public.merchant_bank_accounts to authenticated;
grant all on public.merchant_bank_accounts to service_role;

alter table public.merchant_bank_accounts enable row level security;
drop policy if exists "own merchant bank account" on public.merchant_bank_accounts;
create policy "own merchant bank account" on public.merchant_bank_accounts
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- 2. Extend store_commerce_settings with international & PayPal flags
alter table public.store_commerce_settings
  add column if not exists international_payments_enabled boolean not null default false,
  add column if not exists paypal_enabled boolean not null default false,
  add column if not exists international_currency text not null default 'USD';

alter table public.store_commerce_settings drop constraint if exists store_commerce_settings_intl_currency_check;
alter table public.store_commerce_settings add constraint store_commerce_settings_intl_currency_check
  check (international_currency in ('USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD'));

-- 3. Allow 'international' and 'paypal' alongside 'cod' and 'upi' on orders
alter table public.orders drop constraint if exists orders_payment_method_check;
alter table public.orders add constraint orders_payment_method_check
  check (payment_method in ('cod', 'upi', 'international', 'paypal'));

-- 4. Update public.storefront(_slug) to expose only public payment availability flags (never bank info)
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
        'international_payments_enabled', coalesce(c.international_payments_enabled, false),
        'paypal_enabled', coalesce(c.paypal_enabled, false),
        'international_currency', coalesce(c.international_currency, 'USD'),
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

-- 5. Defer notifications on ALL unpaid online payment methods (upi, international, paypal) until verified paid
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
  if tg_op = 'INSERT' and new.payment_method in ('upi', 'international', 'paypal') and new.payment_status <> 'paid' then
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

-- 6. Update place_order to validate and accept 'cod', 'upi', 'international', and 'paypal'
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
  if v_pm not in ('cod', 'upi', 'international', 'paypal') then
    raise exception 'INVALID: Unsupported payment method.';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_owner::text));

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

  select e into v_region
  from jsonb_array_elements(coalesce(v_cs.regions, '[]'::jsonb)) e
  where lower(btrim(coalesce(e->>'state', ''))) = lower(v_state);
  if v_region is not null then
    v_deliverable := coalesce((v_region->>'deliver')::boolean, true);
  end if;
  if not v_deliverable then raise exception 'UNSERVICEABLE: This store does not deliver to your area yet.'; end if;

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

  v_shipping := case
    when v_region is not null and v_region ? 'rate' and (v_region->>'rate') is not null
      then (v_region->>'rate')::numeric
    else coalesce(v_cs.shipping_flat_rate, 0)
  end;
  if v_cs.free_shipping_above is not null and v_goods >= v_cs.free_shipping_above then v_shipping := 0; end if;
  v_shipping := round(v_shipping, 2);

  if v_pm = 'cod' then
    v_cod_fee := coalesce(v_cs.cod_fee, 0);
    v_cod := coalesce(v_cs.cod_enabled, true)
      and coalesce((v_region->>'cod')::boolean, true)
      and (v_cs.cod_max_order is null or v_goods + v_shipping <= v_cs.cod_max_order);
    if v_cod then
      select cod_blocked into v_blocked from customers where owner_id = v_owner and phone = v_phone;
      if coalesce(v_blocked, false) then v_cod := false; end if;
    end if;
    if not v_cod then raise exception 'COD_UNAVAILABLE: Cash on delivery is not available for this order.'; end if;
  elsif v_pm = 'upi' then
    if not coalesce(v_cs.online_upi_enabled, true) then
      raise exception 'UPI_UNAVAILABLE: Online UPI payments are not enabled for this store.';
    end if;
    v_cod_fee := 0;
  elsif v_pm = 'international' then
    if not coalesce(v_cs.international_payments_enabled, false) then
      raise exception 'INTL_UNAVAILABLE: International payments are not enabled for this store.';
    end if;
    v_cod_fee := 0;
  elsif v_pm = 'paypal' then
    if not coalesce(v_cs.paypal_enabled, false) then
      raise exception 'PAYPAL_UNAVAILABLE: PayPal checkout is not enabled for this store.';
    end if;
    v_cod_fee := 0;
  end if;

  if v_gst then
    if coalesce(v_cs.business_state, '') <> '' and lower(btrim(v_cs.business_state)) = lower(v_state) then
      v_cgst := round(v_tax / 2, 2);
      v_sgst := round(v_tax - v_cgst, 2);
    else
      v_igst := v_tax;
    end if;
  end if;

  v_total := round(v_goods + v_shipping + v_cod_fee, 2);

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

  for v_pid, v_qty in
    select (e->>'product_id')::uuid, coalesce((e->>'quantity')::int, 0) from jsonb_array_elements(_items) e
  loop
    select * into v_prod from products where id = v_pid and owner_id = v_owner;
    update products set stock = stock - v_qty, updated_at = now() where id = v_pid and owner_id = v_owner;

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

    insert into order_items (order_id, product_id, title, unit_price, quantity, line_total, hsn_code, gst_rate, taxable_value, tax_amount)
    values (v_order, v_pid, v_prod.title, v_prod.price, v_qty, v_line, v_prod.hsn_code, v_rate, v_lt, v_tx);
  end loop;

  perform record_usage(v_owner, 'orders', 1);

  return jsonb_build_object(
    'order_id', v_order,
    'order_number', v_num,
    'total', v_total,
    'payment_method', v_pm,
    'payment_status', 'pending',
    'duplicate', false
  );
end
$fn$;

revoke all on function public.place_order(text, uuid, jsonb, jsonb, text, text) from public;
grant execute on function public.place_order(text, uuid, jsonb, jsonb, text, text) to service_role;

-- 7. Update analytics_report so pending online total counts upi, international, and paypal together
-- (Uses same clean definition from 0018 with payment_method in ('upi','international','paypal') for pending online metrics)
create or replace function public.analytics_report(_from text, _to text)
returns jsonb
language plpgsql
stable
security invoker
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
      coalesce(sum(total) filter (where payment_method in ('upi', 'international', 'paypal') and payment_status = 'pending' and status <> 'cancelled'), 0) as upi_pending_payments,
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
      and o.payment_status in ('paid', 'refunded')
      and (o.created_at at time zone 'utc' + interval '5 hours 30 minutes')::date between v_from and v_to
    group by i.title
    order by revenue desc
    limit 10
  ) t;

  return jsonb_build_object(
    'range', v_range,
    'daily', v_daily,
    'totals', v_totals,
    'funnel', v_funnel,
    'sources', v_sources,
    'status', v_status,
    'top_products', v_top
  );
end
$fn$;

revoke all on function public.analytics_report(text, text) from public;
grant execute on function public.analytics_report(text, text) to authenticated, service_role;
