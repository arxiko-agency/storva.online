-- ============ 1. store_themes: each store's draft + published design ============
create table if not exists public.store_themes (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  draft jsonb,
  published jsonb,
  published_at timestamp with time zone,
  updated_at timestamp with time zone not null default now()
);
grant select, insert, update, delete on public.store_themes to authenticated;
grant all on public.store_themes to service_role;
alter table public.store_themes enable row level security;
create policy "own theme read" on public.store_themes for select to authenticated using (auth.uid() = owner_id);
create policy "own theme create" on public.store_themes for insert to authenticated with check (auth.uid() = owner_id);
create policy "own theme change" on public.store_themes for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "own theme remove" on public.store_themes for delete to authenticated using (auth.uid() = owner_id);

-- ============ 2. theme_versions: named snapshots of a published design ============
create table if not exists public.theme_versions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  config jsonb not null,
  created_at timestamp with time zone not null default now()
);
create index if not exists theme_versions_owner_created_idx on public.theme_versions (owner_id, created_at desc);
grant select, insert, update, delete on public.theme_versions to authenticated;
grant all on public.theme_versions to service_role;
alter table public.theme_versions enable row level security;
create policy "own versions read" on public.theme_versions for select to authenticated using (auth.uid() = owner_id);
create policy "own versions create" on public.theme_versions for insert to authenticated with check (auth.uid() = owner_id);
create policy "own versions change" on public.theme_versions for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "own versions remove" on public.theme_versions for delete to authenticated using (auth.uid() = owner_id);

-- ============ 3. store_commerce_settings: GST, shipping and COD rules ============
create table if not exists public.store_commerce_settings (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  legal_name text not null default '',
  gstin text,
  business_address text not null default '',
  business_state text not null default '',
  gst_enabled boolean not null default false,
  prices_include_gst boolean not null default true,
  default_gst_rate numeric not null default 18,
  invoice_prefix text not null default 'INV',
  shipping_flat_rate numeric not null default 0,
  free_shipping_above numeric,
  cod_enabled boolean not null default true,
  cod_fee numeric not null default 0,
  cod_max_order numeric,
  regions jsonb not null default '[]'::jsonb,
  updated_at timestamp with time zone not null default now(),
  constraint store_commerce_settings_gstin_check check (gstin is null or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  constraint store_commerce_settings_gst_rate_check check (default_gst_rate in (0, 0.25, 3, 5, 12, 18, 28)),
  constraint store_commerce_settings_prefix_check check (invoice_prefix ~ '^[A-Z0-9-]{1,10}$'),
  constraint store_commerce_settings_money_check check (shipping_flat_rate >= 0 and cod_fee >= 0 and (free_shipping_above is null or free_shipping_above >= 0) and (cod_max_order is null or cod_max_order >= 0)),
  constraint store_commerce_settings_gst_needs_gstin check (not gst_enabled or (gstin is not null and business_state <> ''))
);
grant select, insert, update, delete on public.store_commerce_settings to authenticated;
grant all on public.store_commerce_settings to service_role;
alter table public.store_commerce_settings enable row level security;
create policy "own commerce read" on public.store_commerce_settings for select to authenticated using (auth.uid() = owner_id);
create policy "own commerce create" on public.store_commerce_settings for insert to authenticated with check (auth.uid() = owner_id);
create policy "own commerce change" on public.store_commerce_settings for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "own commerce remove" on public.store_commerce_settings for delete to authenticated using (auth.uid() = owner_id);

-- ============ 4. notifications: in-app alerts for the store owner ============
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null default '',
  link text,
  read_at timestamp with time zone,
  created_at timestamp with time zone not null default now()
);
create index if not exists notifications_owner_created_idx on public.notifications (owner_id, created_at desc);
grant select, update, delete on public.notifications to authenticated;
grant all on public.notifications to service_role;
alter table public.notifications enable row level security;
create policy "own notifications read" on public.notifications for select to authenticated using (auth.uid() = owner_id);
create policy "own notifications mark read" on public.notifications for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "own notifications clear" on public.notifications for delete to authenticated using (auth.uid() = owner_id);

-- ============ 5. notification_preferences: which alerts a owner wants ============
create table if not exists public.notification_preferences (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  new_order_in_app boolean not null default true,
  low_stock_in_app boolean not null default true,
  low_stock_email boolean not null default false,
  low_stock_threshold integer not null default 5 check (low_stock_threshold between 0 and 10000),
  daily_summary_email boolean not null default false,
  customer_email_updates boolean not null default true,
  customer_whatsapp_updates boolean not null default false,
  updated_at timestamp with time zone not null default now()
);
grant select, insert, update on public.notification_preferences to authenticated;
grant all on public.notification_preferences to service_role;
alter table public.notification_preferences enable row level security;
create policy "own prefs read" on public.notification_preferences for select to authenticated using (auth.uid() = owner_id);
create policy "own prefs create" on public.notification_preferences for insert to authenticated with check (auth.uid() = owner_id);
create policy "own prefs change" on public.notification_preferences for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- ============ 6. notification_outbox: email / WhatsApp sends waiting to go ============
create table if not exists public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  channel text not null check (channel in ('email', 'whatsapp')),
  kind text not null,
  recipient text,
  subject text not null default '',
  body text not null default '',
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'skipped')),
  attempts integer not null default 0 check (attempts between 0 and 20),
  next_attempt_at timestamp with time zone not null default now(),
  last_error text,
  sent_at timestamp with time zone,
  dedupe_key text,
  created_at timestamp with time zone not null default now(),
  unique (owner_id, dedupe_key)
);
create index if not exists outbox_due_idx on public.notification_outbox (status, next_attempt_at);
create index if not exists outbox_owner_created_idx on public.notification_outbox (owner_id, created_at desc);
grant select on public.notification_outbox to authenticated;
grant all on public.notification_outbox to service_role;
alter table public.notification_outbox enable row level security;
create policy "own deliveries read" on public.notification_outbox for select to authenticated using (auth.uid() = owner_id);

-- ============ 7. audit_log: who did what in a store ============
create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  action text not null,
  entity text,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  actor uuid,
  created_at timestamp with time zone not null default now()
);
create index if not exists audit_log_owner_created_idx on public.audit_log (owner_id, created_at desc);
grant select on public.audit_log to authenticated;
grant all on public.audit_log to service_role;
alter table public.audit_log enable row level security;
create policy "own activity read" on public.audit_log for select to authenticated using (auth.uid() = owner_id);

-- ============ 8. store_events: cookie-less shop visits for analytics ============
create table if not exists public.store_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  visitor text not null check (visitor ~ '^[0-9a-f]{32}$'),
  event text not null check (event in ('view', 'product_view', 'add_to_cart', 'checkout_start', 'order')),
  source text not null default 'direct',
  path text,
  product uuid,
  day date not null default (((now() at time zone 'utc') + interval '5 hours 30 minutes')::date),
  created_at timestamp with time zone not null default now()
);
create index if not exists store_events_owner_day_idx on public.store_events (owner_id, day);
create index if not exists store_events_owner_event_day_idx on public.store_events (owner_id, event, day);
create index if not exists store_events_owner_visitor_day_idx on public.store_events (owner_id, visitor, day);
grant select on public.store_events to authenticated;
grant all on public.store_events to service_role;
alter table public.store_events enable row level security;
create policy "own events read" on public.store_events for select to authenticated using (auth.uid() = owner_id);

-- ============ 9. invoice_counters: gap-free invoice numbers per store per year ============
create table if not exists public.invoice_counters (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  prefix text not null,
  fy text not null,
  next_value bigint not null default 1 check (next_value > 0),
  primary key (owner_id, prefix, fy)
);
grant all on public.invoice_counters to service_role;
alter table public.invoice_counters enable row level security;