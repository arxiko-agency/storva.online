-- 0019: AI Website Designer sessions, conversation history, quota support, and theme audit history.
-- Backward-compatible and strictly tenant-isolated via owner_id + RLS.

-- 1. AI Design Sessions (per merchant)
create table if not exists public.ai_design_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null default 'New design session',
  snapshot_theme jsonb,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  constraint ai_design_sessions_title_len check (char_length(btrim(title)) between 1 and 120)
);

create index if not exists ai_design_sessions_owner_updated_idx
  on public.ai_design_sessions (owner_id, updated_at desc);

drop trigger if exists ai_design_sessions_set_updated_at on public.ai_design_sessions;
create trigger ai_design_sessions_set_updated_at
  before update on public.ai_design_sessions
  for each row execute function public.set_updated_at();

grant select, insert, update, delete on public.ai_design_sessions to authenticated;
grant all on public.ai_design_sessions to service_role;
alter table public.ai_design_sessions enable row level security;

drop policy if exists "own ai design sessions" on public.ai_design_sessions;
create policy "own ai design sessions" on public.ai_design_sessions
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- 2. AI Design Messages (per session, merchant-isolated)
create table if not exists public.ai_design_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.ai_design_sessions(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null default '',
  has_reference_image boolean not null default false,
  image_kind text check (image_kind is null or image_kind in ('reference', 'banner', 'logo')),
  changes jsonb not null default '[]'::jsonb,
  patch jsonb,
  theme_before jsonb,
  theme_after jsonb,
  ai_request_id uuid references public.ai_requests(id) on delete set null,
  created_at timestamp with time zone not null default now()
);

create index if not exists ai_design_messages_session_created_idx
  on public.ai_design_messages (session_id, created_at asc);

create index if not exists ai_design_messages_owner_idx
  on public.ai_design_messages (owner_id, created_at desc);

grant select, insert, delete on public.ai_design_messages to authenticated;
grant all on public.ai_design_messages to service_role;
alter table public.ai_design_messages enable row level security;

drop policy if exists "own ai design messages" on public.ai_design_messages;
create policy "own ai design messages" on public.ai_design_messages
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- 3. Extend reserve_ai_request to recognize 'website_design' under 'basic_ai'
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

-- 4. Audit trigger when a store theme is published
create or replace function public.audit_store_theme_publish()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if new.published is not null and (tg_op = 'INSERT' or new.published_at is distinct from old.published_at) then
    insert into audit_log (owner_id, action, entity, entity_id, details, actor)
    values (new.owner_id, 'theme.published', 'store_theme', new.owner_id,
            jsonb_build_object('preset', coalesce(new.published->>'preset', 'custom'), 'published_at', new.published_at),
            auth.uid());
  end if;
  return null;
end
$fn$;

drop trigger if exists store_themes_audit_publish on public.store_themes;
create trigger store_themes_audit_publish
  after insert or update of published, published_at on public.store_themes
  for each row execute function public.audit_store_theme_publish();
