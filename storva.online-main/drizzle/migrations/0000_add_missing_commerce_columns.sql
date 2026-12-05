-- Products: compare-at price, HSN code, GST rate
alter table public.products
  add column if not exists compare_at_price numeric,
  add column if not exists hsn_code text,
  add column if not exists gst_rate numeric;

alter table public.products drop constraint if exists products_compare_at_price_check;
alter table public.products add constraint products_compare_at_price_check
  check (compare_at_price is null or compare_at_price > price);

alter table public.products drop constraint if exists products_hsn_check;
alter table public.products add constraint products_hsn_check
  check (hsn_code is null or hsn_code ~ '^[0-9]{4,8}$');

alter table public.products drop constraint if exists products_gst_rate_check;
alter table public.products add constraint products_gst_rate_check
  check (gst_rate is null or gst_rate in (0, 0.25, 3, 5, 12, 18, 28));

-- Order lines: per-item tax detail
alter table public.order_items
  add column if not exists hsn_code text,
  add column if not exists gst_rate numeric,
  add column if not exists taxable_value numeric not null default 0,
  add column if not exists tax_amount numeric not null default 0;

-- Orders: shipping, COD, GST, invoice and tracking detail
alter table public.orders
  add column if not exists shipping_fee numeric not null default 0,
  add column if not exists cod_fee numeric not null default 0,
  add column if not exists tax_total numeric not null default 0,
  add column if not exists cgst numeric not null default 0,
  add column if not exists sgst numeric not null default 0,
  add column if not exists igst numeric not null default 0,
  add column if not exists gst_applied boolean not null default false,
  add column if not exists prices_include_gst boolean not null default true,
  add column if not exists invoice_number text,
  add column if not exists invoiced_at timestamp with time zone,
  add column if not exists courier text,
  add column if not exists tracking_number text,
  add column if not exists tracking_url text,
  add column if not exists confirmed_at timestamp with time zone,
  add column if not exists shipped_at timestamp with time zone,
  add column if not exists delivered_at timestamp with time zone;

create index if not exists orders_invoice_number_idx on public.orders (invoice_number) where invoice_number is not null;

-- Customers: cash-on-delivery block
alter table public.customers
  add column if not exists cod_blocked boolean not null default false;