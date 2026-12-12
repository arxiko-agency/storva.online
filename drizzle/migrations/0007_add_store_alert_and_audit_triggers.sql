-- ============ activity log: products ============
create or replace function public.audit_product_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if tg_op = 'INSERT' then
    insert into audit_log (owner_id, action, entity, entity_id, details, actor)
    values (new.owner_id, 'products.insert', 'product', new.id,
            jsonb_build_object('title', new.title, 'price', new.price, 'stock', new.stock),
            auth.uid());
  elsif tg_op = 'DELETE' then
    insert into audit_log (owner_id, action, entity, entity_id, details, actor)
    values (old.owner_id, 'products.delete', 'product', old.id,
            jsonb_build_object('title', old.title),
            auth.uid());
  end if;
  return null;
end
$fn$;

drop trigger if exists products_audit on public.products;
create trigger products_audit
  after insert or delete on public.products
  for each row execute function public.audit_product_change();

-- ============ low stock alert ============
create or replace function public.raise_low_stock()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_np notification_preferences;
begin
  -- only when stock actually went down
  if new.stock >= old.stock then return null; end if;

  select * into v_np from notification_preferences where owner_id = new.owner_id;
  if not coalesce(v_np.low_stock_in_app, true) then return null; end if;
  if new.stock > coalesce(v_np.low_stock_threshold, 5) then return null; end if;

  insert into notifications (owner_id, kind, title, body, link)
  values (new.owner_id, 'low_stock',
          'Low stock: ' || new.title,
          case when new.stock = 0
                 then 'This product has sold out. Restock it or hide it from the shop.'
                 else 'Only ' || new.stock || ' left. Restock before it sells out.'
               end,
          '/products');
  return null;
end
$fn$;

drop trigger if exists products_low_stock on public.products;
create trigger products_low_stock
  after update of stock on public.products
  for each row execute function public.raise_low_stock();

-- ============ activity log: customers ============
create or replace function public.audit_customer_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if tg_op = 'UPDATE' and new.cod_blocked is distinct from old.cod_blocked then
    insert into audit_log (owner_id, action, entity, entity_id, details, actor)
    values (new.owner_id,
            case when new.cod_blocked then 'customer.cod_blocked' else 'customer.cod_unblocked' end,
            'customer', new.id,
            jsonb_build_object('name', new.name, 'phone', new.phone),
            auth.uid());
  end if;
  return null;
end
$fn$;

drop trigger if exists customers_audit on public.customers;
create trigger customers_audit
  after update on public.customers
  for each row execute function public.audit_customer_change();

-- ============ new order: in-app alert + queued email to the owner ============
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

  insert into notification_outbox (owner_id, channel, kind, subject, body, payload, dedupe_key)
  values (new.owner_id, 'email', 'new_order',
          'New order #' || new.order_number,
          'A new order has arrived at ' || coalesce(v_profile.store_name, 'your store') || '.',
          jsonb_build_object('order_id', new.id, 'order_number', new.order_number,
                             'store', coalesce(v_profile.store_name, '')),
          new.id || ':new_order')
  on conflict (owner_id, dedupe_key) do nothing;

  return null;
end
$fn$;

drop trigger if exists orders_new_order on public.orders;
create trigger orders_new_order
  after insert on public.orders
  for each row execute function public.raise_new_order();