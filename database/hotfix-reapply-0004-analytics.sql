-- ============================================================================================================
-- STORVA repair: "Could not find the function public.analytics_report(_from, _to) in the schema cache"
-- ============================================================================================================
-- WHY IT HAPPENS
--   The app calls public.analytics_report(_from text, _to text) (Overview + Analytics) and gst_report (GST exports).
--   They are created ONLY by migration 0004. `store_events` (0001) and `rate_limits` (0002) are created earlier, so
--   the old verify-schema.sql check for "0004" could say "ok" while 0004's functions were never applied.
--   The same migration also creates track_store_event (visit counting) and hit_rate_limit (checkout/track limits).
--
-- WHAT THIS FILE DOES
--   1. Re-runs migration 0004 exactly as written (every statement is "create or replace" + revoke/grant: safe to re-run,
--      creates no tables, deletes no data, changes no rows).
--   2. Tells the API (PostgREST) to reload its schema cache, so the functions are found immediately.
--
-- HOW TO USE (Supabase / Lovable Cloud SQL editor, as the project owner)
--   a) Run database/verify-schema.sql first and read the MISSING rows. If anything from 0000-0003 is MISSING, apply
--      that migration first (in numeric order), then come back here.
--   b) Paste this whole file and run it.
--   c) Run database/verify-schema.sql again: every 0004 row must say ok.
--   d) Reload the dashboard > Analytics.
--
-- IF verify-schema.sql SHOWS "analytics_report has exactly one version" = MISSING (two versions)
--   An older copy `analytics_report(date, date)` (from database/superseded-auth-zip-migrations) is still installed, and the
--   API cannot choose between the two ("Could not choose the best candidate function"). Only then, run these two lines
--   once (they remove only the superseded date-typed copies; the current text-typed ones from below stay):
--     -- drop function if exists public.analytics_report(date, date);
--     -- drop function if exists public.gst_report(date, date);
-- ============================================================================================================

-- ============ track_store_event: cookie-less shop visits ============
create or replace function public.track_store_event(
  _slug text,
  _fingerprint text,
  _event text,
  _source text default 'direct',
  _path text default '/',
  _product uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_owner uuid;
  v_day date := (((now() at time zone 'utc') + interval '5 hours 30 minutes')::date);
  v_visitor text;
begin
  if _event not in ('view', 'product_view', 'add_to_cart', 'checkout_start', 'order') then
    raise exception 'INVALID: That visit type is not recognised.';
  end if;

  select id into v_owner from profiles where store_slug = lower(btrim(_slug));
  if v_owner is null then raise exception 'INVALID: Unknown store.'; end if;

  -- a daily-rotating anonymous code: no IP, no cookie, no device fingerprint is stored
  v_visitor := md5(coalesce(_fingerprint, '') || '|' || v_day::text || '|storva-visitor-salt');

  insert into store_events (owner_id, visitor, event, source, path, product, day)
  values (v_owner, v_visitor, _event,
          left(coalesce(nullif(btrim(_source), ''), 'direct'), 60),
          left(coalesce(_path, '/'), 200),
          _product,
          v_day);
end
$fn$;

revoke all on function public.track_store_event(text, text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.track_store_event(text, text, text, text, text, uuid) to service_role;

-- ============ hit_rate_limit: per-device attempt counts ============
create or replace function public.hit_rate_limit(_bucket text, _subject text)
returns boolean
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_window bigint := floor(extract(epoch from now()) / 600)::bigint;
  v_hits integer;
  v_allowed integer := case _bucket when 'checkout' then 10 when 'track' then 120 else 30 end;
begin
  insert into rate_limits (bucket, subject, window_key, hits)
  values (_bucket, left(coalesce(_subject, ''), 200), v_window, 1)
  on conflict (bucket, subject, window_key) do update
    set hits = rate_limits.hits + 1
  returning hits into v_hits;

  return v_hits <= v_allowed;
end
$fn$;

revoke all on function public.hit_rate_limit(text, text) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, text) to service_role;

-- ============ analytics_report: the owner's own shop analytics ============
create or replace function public.analytics_report(_from text, _to text)
returns jsonb
language plpgsql
stable
security definer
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
                       where o.owner_id = v_uid
                         and (o.created_at at time zone 'utc' + interval '5 hours 30 minutes')::date = d),
           'revenue', coalesce((select sum(o.total) from orders o
                       where o.owner_id = v_uid and o.status <> 'cancelled'
                         and (o.created_at at time zone 'utc' + interval '5 hours 30 minutes')::date = d), 0)
         ) order by d), '[]'::jsonb)
    into v_daily
  from generate_series(v_from, v_to, interval '1 day') d;

  select jsonb_build_object(
           'visitors', coalesce((select count(distinct e.visitor) from store_events e
                                  where e.owner_id = v_uid and e.day between v_from and v_to), 0),
           'orders', coalesce((select count(*) from orders o where o.owner_id = v_uid
                                  and (o.created_at at time zone 'utc' + interval '5 hours 30 minutes')::date between v_from and v_to), 0),
           'cancelled', coalesce((select count(*) from orders o where o.owner_id = v_uid and o.status = 'cancelled'
                                  and (o.created_at at time zone 'utc' + interval '5 hours 30 minutes')::date between v_from and v_to), 0),
           'revenue', coalesce((select sum(o.total) from orders o where o.owner_id = v_uid and o.status <> 'cancelled'
                                  and (o.created_at at time zone 'utc' + interval '5 hours 30 minutes')::date between v_from and v_to), 0),
           'tax', coalesce((select sum(o.tax_total) from orders o where o.owner_id = v_uid and o.status <> 'cancelled'
                                  and (o.created_at at time zone 'utc' + interval '5 hours 30 minutes')::date between v_from and v_to), 0),
           'shipping', coalesce((select sum(o.shipping_fee) from orders o where o.owner_id = v_uid and o.status <> 'cancelled'
                                  and (o.created_at at time zone 'utc' + interval '5 hours 30 minutes')::date between v_from and v_to), 0),
           'delivered_revenue', coalesce((select sum(o.total) from orders o where o.owner_id = v_uid and o.status = 'delivered'
                                  and (o.created_at at time zone 'utc' + interval '5 hours 30 minutes')::date between v_from and v_to), 0),
           'customers', coalesce((select count(*) from customers c where c.owner_id = v_uid and c.erased_at is null
                                  and c.last_order_at is not null
                                  and (c.last_order_at at time zone 'utc' + interval '5 hours 30 minutes')::date between v_from and v_to), 0),
           'repeat_customers', coalesce((select count(*) from customers c where c.owner_id = v_uid and c.erased_at is null
                                  and c.order_count >= 2 and c.last_order_at is not null
                                  and (c.last_order_at at time zone 'utc' + interval '5 hours 30 minutes')::date between v_from and v_to), 0)
         )
    into v_totals;

  select jsonb_build_object(
           'view', coalesce((select count(distinct e.visitor) from store_events e where e.owner_id = v_uid and e.event = 'view' and e.day between v_from and v_to), 0),
           'add_to_cart', coalesce((select count(distinct e.visitor) from store_events e where e.owner_id = v_uid and e.event = 'add_to_cart' and e.day between v_from and v_to), 0),
           'checkout_start', coalesce((select count(distinct e.visitor) from store_events e where e.owner_id = v_uid and e.event = 'checkout_start' and e.day between v_from and v_to), 0),
           'order', coalesce((select count(*) from orders o where o.owner_id = v_uid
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
    where o.owner_id = v_uid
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
    where o.owner_id = v_uid and o.status <> 'cancelled'
      and (o.created_at at time zone 'utc' + interval '5 hours 30 minutes')::date between v_from and v_to
    group by i.title
    order by sum(i.line_total) desc
    limit 10
  ) t;

  return jsonb_build_object('range', v_range, 'daily', v_daily, 'totals', v_totals,
                            'funnel', v_funnel, 'sources', v_sources, 'status', v_status,
                            'top_products', v_top);
end
$fn$;

revoke all on function public.analytics_report(text, text) from public, anon;
grant execute on function public.analytics_report(text, text) to authenticated, service_role;

-- ============ gst_report: invoices and HSN totals for the tax period ============
create or replace function public.gst_report(_from text, _to text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_uid uuid := auth.uid();
  v_from date;
  v_to date;
  v_invoices jsonb;
  v_hsn jsonb;
begin
  if v_uid is null then raise exception 'Sign in required'; end if;

  if _from !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or _to !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'INVALID: Pick a start and end date.';
  end if;
  v_from := to_date(_from, 'YYYY-MM-DD');
  v_to := to_date(_to, 'YYYY-MM-DD');
  if v_to < v_from then raise exception 'INVALID: The start date must be before the end date.'; end if;
  if v_to - v_from > 366 then raise exception 'INVALID: A report can cover at most one year.'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'invoice_number', o.invoice_number,
           'invoiced_at', o.invoiced_at,
           'order_number', o.order_number,
           'customer', o.customer_name,
           'place_of_supply', o.shipping_address->>'state',
           'taxable', o.taxable_total,
           'cgst', o.cgst,
           'sgst', o.sgst,
           'igst', o.igst,
           'shipping', o.shipping_fee,
           'cod_fee', o.cod_fee,
           'total', o.total,
           'status', o.status) order by o.invoice_number), '[]'::jsonb)
    into v_invoices
  from orders o
  where o.owner_id = v_uid and o.invoice_number is not null
    and (o.created_at at time zone 'utc' + interval '5 hours 30 minutes')::date between v_from and v_to;

  select coalesce(jsonb_agg(jsonb_build_object(
           'hsn', h.hsn, 'rate', h.rate, 'quantity', h.quantity, 'taxable', h.taxable, 'tax', h.tax)
           order by h.hsn), '[]'::jsonb)
    into v_hsn
  from (
    select coalesce(i.hsn_code, '') as hsn, coalesce(i.gst_rate, 0) as rate,
           sum(i.quantity) as quantity, sum(i.taxable_value) as taxable, sum(i.tax_amount) as tax
    from order_items i
    join orders o on o.id = i.order_id
    where o.owner_id = v_uid and o.status <> 'cancelled'
      and (o.created_at at time zone 'utc' + interval '5 hours 30 minutes')::date between v_from and v_to
    group by 1, 2
  ) h;

  return jsonb_build_object('invoices', v_invoices, 'hsn', v_hsn);
end
$fn$;

revoke all on function public.gst_report(text, text) from public, anon;
grant execute on function public.gst_report(text, text) to authenticated, service_role;


-- ============ make the API see the functions right away ============
notify pgrst, 'reload schema';
