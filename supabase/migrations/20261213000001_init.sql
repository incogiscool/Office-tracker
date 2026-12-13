-- Clocked: schema, RLS, auth trigger. Binding spec: CONTRACT.md.
-- Clients may only SELECT (own profile/visits/push_tokens, own group's groups/offices/memberships).
-- Every write and every cross-user read goes through the security-definer RPCs (000002).

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  name          text not null default 'New player' check (char_length(name) between 1 and 30),
  avatar_emoji  text not null default '🙂' check (char_length(avatar_emoji) between 1 and 16),
  visibility    text not null default 'times' check (visibility in ('times', 'totals')),
  paused_at     timestamptz,
  created_at    timestamptz not null default now()
);

create table public.groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 60),
  owner_id    uuid not null references public.profiles (id) on delete cascade,
  timezone    text not null default 'Asia/Dubai',
  work_days   int[] not null default '{1,2,3,4,5}'
              check (work_days <@ '{1,2,3,4,5,6,7}'::int[]),
  created_at  timestamptz not null default now()
);

create table public.offices (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.groups (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 60),
  lat         float8 not null check (lat between -90 and 90),
  lng         float8 not null check (lng between -180 and 180),
  radius_m    int not null default 150 check (radius_m between 100 and 1000),
  created_at  timestamptz not null default now()
);
create index offices_group_idx on public.offices (group_id);

create table public.memberships (
  group_id   uuid not null references public.groups (id) on delete cascade,
  user_id    uuid not null unique references public.profiles (id) on delete cascade,
  role       text not null default 'member' check (role in ('owner', 'member')),
  joined_at  timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table public.invites (
  code        text primary key check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  group_id    uuid not null references public.groups (id) on delete cascade,
  created_by  uuid not null references public.profiles (id) on delete cascade,
  expires_at  timestamptz not null,
  uses_left   int not null check (uses_left >= 0),
  created_at  timestamptz not null default now()
);
create index invites_group_idx on public.invites (group_id);

create table public.visits (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  office_id    uuid not null references public.offices (id) on delete cascade,
  entered_at   timestamptz not null,
  exited_at    timestamptz,
  source       text not null default 'geofence' check (source in ('geofence', 'manual')),
  auto_closed  boolean not null default false,
  edited       boolean not null default false,
  created_at   timestamptz not null default now(),
  check (exited_at is null or exited_at >= entered_at)
);
create index visits_user_entered_idx on public.visits (user_id, entered_at);
create index visits_office_idx on public.visits (office_id);
-- At most one open visit per user.
create unique index visits_one_open_per_user on public.visits (user_id) where exited_at is null;

create table public.events (
  id               bigserial primary key,
  user_id          uuid not null references public.profiles (id) on delete cascade,
  office_id        uuid not null references public.offices (id) on delete cascade,
  type             text not null check (type in ('enter', 'exit')),
  at               timestamptz not null,
  source           text not null default 'geofence' check (source in ('geofence', 'manual')),
  received_at      timestamptz not null default now(),
  client_event_id  text not null,
  unique (user_id, client_event_id)
);

create table public.push_tokens (
  token       text primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);

-- ---------------------------------------------------------------------------
-- Helpers used by RLS and RPCs
-- ---------------------------------------------------------------------------

-- "Now". Real now() in production. Only when the test-only schema `clocked_test` exists
-- (created by supabase/tests/bootstrap.sql, never by a migration) may the session pin it
-- with `set clocked.now = '...'`. Clients can't create schemas, so they can't move the clock.
create or replace function public._now()
returns timestamptz
language plpgsql
stable
set search_path = public, pg_temp
as $$
begin
  if to_regnamespace('clocked_test') is not null then
    return coalesce(nullif(current_setting('clocked.now', true), '')::timestamptz, now());
  end if;
  return now();
end;
$$;

-- The caller's group id (null if none). Security definer so RLS policies on memberships
-- can use it without recursing into themselves.
create or replace function public._my_group_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select m.group_id from public.memberships m where m.user_id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- Profile row for every new auth user
-- ---------------------------------------------------------------------------

create or replace function public._handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text;
begin
  v_name := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
    'New player'
  );
  insert into public.profiles (id, name)
  values (new.id, left(v_name, 30))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public._handle_new_user();

-- ---------------------------------------------------------------------------
-- RLS: select-only, own rows / own group
-- ---------------------------------------------------------------------------

alter table public.profiles    enable row level security;
alter table public.groups      enable row level security;
alter table public.offices     enable row level security;
alter table public.memberships enable row level security;
alter table public.invites     enable row level security;
alter table public.visits      enable row level security;
alter table public.events      enable row level security;
alter table public.push_tokens enable row level security;

create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));

create policy visits_select_own on public.visits
  for select to authenticated using (user_id = (select auth.uid()));

create policy push_tokens_select_own on public.push_tokens
  for select to authenticated using (user_id = (select auth.uid()));

create policy groups_select_own_group on public.groups
  for select to authenticated using (id = (select public._my_group_id()));

create policy offices_select_own_group on public.offices
  for select to authenticated using (group_id = (select public._my_group_id()));

create policy memberships_select_own_group on public.memberships
  for select to authenticated using (group_id = (select public._my_group_id()));

-- invites, events: no client access at all (RPCs only).

-- Table privileges: Supabase grants ALL to anon/authenticated by default. Narrow to SELECT
-- for authenticated on the readable tables; nothing for anon.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant select on public.profiles, public.groups, public.offices, public.memberships,
                public.visits, public.push_tokens to authenticated;

-- Helper function privileges (Supabase's default privileges grant EXECUTE to anon/authenticated).
revoke execute on function public._now() from public, anon, authenticated;
revoke execute on function public._handle_new_user() from public, anon, authenticated;
revoke execute on function public._my_group_id() from public, anon;
grant execute on function public._my_group_id() to authenticated; -- used inside RLS policies
