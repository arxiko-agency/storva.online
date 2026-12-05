-- READ-ONLY check. Paste into the Supabase SQL editor. Changes nothing.
-- Each row says which migration an object belongs to and whether it exists. Apply every migration that has a "MISSING" row
-- (all migrations are written to be re-runnable and never drop tables or delete data).
with checks(migration, kind, name, present) as (
  select * from (values
    ('legacy schema','table','profiles',        to_regclass('public.profiles') is not null),
    ('legacy schema','table','orders',          to_regclass('public.orders') is not null),
    ('legacy schema','table','products',        to_regclass('public.products') is not null),
    ('legacy schema','table','plans',           to_regclass('public.plans') is not null),
    ('0000','column','products.hsn_code',       exists(select 1 from information_schema.columns where table_schema='public' and table_name='products' and column_name='hsn_code')),
    ('0001','table','notifications',            to_regclass('public.notifications') is not null),
    ('0001','table','notification_outbox',      to_regclass('public.notification_outbox') is not null),
    ('0001','table','notification_preferences', to_regclass('public.notification_preferences') is not null),
    ('0002','function','place_order',           exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='place_order')),
    ('0003','function','set_order_status',      exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='set_order_status')),
    ('0004','table','rate_limits',              to_regclass('public.rate_limits') is not null),
    ('0004','table','store_events',             to_regclass('public.store_events') is not null),
    ('0005','function','claim_outbox',          exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='claim_outbox')),
    ('0005','function','prepare_outbox',        exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='prepare_outbox')),
    ('0006','table','store_themes',             to_regclass('public.store_themes') is not null),
    ('0007','trigger','orders_new_order (in-app + email alert)', exists(select 1 from pg_trigger where tgname='orders_new_order' and not tgisinternal)),
    ('0008','trigger','on_auth_user_created',   exists(select 1 from pg_trigger where tgname='on_auth_user_created')),
    ('0009','bucket policy','merchant images read', exists(select 1 from pg_policies where schemaname='storage' and policyname='merchant images read')),
    ('0013','plans seeded (free,growth,pro)',   'plans', (select count(*) from public.plans where id in ('free','growth','pro'))=3),
    ('0013','bucket','product-images',          exists(select 1 from storage.buckets where id='product-images')),
    ('0013','trigger removed','on_auth_user_created_profile (must be absent)', not exists(select 1 from pg_trigger where tgname='on_auth_user_created_profile')),
    ('0014','column','profiles.mobile_verified_at', exists(select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='mobile_verified_at')),
    ('0015','realtime','notifications in supabase_realtime', exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='notifications')),
    ('0016','function','raise_new_order is failure-safe', exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='raise_new_order' and p.prosrc ilike '%new order email queue failed%')),
    ('0015','realtime','orders in supabase_realtime',        exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='orders')),
    -- 0004 FUNCTIONS (rate_limits/store_events above come from 0001/0002, so only these prove 0004 was applied)
    ('0004','function','analytics_report(text,text)',  to_regprocedure('public.analytics_report(text,text)') is not null),
    ('0004','function','analytics_report has exactly one version', (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='analytics_report') = 1),
    ('0004','function','analytics_report: signed-in users may run it', coalesce(has_function_privilege('authenticated', to_regprocedure('public.analytics_report(text,text)')::oid, 'execute'), false)),
    ('0004','function','gst_report(text,text)',        to_regprocedure('public.gst_report(text,text)') is not null),
    ('0004','function','gst_report has exactly one version', (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='gst_report') = 1),
    ('0004','function','track_store_event',            to_regprocedure('public.track_store_event(text,text,text,text,text,uuid)') is not null),
    ('0004','function','hit_rate_limit',               to_regprocedure('public.hit_rate_limit(text,text)') is not null),
    -- columns the analytics report reads
    ('0000','column','orders.tax_total',               exists(select 1 from information_schema.columns where table_schema='public' and table_name='orders' and column_name='tax_total')),
    ('0000','column','orders.shipping_fee',            exists(select 1 from information_schema.columns where table_schema='public' and table_name='orders' and column_name='shipping_fee')),
    ('0000','column','order_items.taxable_value',      exists(select 1 from information_schema.columns where table_schema='public' and table_name='order_items' and column_name='taxable_value')),
    ('legacy schema','column','customers.last_order_at', exists(select 1 from information_schema.columns where table_schema='public' and table_name='customers' and column_name='last_order_at')),
    -- every other database function the dashboard calls
    ('0003','function','update_order_shipping',        (select count(*) > 0 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='update_order_shipping')),
    ('0006','function','storefront',                   (select count(*) > 0 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='storefront')),
    ('0010','function','reserve_ai_request (AI Studio)', (select count(*) > 0 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='reserve_ai_request')),
    ('0010','function','finish_outbox',                (select count(*) > 0 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='finish_outbox')),
    ('0012','function','my_usage (Overview, Billing)', (select count(*) > 0 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='my_usage')),
    ('legacy schema','function','begin_plan_trial',    (select count(*) > 0 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='begin_plan_trial')),
    ('legacy schema','function','erase_customer',      (select count(*) > 0 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='erase_customer')),
    ('legacy schema','function','process_whatsapp_events', (select count(*) > 0 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='process_whatsapp_events')),
    ('legacy schema','function','reconcile_whatsapp_message', (select count(*) > 0 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='reconcile_whatsapp_message')),
    -- latest migration
    ('0017','table','product_categories',              to_regclass('public.product_categories') is not null),
    ('0017','table','store_settings',                  to_regclass('public.store_settings') is not null)
  ) as t(migration, kind, name, present)
)
select migration, kind, name, case when present then 'ok' else 'MISSING' end as status from checks order by migration, name;
