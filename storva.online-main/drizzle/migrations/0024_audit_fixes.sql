-- 0024: security/reliability fixes from the audit.
create table if not exists public.webhook_events (
  event_id text primary key,
  event text not null default '',
  received_at timestamptz not null default now()
);
alter table public.webhook_events enable row level security;
revoke all on public.webhook_events from anon, authenticated;
grant all on public.webhook_events to service_role;

-- place_order: add GST to the total when prices are GST-exclusive; stop anonymous shoppers overwriting existing customer details.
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

  v_total := round(v_goods + (case when v_gst and not v_incl then v_tax else 0 end) + v_shipping + v_cod_fee, 2);

  insert into customers (owner_id, name, phone, email, address, tags, notes, order_count, total_spent, first_order_at, last_order_at)
  values (v_owner, v_name, v_phone, nullif(v_email, ''),
          jsonb_build_object('line1', v_line1, 'line2', coalesce(_customer->>'line2', ''), 'city', v_city, 'state', v_state, 'pincode', v_pin),
          '{}', '',
          case when v_pm = 'cod' then 1 else 0 end,
          case when v_pm = 'cod' then v_total else 0 end,
          case when v_pm = 'cod' then now() else null end,
          case when v_pm = 'cod' then now() else null end)
  on conflict (owner_id, phone) do update
    set name = case when customers.erased_at is not null then excluded.name else customers.name end,
        email = case when customers.erased_at is not null then excluded.email else coalesce(customers.email, nullif(excluded.email, '')) end,
        address = case when customers.erased_at is not null then excluded.address else customers.address end,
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

revoke all on function public.place_order(text, uuid, jsonb, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.place_order(text, uuid, jsonb, jsonb, text, text) to service_role;
