-- ============ finish_outbox: keep next_attempt_at populated ============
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
       set status = 'sent', sent_at = now(), last_error = null, next_attempt_at = now()
     where id = _id;
  elsif _outcome = 'skipped' then
    update notification_outbox
       set status = 'skipped', last_error = left(coalesce(_error, ''), 500), next_attempt_at = now()
     where id = _id;
  elsif v_row.attempts >= 5 then
    update notification_outbox
       set status = 'failed', last_error = left(coalesce(_error, ''), 500), next_attempt_at = now()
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

-- ============ reserve_ai_request: recognise the price suggestion tool ============
create or replace function public.reserve_ai_request(_kind text, _input jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $fn$
declare
  uid uuid := auth.uid();
  p public.plans;
  cnt integer;
  feature text;
  rid uuid;
begin
  if uid is null then raise exception 'Sign in required'; end if;

  perform pg_advisory_xact_lock(hashtext(uid::text));

  select * into p from plans where id = effective_plan_id(uid);

  feature := case
    when _kind in ('title', 'description', 'seo', 'category', 'pricing') then 'basic_ai'
    when _kind = 'image_extract' then 'image_ai'
    when _kind in ('marketing', 'social') then 'marketing_ai'
    when _kind = 'recommendations' then 'recommendations'
    else null
  end;

  if feature is null then raise exception 'Unknown AI tool'; end if;
  if not p.features ? feature then
    raise exception 'Your plan does not include this AI tool. Upgrade your plan.';
  end if;
  if exists (select 1 from ai_service_state where blocked) then
    raise exception 'AI is paused. The store owner must restore AI access before starting a new request.';
  end if;

  select count(*) into cnt
  from ai_requests
  where owner_id = uid and status in ('success', 'pending') and created_at >= date_trunc('month', now());

  if cnt >= p.ai_limit then
    raise exception 'Monthly AI usage limit reached. Upgrade your plan or wait for next month.';
  end if;

  insert into ai_requests (owner_id, kind, input, status)
  values (uid, _kind, _input, 'pending')
  returning id into rid;

  return rid;
end
$fn$;

revoke all on function public.reserve_ai_request(text, jsonb) from public;
grant execute on function public.reserve_ai_request(text, jsonb) to authenticated, service_role;