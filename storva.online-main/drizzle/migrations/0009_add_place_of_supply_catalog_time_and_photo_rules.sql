-- ============ orders: place of supply ============
alter table public.orders add column if not exists place_of_supply text;
comment on column public.orders.place_of_supply is 'Customer state used as GST place of supply; derived from shipping_address at write time.';

create or replace function public.fill_place_of_supply()
returns trigger
language plpgsql
as $fn$
begin
  new.place_of_supply := nullif(btrim(coalesce(new.shipping_address ->> 'state', '')), '');
  return new;
end
$fn$;

drop trigger if exists orders_fill_place_of_supply on public.orders;
create trigger orders_fill_place_of_supply
  before insert or update of shipping_address on public.orders
  for each row execute function public.fill_place_of_supply();

-- ============ whatsapp: catalog sync time ============
alter table public.whatsapp_connections add column if not exists catalog_synced_at timestamptz;
comment on column public.whatsapp_connections.catalog_synced_at is 'When the product catalog was last pushed to WhatsApp.';

-- ============ product photos: own folder only ============
create policy "product images owner inserts own folder"
on storage.objects for insert to authenticated
with check (bucket_id = 'product-images' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "product images owner reads own folder"
on storage.objects for select to authenticated
using (bucket_id = 'product-images' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "product images owner updates own folder"
on storage.objects for update to authenticated
using (bucket_id = 'product-images' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "product images owner deletes own folder"
on storage.objects for delete to authenticated
using (bucket_id = 'product-images' and (storage.foldername(name))[1] = auth.uid()::text);
