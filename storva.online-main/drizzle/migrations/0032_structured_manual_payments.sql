-- 0032: Structured multi-account merchant bank transfer + custom manual method QR
-- Safe, idempotent, non-destructive: preserves all existing bank accounts and instructions.

-- 1. Multi-account structured payout / bank-transfer table
create table if not exists public.merchant_payout_bank_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  account_holder_name text not null default '',
  bank_name text not null default '',
  account_number text not null default '',
  account_number_last4 text not null default '',
  ifsc_code text not null default '',
  account_type text not null default 'savings',
  branch text not null default '',
  upi_id text,
  instructions text not null default '',
  is_default boolean not null default false,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  constraint merchant_payout_bank_account_number_check
    check (account_number = '' or account_number ~ '^[0-9]{6,18}$'),
  constraint merchant_payout_bank_ifsc_check
    check (ifsc_code = '' or ifsc_code ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
  constraint merchant_payout_bank_type_check
    check (account_type in ('savings', 'current'))
);

create index if not exists merchant_payout_bank_accounts_owner_idx
  on public.merchant_payout_bank_accounts (owner_id, is_default desc, created_at asc);

create unique index if not exists merchant_payout_bank_accounts_default_idx
  on public.merchant_payout_bank_accounts (owner_id)
  where is_default = true;

drop trigger if exists merchant_payout_bank_accounts_set_updated_at on public.merchant_payout_bank_accounts;
create trigger merchant_payout_bank_accounts_set_updated_at
  before update on public.merchant_payout_bank_accounts
  for each row execute function public.set_updated_at();

grant select, insert, update, delete on public.merchant_payout_bank_accounts to authenticated;
grant all on public.merchant_payout_bank_accounts to service_role;

alter table public.merchant_payout_bank_accounts enable row level security;
drop policy if exists "own payout bank accounts" on public.merchant_payout_bank_accounts;
create policy "own payout bank accounts" on public.merchant_payout_bank_accounts
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- Backfill existing single-row bank accounts into structured multi-account table safely
insert into public.merchant_payout_bank_accounts (
  owner_id,
  account_holder_name,
  bank_name,
  account_number,
  account_number_last4,
  ifsc_code,
  account_type,
  branch,
  upi_id,
  instructions,
  is_default
)
select
  b.owner_id,
  b.account_holder_name,
  b.bank_name,
  b.account_number,
  b.account_number_last4,
  b.ifsc_code,
  'savings',
  '',
  b.upi_id,
  coalesce(c.bank_transfer_instructions, ''),
  true
from public.merchant_bank_accounts b
left join public.store_commerce_settings c on c.owner_id = b.owner_id
where b.account_number <> ''
  and b.ifsc_code <> ''
  and not exists (
    select 1 from public.merchant_payout_bank_accounts m where m.owner_id = b.owner_id
  );

-- 2. Custom manual method optional QR column on store_commerce_settings
alter table public.store_commerce_settings
  add column if not exists custom_method_qr_url text not null default '';

-- 3. Update storefront RPC to include custom_method_qr_url cleanly (never exposing raw bank secrets)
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
        'cod_min_order', c.cod_min_order,
        'cod_max_order', c.cod_max_order,
        'cod_pincodes', coalesce(c.cod_pincodes, array[]::text[]),
        'bank_transfer_enabled', coalesce(c.bank_transfer_enabled, false),
        'bank_transfer_instructions', coalesce(c.bank_transfer_instructions, ''),
        'custom_method_enabled', coalesce(c.custom_method_enabled, false),
        'custom_method_name', coalesce(c.custom_method_name, ''),
        'custom_method_instructions', coalesce(c.custom_method_instructions, ''),
        'custom_method_qr_url', coalesce(c.custom_method_qr_url, ''),
        'payment_capture_method', coalesce(c.payment_capture_method, 'automatic'),
        'payment_currency', coalesce(c.payment_currency, 'INR'),
        'payment_timeout_minutes', coalesce(c.payment_timeout_minutes, 30),
        'refund_policy', coalesce(c.refund_policy, ''),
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
               'is_featured', coalesce(x.is_featured, false),
               'sort_order', coalesce(x.sort_order, 0),
               'is_sample', coalesce(x.is_sample, false),
               'available', least(greatest(x.stock, 0), 99)
             ) order by coalesce(x.is_featured, false) desc, coalesce(x.sort_order, 0) asc, x.title asc)
      from public.products x
      where x.owner_id = p.id
        and coalesce(x.is_active, true) = true
    ), '[]'::jsonb)
  )
  from public.profiles p
  left join public.store_themes t on t.owner_id = p.id
  left join public.store_commerce_settings c on c.owner_id = p.id
  where lower(btrim(p.store_slug)) = lower(btrim(_slug))
$fn$;
revoke all on function public.storefront(text) from public;
grant execute on function public.storefront(text) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
