-- Product visibility: hidden products stay in the dashboard but disappear from the live storefront
-- and cannot be ordered. Run once in the Supabase SQL editor.
alter table public.products add column if not exists is_active boolean not null default true;
create index if not exists products_owner_active_idx on public.products (owner_id, is_active);

-- Storefront: only active products (same body as 0021, plus the is_active filter).
create or replace function public.storefront(_slug text)
returns jsonb language sql stable security definer set search_path = public as $fn$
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
               'id', x.id, 'title', x.title, 'description', x.description,
               'price', x.price, 'compare_at_price', x.compare_at_price,
               'category', x.category, 'image_path', x.image_path, 'gst_rate', x.gst_rate,
               'available', least(greatest(x.stock, 0), 99)
             ) order by x.title)
      from public.products x
      where x.owner_id = p.id and x.is_active
    ), '[]'::jsonb)
  )
  from public.profiles p
  left join public.store_themes t on t.owner_id = p.id
  left join public.store_commerce_settings c on c.owner_id = p.id
  where lower(btrim(p.store_slug)) = lower(btrim(_slug))
$fn$;
revoke all on function public.storefront(text) from public;
grant execute on function public.storefront(text) to anon, authenticated, service_role;

-- Checkout: block hidden products even if a stale cart still holds them.
create or replace function public.block_inactive_order_items()
returns trigger language plpgsql security definer set search_path = public as $fn$
begin
  -- Only storefront checkouts ('direct'); merchants may still record manual orders.
  if new.product_id is not null
     and exists (select 1 from orders where id = new.order_id and source = 'direct')
     and exists (select 1 from products where id = new.product_id and not is_active) then
    raise exception 'INVALID: One of the items is no longer available.';
  end if;
  return new;
end
$fn$;
drop trigger if exists order_items_block_inactive on public.order_items;
create trigger order_items_block_inactive before insert on public.order_items
  for each row execute function public.block_inactive_order_items();

notify pgrst, 'reload schema';
