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