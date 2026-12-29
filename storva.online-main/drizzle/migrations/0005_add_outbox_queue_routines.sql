-- ============ claim_outbox: hand out the sends that are due ============
create or replace function public.claim_outbox(_limit integer default 10)
returns setof public.notification_outbox
language plpgsql
security definer
set search_path = public
as $fn$
begin
  return query
  update notification_outbox o
     set status = 'sending',
         attempts = o.attempts + 1,
         next_attempt_at = now() + interval '10 minutes'
   where o.id in (
     select c.id
     from notification_outbox c
     where c.status = 'queued'
       and c.next_attempt_at <= now()
       and c.attempts < 5
     order by c.next_attempt_at
     limit greatest(1, least(coalesce(_limit, 10), 100))
     for update skip locked
   )
   returning o.*;
end
$fn$;

revoke all on function public.claim_outbox(integer) from public, anon, authenticated;
grant execute on function public.claim_outbox(integer) to service_role;

-- ============ finish_outbox: record what happened to a send ============
create or replace function public.finish_outbox(_id uuid, _outcome text, _error text default null)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_row notification_outbox;
begin
  if _outcome not in ('sent', 'skipped', 'failed') then
    raise exception 'INVALID: That delivery result is not recognised.';
  end if;

  select * into v_row from notification_outbox where id = _id for update;
  if not found then raise exception 'NOT_FOUND: That delivery is not in the queue.'; end if;

  if _outcome = 'sent' then
    update notification_outbox
       set status = 'sent', sent_at = now(), last_error = null, next_attempt_at = null
     where id = _id;
  elsif _outcome = 'skipped' then
    update notification_outbox
       set status = 'skipped', last_error = left(coalesce(_error, ''), 500), next_attempt_at = null
     where id = _id;
  elsif v_row.attempts >= 5 then
    update notification_outbox
       set status = 'failed', last_error = left(coalesce(_error, ''), 500), next_attempt_at = null
     where id = _id;
  else
    update notification_outbox
       set status = 'queued',
           last_error = left(coalesce(_error, ''), 500),
           next_attempt_at = now() + make_interval(mins => least(power(2, v_row.attempts)::int, 720))
     where id = _id;
  end if;
end
$fn$;

revoke all on function public.finish_outbox(uuid, text, text) from public, anon, authenticated;
grant execute on function public.finish_outbox(uuid, text, text) to service_role;

-- ============ prepare_outbox: unstick, retire, queue daily summaries ============
create or replace function public.prepare_outbox()
returns integer
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_day date := ((now() at time zone 'utc') + interval '5 hours 30 minutes')::date;
  v_due integer;
  v_cnt integer;
  v_rev numeric;
  r record;
begin
  -- anything still marked in-flight after its guard has passed goes back in the queue
  update notification_outbox
     set status = 'queued', next_attempt_at = now()
   where status = 'sending' and next_attempt_at <= now();

  -- anything that has run out of attempts is retired
  update notification_outbox
     set status = 'failed',
         last_error = coalesce(last_error, 'Gave up after too many attempts.'),
         next_attempt_at = null
   where status = 'queued' and attempts >= 5;

  -- the daily sales summary, once a day, after 9 am India time
  if extract(hour from (now() at time zone 'utc') + interval '5 hours 30 minutes') >= 9 then
    for r in
      select p.id as owner_id, p.store_name
      from profiles p
      join notification_preferences np on np.owner_id = p.id and np.daily_summary_email
      where not exists (
        select 1 from notification_outbox o
        where o.owner_id = p.id and o.dedupe_key = 'daily-summary:' || v_day::text
      )
    loop
      select count(*), coalesce(sum(o.total), 0)::numeric(14, 2)
        into v_cnt, v_rev
      from orders o
      where o.owner_id = r.owner_id
        and o.status <> 'cancelled'
        and (o.created_at at time zone 'utc' + interval '5 hours 30 minutes')::date = v_day - 1;

      insert into notification_outbox (owner_id, channel, kind, subject, body, payload, dedupe_key)
      values (r.owner_id, 'email', 'daily_summary',
              'Your day at ' || r.store_name,
              'Orders yesterday: ' || v_cnt || E'\nRevenue yesterday: ' || v_rev || E'\n\nOpen STORVA to see the details.',
              jsonb_build_object('store', r.store_name, 'orders', v_cnt, 'revenue', v_rev),
              'daily-summary:' || v_day::text);
    end loop;
  end if;

  select count(*) into v_due
  from notification_outbox
  where status = 'queued' and next_attempt_at <= now() and attempts < 5;

  return v_due;
end
$fn$;

revoke all on function public.prepare_outbox() from public, anon, authenticated;
grant execute on function public.prepare_outbox() to service_role;