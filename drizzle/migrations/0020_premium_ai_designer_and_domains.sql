-- 0020: Enforce Premium subscription gating on AI Website Designer in reserve_ai_request.
-- Free-plan users retain existing basic AI Studio copy tools (title, description, seo, category, pricing)
-- up to their plan ai_limit, while 'website_design' requires an active/trialing paid plan (Growth/Pro/Enterprise).

create or replace function public.reserve_ai_request(_kind text, _input jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $fn$
declare
  uid uuid := auth.uid();
  eff_plan text;
  p public.plans;
  cnt integer;
  feature text;
  rid uuid;
begin
  if uid is null then raise exception 'Sign in required'; end if;

  perform pg_advisory_xact_lock(hashtext(uid::text));

  eff_plan := effective_plan_id(uid);
  select * into p from plans where id = eff_plan;

  if _kind = 'website_design' and eff_plan = 'free' then
    raise exception 'PREMIUM_REQUIRED: AI Website Designer is a Premium feature. Upgrade to Growth or Pro to use it.';
  end if;

  feature := case
    when _kind in ('title', 'description', 'seo', 'category', 'pricing', 'website_design') then 'basic_ai'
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
