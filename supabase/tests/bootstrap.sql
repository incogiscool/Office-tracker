-- Test-only stand-in for what Supabase provides, plus assertion helpers.
-- Never applied to a real project.

-- Roles (as on Supabase).
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;

-- Supabase's default privileges: new tables/functions/sequences in public are granted to
-- anon/authenticated/service_role. Migrations must narrow these themselves.
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables    to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

-- auth schema stub.
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;

create table auth.users (
  id                  uuid primary key default gen_random_uuid(),
  email               text,
  raw_user_meta_data  jsonb not null default '{}'::jsonb,
  created_at          timestamptz not null default now()
);

create function auth.uid() returns uuid
language sql stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;
grant execute on function auth.uid() to anon, authenticated, service_role;

-- pg_cron stub (the real extension isn't installed locally).
create schema cron;
create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text);
create function cron.schedule(job_name text, schedule text, command text) returns bigint
language sql as $$
  insert into cron.job (jobname, schedule, command) values (job_name, schedule, command)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command
  returning jobid
$$;

-- ---------------------------------------------------------------------------
-- Test helpers. The existence of this schema also enables `set clocked.now = ...`
-- (see public._now()).
-- ---------------------------------------------------------------------------
create schema clocked_test;
grant usage on schema clocked_test to anon, authenticated, service_role;
create sequence clocked_test.passed;
grant usage, select on sequence clocked_test.passed to anon, authenticated, service_role;

-- Create an auth user (fires the profile trigger). Superuser only.
create function clocked_test.mkuser(p_name text default null, p_meta_key text default 'full_name')
returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into auth.users (email, raw_user_meta_data)
  values (coalesce(lower(p_name), 'anon') || '-' || substr(md5(random()::text), 1, 6) || '@test.local',
          case when p_name is null then '{}'::jsonb else jsonb_build_object(p_meta_key, p_name) end)
  returning id into v;
  return v;
end $$;

-- Act as a signed-in user (like PostgREST: role + JWT sub).
create function clocked_test.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), false);
  perform set_config('role', 'authenticated', false);
end $$;

create function clocked_test.act_as_role(p_role text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', false);
  perform set_config('role', p_role, false);
end $$;

-- Back to the superuser.
create function clocked_test.act_as_admin() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', false);
  perform set_config('role', 'none', false);
end $$;

-- Pin "now" for public._now().
create function clocked_test.at(p_now timestamptz) returns void language plpgsql as $$
begin
  perform set_config('clocked.now', p_now::text, false);
end $$;

create function clocked_test.pass(p_label text) returns void language plpgsql as $$
begin
  perform nextval('clocked_test.passed');
end $$;

create function clocked_test.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is distinct from true then
    raise exception 'FAIL: %', p_label;
  end if;
  perform clocked_test.pass(p_label);
end $$;

create function clocked_test.eq(p_got anyelement, p_want anyelement, p_label text) returns void
language plpgsql as $$
begin
  if p_got is distinct from p_want then
    raise exception 'FAIL: % — got %, want %', p_label, coalesce(p_got::text, 'NULL'), coalesce(p_want::text, 'NULL');
  end if;
  perform clocked_test.pass(p_label);
end $$;

-- Run p_sql as the current role; it must fail with exactly p_message.
create function clocked_test.throws(p_sql text, p_message text, p_label text default null) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm = p_message then
      perform clocked_test.pass(coalesce(p_label, p_message));
      return;
    end if;
    raise exception 'FAIL: % — expected error "%", got "%"', coalesce(p_label, p_sql), p_message, sqlerrm;
  end;
  raise exception 'FAIL: % — expected error "%", but it succeeded', coalesce(p_label, p_sql), p_message;
end $$;

-- Same, but the error message only has to match a LIKE pattern.
create function clocked_test.throws_like(p_sql text, p_pattern text, p_label text default null) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm like p_pattern then
      perform clocked_test.pass(coalesce(p_label, p_pattern));
      return;
    end if;
    raise exception 'FAIL: % — expected error like "%", got "%"', coalesce(p_label, p_sql), p_pattern, sqlerrm;
  end;
  raise exception 'FAIL: % — expected error like "%", but it succeeded', coalesce(p_label, p_sql), p_pattern;
end $$;

grant execute on all functions in schema clocked_test to anon, authenticated, service_role;
revoke execute on function clocked_test.mkuser(text, text) from anon, authenticated, service_role;
