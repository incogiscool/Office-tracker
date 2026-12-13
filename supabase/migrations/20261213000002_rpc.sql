-- Clocked: stats core + RPCs. Binding spec: CONTRACT.md (Rules + RPCs).
-- Errors: `raise exception '<code>'` — the message IS the code the app matches on.
-- Every function: security definer (owner: postgres), search_path = public, pg_temp.
-- "Now" is public._now() (= now() in production; pinnable in tests only, see 000001).

-- ===========================================================================
-- Small internal helpers
-- ===========================================================================

create or replace function public._require_uid()
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v uuid := auth.uid();
begin
  if v is null then
    raise exception 'not_authenticated';
  end if;
  return v;
end;
$$;

create or replace function public._valid_timezone(p_tz text)
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select p_tz is not null and exists (select 1 from pg_catalog.pg_timezone_names t where t.name = p_tz);
$$;

-- Owner check: returns the caller's group id, or raises not_owner.
create or replace function public._require_owner()
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_gid uuid;
begin
  select m.group_id into v_gid
  from public.memberships m
  where m.user_id = public._require_uid() and m.role = 'owner';
  if v_gid is null then
    raise exception 'not_owner';
  end if;
  return v_gid;
end;
$$;

-- Close a user's open visit (optionally only at a given group's offices) at p_at.
create or replace function public._close_open_visit(p_user uuid, p_at timestamptz, p_group uuid default null)
returns void
language sql
volatile
security definer
set search_path = public, pg_temp
as $$
  update public.visits v
     set exited_at = greatest(p_at, v.entered_at)
   where v.user_id = p_user
     and v.exited_at is null
     and (p_group is null
          or exists (select 1 from public.offices o where o.id = v.office_id and o.group_id = p_group));
$$;

-- record_event's answer: { status, visit_id, paused }.
create or replace function public._track_status(p_user uuid)
returns jsonb
language sql
volatile
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'status',   case when ov.id is null then 'outside' else 'inside' end,
    'visit_id', ov.id,
    'paused',   p.paused_at is not null)
  from public.profiles p
  left join public.visits ov on ov.user_id = p.id and ov.exited_at is null
  where p.id = p_user;
$$;

-- ===========================================================================
-- Stats core (computed from visits; nothing stored)
-- ===========================================================================

-- Per member, per local day: seconds in office, first in, last out, edited, auto_closed.
--  * Only visits at the group's offices by current members.
--  * Visits are split at local midnight (group timezone).
--  * A closed visit shorter than 3 min is ignored; an open visit counts up to p_now.
--  * first_in = earliest real entered_at that day; last_out = latest real exited_at that day
--    from a non-auto-closed visit, null if none or if the user was still inside at the end
--    of the day (or still inside now).
--  * Only days with seconds > 0, within [p_from, p_to].
--  * As-of p_now: anything after p_now is treated as not having happened yet.
create or replace function public._day_stats(
  p_group uuid, p_from date, p_to date, p_now timestamptz default public._now())
returns table (
  user_id uuid, day date, seconds bigint, first_in timestamptz, last_out timestamptz,
  edited boolean, auto_closed boolean)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with g as (
    select gr.timezone as tz from public.groups gr where gr.id = p_group
  ),
  v as (
    select vi.user_id, vi.entered_at, vi.edited, vi.auto_closed,
           case when vi.exited_at <= p_now then vi.exited_at end as exited_at
    from public.visits vi
    join public.offices o      on o.id = vi.office_id and o.group_id = p_group
    join public.memberships m  on m.user_id = vi.user_id and m.group_id = p_group
    where vi.entered_at < p_now
  ),
  v2 as (
    select v.*, coalesce(v.exited_at, p_now) as eff_end
    from v
    where v.exited_at is null or v.exited_at - v.entered_at >= interval '3 minutes'
  ),
  pieces as (
    select v2.user_id, d.day, v2.entered_at, v2.exited_at, v2.edited, v2.auto_closed, v2.eff_end,
           greatest(v2.entered_at, d.day::timestamp at time zone g.tz)       as ps,
           least(v2.eff_end, (d.day + 1)::timestamp at time zone g.tz)       as pe,
           (d.day + 1)::timestamp at time zone g.tz                          as day_end
    from v2
    cross join g
    cross join lateral (
      select gs::date as day
      from generate_series((v2.entered_at at time zone g.tz)::date::timestamp,
                           (v2.eff_end   at time zone g.tz)::date::timestamp,
                           interval '1 day') gs
    ) d
  )
  select p.user_id,
         p.day,
         floor(sum(extract(epoch from (p.pe - p.ps))))::bigint,
         min(p.entered_at) filter (where (p.entered_at at time zone g.tz)::date = p.day),
         case when bool_or(p.exited_at is null or p.eff_end > p.day_end) then null
              else max(p.exited_at) filter (where not p.auto_closed
                                              and (p.exited_at at time zone g.tz)::date = p.day)
         end,
         bool_or(p.edited),
         bool_or(p.auto_closed)
  from pieces p
  cross join g
  where p.pe > p.ps
    and p.day between p_from and p_to
  group by p.user_id, p.day, g.tz
  having floor(sum(extract(epoch from (p.pe - p.ps)))) > 0;
$$;

-- Streak per member per calendar day, from the member's first day with time up to today.
--  * Streak = consecutive group work days with >= 4 h.
--  * Non-work days neither break nor extend it (they carry the running value).
--  * Today (if under 4 h so far) doesn't break it: it carries yesterday's value.
--  run = streak as of that day (including the day itself when it qualifies).
create or replace function public._streak_days(p_group uuid, p_now timestamptz default public._now())
returns table (user_id uuid, day date, is_work boolean, qualifies boolean, run int)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with g as (
    select gr.work_days as wd, (p_now at time zone gr.timezone)::date as today
    from public.groups gr where gr.id = p_group
  ),
  ds as (
    select s.user_id, s.day, s.seconds
    from public._day_stats(p_group, '-infinity'::date, (select g.today from g), p_now) s
  ),
  span as (
    select ds.user_id, min(ds.day) as d0 from ds group by ds.user_id
  ),
  cal as (
    select sp.user_id,
           gs::date as day,
           extract(isodow from gs)::int = any (g.wd) as is_work,
           gs::date = g.today as is_today
    from span sp
    cross join g
    cross join lateral generate_series(sp.d0::timestamp, g.today::timestamp, interval '1 day') gs
  ),
  q as (
    select c.user_id, c.day, c.is_work, c.is_today, coalesce(ds.seconds, 0) >= 14400 as qual
    from cal c
    left join ds on ds.user_id = c.user_id and ds.day = c.day
  ),
  w as (
    select q.user_id, q.day, q.qual, q.is_today,
           row_number() over (partition by q.user_id order by q.day) as i
    from q
    where q.is_work
  ),
  w2 as (
    select w.user_id, w.day, w.i,
           max(case when not w.qual and not w.is_today then w.i end)
             over (partition by w.user_id order by w.i
                   rows between unbounded preceding and current row) as last_break
    from w
  ),
  vals as (
    select q.user_id, q.day, q.is_work, q.qual,
           case when q.is_work and q.qual     then (w2.i - coalesce(w2.last_break, 0))::int
                when q.is_work and not q.is_today then 0
                else null end as v
    from q
    left join w2 on w2.user_id = q.user_id and w2.day = q.day
  ),
  grp as (
    select vals.*, count(vals.v) over (partition by vals.user_id order by vals.day) as grp_id
    from vals
  )
  select grp.user_id, grp.day, grp.is_work, grp.qual,
         coalesce(max(grp.v) over (partition by grp.user_id, grp.grp_id), 0)::int
  from grp;
$$;

-- Day stats + points.
--   points = floor(min(seconds, 12 h) / 1 h) * 10
--          + 15 if first in of the group that day (minute precision; ties share)
--          + 15 if last out of the group that day (days before today only; ties share)
--          + least(5 * streak_at_day, 50) on days >= 4 h
--   Edited days never get first-in / last-out (and don't compete for them).
create or replace function public._day_points(
  p_group uuid, p_from date, p_to date, p_now timestamptz default public._now())
returns table (
  user_id uuid, day date, seconds bigint, first_in timestamptz, last_out timestamptz,
  edited boolean, auto_closed boolean, is_first_in boolean, is_last_out boolean,
  streak_at_day int, points int)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with g as (
    select (p_now at time zone gr.timezone)::date as today from public.groups gr where gr.id = p_group
  ),
  ds as (
    select * from public._day_stats(p_group, p_from, p_to, p_now)
  ),
  marked as (
    select ds.*,
           coalesce(not ds.edited and ds.first_in is not null
             and date_trunc('minute', ds.first_in)
                 = min(date_trunc('minute', ds.first_in)) filter (where not ds.edited)
                     over (partition by ds.day), false) as is_first_in,
           coalesce(ds.day < g.today and not ds.edited and ds.last_out is not null
             and date_trunc('minute', ds.last_out)
                 = max(date_trunc('minute', ds.last_out)) filter (where not ds.edited)
                     over (partition by ds.day), false) as is_last_out
    from ds cross join g
  ),
  st as (
    select s.user_id, s.day, s.run from public._streak_days(p_group, p_now) s
  )
  select m.user_id, m.day, m.seconds, m.first_in, m.last_out, m.edited, m.auto_closed,
         m.is_first_in, m.is_last_out,
         coalesce(st.run, 0),
         ( (least(m.seconds, 43200) / 3600) * 10
           + case when m.is_first_in then 15 else 0 end
           + case when m.is_last_out then 15 else 0 end
           + case when m.seconds >= 14400 then least(5 * coalesce(st.run, 0), 50) else 0 end
         )::int
  from marked m
  left join st on st.user_id = m.user_id and st.day = m.day;
$$;

-- Leaderboard for a group, no visibility masking. Used by get_leaderboard and by the
-- push-notification edge function (service_role only).
create or replace function public.internal_group_leaderboard(
  p_group uuid, p_period text, p_now timestamptz default public._now())
returns table (
  user_id uuid, name text, avatar_emoji text, rank int, points int, seconds bigint, days int,
  avg_in_minutes int, avg_out_minutes int, streak int, first_in_count int, last_out_count int,
  edited boolean, is_in boolean, paused boolean)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_tz    text;
  v_today date;
  v_from  date;
begin
  if p_period is null or p_period not in ('today', 'week', 'month', 'all') then
    raise exception 'bad_period';
  end if;

  select gr.timezone into v_tz from public.groups gr where gr.id = p_group;
  if v_tz is null then
    return;
  end if;

  v_today := (p_now at time zone v_tz)::date;
  v_from := case p_period
              when 'today' then v_today
              when 'week'  then date_trunc('week',  v_today::timestamp)::date
              when 'month' then date_trunc('month', v_today::timestamp)::date
              else '-infinity'::date
            end;

  return query
  with dp as (
    select * from public._day_points(p_group, v_from, v_today, p_now)
  ),
  agg as (
    select dp.user_id,
           sum(dp.points)::int                                   as points,
           sum(dp.seconds)::bigint                               as seconds,
           count(*)::int                                         as days,
           round(avg(extract(epoch from (dp.first_in at time zone v_tz)::time) / 60)
                 filter (where not dp.edited and dp.first_in is not null))::int as avg_in,
           round(avg(extract(epoch from (dp.last_out at time zone v_tz)::time) / 60)
                 filter (where not dp.edited and dp.last_out is not null))::int as avg_out,
           (count(*) filter (where dp.is_first_in))::int        as fi,
           (count(*) filter (where dp.is_last_out))::int        as lo,
           bool_or(dp.edited)                                    as edited
    from dp
    group by dp.user_id
  ),
  cur as (
    select s.user_id, s.run from public._streak_days(p_group, p_now) s where s.day = v_today
  ),
  openv as (
    select distinct vi.user_id
    from public.visits vi
    join public.offices o on o.id = vi.office_id and o.group_id = p_group
    where vi.exited_at is null and vi.entered_at <= p_now
  ),
  r0 as (
    select m.user_id,
           p.name,
           p.avatar_emoji,
           coalesce(a.points, 0)       as points,
           coalesce(a.seconds, 0)      as seconds,
           coalesce(a.days, 0)         as days,
           a.avg_in,
           a.avg_out,
           coalesce(c.run, 0)          as streak,
           coalesce(a.fi, 0)           as fi,
           coalesce(a.lo, 0)           as lo,
           coalesce(a.edited, false)   as edited,
           (ov.user_id is not null)    as is_in,
           (p.paused_at is not null)   as paused
    from public.memberships m
    join public.profiles p on p.id = m.user_id
    left join agg a   on a.user_id = m.user_id
    left join cur c   on c.user_id = m.user_id
    left join openv ov on ov.user_id = m.user_id
    where m.group_id = p_group
  )
  select r.user_id, r.name, r.avatar_emoji,
         (rank() over (order by r.points desc, r.seconds desc))::int,
         r.points, r.seconds, r.days, r.avg_in, r.avg_out, r.streak, r.fi, r.lo,
         r.edited, r.is_in, r.paused
  from r0 r
  order by 4, r.name, r.user_id;
end;
$$;

-- Badges for one member (all-time). earned_at = first local date it was earned.
create or replace function public._badges(p_group uuid, p_user uuid, p_now timestamptz default public._now())
returns table (badge text, earned_at date)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with g as (
    select gr.timezone as tz, gr.work_days as wd, (p_now at time zone gr.timezone)::date as today
    from public.groups gr where gr.id = p_group
  ),
  dp as (
    select d.* from public._day_points(p_group, '-infinity'::date, (select g.today from g), p_now) d
    where d.user_id = p_user
  ),
  st as (
    select s.day, s.run from public._streak_days(p_group, p_now) s where s.user_id = p_user
  ),
  weeks as (
    select distinct date_trunc('week', dp.day::timestamp)::date as wk from dp where dp.seconds >= 28800
  ),
  week_days as (
    select wk.wk, gs::date as day
    from weeks wk
    cross join g
    cross join lateral generate_series(wk.wk::timestamp, (wk.wk + 6)::timestamp, interval '1 day') gs
    where extract(isodow from gs)::int = any (g.wd)
  ),
  perfect as (
    select wdy.wk, max(wdy.day) as done_on
    from week_days wdy
    cross join g
    left join dp on dp.day = wdy.day
    group by wdy.wk, g.today
    having max(wdy.day) <= g.today
       and bool_and(coalesce(dp.seconds, 0) >= 28800)
  ),
  months as (
    select dp.day,
           sum(dp.seconds) over (partition by date_trunc('month', dp.day::timestamp) order by dp.day) as running
    from dp
  ),
  closers as (
    select dp.day, row_number() over (order by dp.day) as n from dp where dp.is_last_out
  ),
  earned as (
    select 'before_7'::text as badge,
           (select min(dp.day) from dp cross join g
             where not dp.edited and dp.first_in is not null
               and (dp.first_in at time zone g.tz)::time < time '07:00') as earned_at
    union all
    select 'closer',       (select c.day from closers c where c.n = 5)
    union all
    select 'perfect_week', (select min(p.done_on) from perfect p)
    union all
    select 'club_100',     (select min(mo.day) from months mo where mo.running >= 360000)
    union all
    select 'streak_10',    (select min(st.day) from st where st.run >= 10)
    union all
    select 'streak_30',    (select min(st.day) from st where st.run >= 30)
  )
  select e.badge, e.earned_at from earned e where e.earned_at is not null
  order by e.earned_at, e.badge;
$$;

-- Hourly (pg_cron): a visit still open at 04:00 local the day after it started is closed at
-- 23:59:59 local of its start day, auto_closed = true. Returns the number closed.
create or replace function public.auto_close_visits(p_now timestamptz default public._now())
returns int
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_count int;
begin
  with c as (
    select vi.id,
           (vi.entered_at at time zone gr.timezone)::date as start_day,
           gr.timezone as tz
    from public.visits vi
    join public.offices o on o.id = vi.office_id
    join public.groups gr on gr.id = o.group_id
    where vi.exited_at is null
  )
  update public.visits v
     set exited_at   = greatest(v.entered_at, (c.start_day + time '23:59:59') at time zone c.tz),
         auto_closed = true
    from c
   where c.id = v.id
     and p_now >= ((c.start_day + 1) + time '04:00') at time zone c.tz;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ===========================================================================
-- Membership / profile RPCs
-- ===========================================================================

create or replace function public.create_group(p_name text, p_timezone text default 'Asia/Dubai')
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid  uuid := public._require_uid();
  v_name text := btrim(p_name);
  v_tz   text := coalesce(nullif(btrim(p_timezone), ''), 'Asia/Dubai');
  v_gid  uuid;
begin
  perform 1 from public.profiles where id = v_uid for update;
  if exists (select 1 from public.memberships where user_id = v_uid) then
    raise exception 'already_in_group';
  end if;
  if v_name is null or char_length(v_name) not between 1 and 60 then
    raise exception 'invalid_name';
  end if;
  if not public._valid_timezone(v_tz) then
    raise exception 'invalid_timezone';
  end if;

  insert into public.groups (name, owner_id, timezone, created_at)
  values (v_name, v_uid, v_tz, public._now())
  returning id into v_gid;

  insert into public.memberships (group_id, user_id, role, joined_at)
  values (v_gid, v_uid, 'owner', public._now());

  return v_gid;
end;
$$;

create or replace function public.join_group(p_code text)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid  uuid := public._require_uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_inv  public.invites%rowtype;
begin
  perform 1 from public.profiles where id = v_uid for update;
  if exists (select 1 from public.memberships where user_id = v_uid) then
    raise exception 'already_in_group';
  end if;

  select * into v_inv from public.invites where code = v_code for update;
  if v_inv.code is null or v_inv.expires_at <= public._now() or v_inv.uses_left <= 0 then
    raise exception 'invalid_code';
  end if;

  update public.invites set uses_left = uses_left - 1 where code = v_code;

  insert into public.memberships (group_id, user_id, role, joined_at)
  values (v_inv.group_id, v_uid, 'member', public._now());

  return v_inv.group_id;
end;
$$;

-- Member: leaves (open visit closed now). Owner: only when alone, and the group is deleted.
create or replace function public.leave_group()
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid  uuid := public._require_uid();
  v_m    public.memberships%rowtype;
begin
  select * into v_m from public.memberships where user_id = v_uid for update;
  if v_m.user_id is null then
    raise exception 'not_member';
  end if;

  if v_m.role = 'owner' then
    perform 1 from public.groups where id = v_m.group_id for update;
    if exists (select 1 from public.memberships
               where group_id = v_m.group_id and user_id <> v_uid) then
      raise exception 'owner_cannot_leave';
    end if;
    delete from public.groups where id = v_m.group_id;   -- cascades offices, visits there, invites
    return;
  end if;

  perform public._close_open_visit(v_uid, public._now(), v_m.group_id);
  delete from public.memberships where user_id = v_uid;
end;
$$;

create or replace function public.my_context()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public._require_uid();
  v_out jsonb;
begin
  select jsonb_build_object(
    'profile', jsonb_build_object(
       'id', p.id, 'name', p.name, 'avatar_emoji', p.avatar_emoji,
       'visibility', p.visibility, 'paused_at', p.paused_at),
    'group', case when gr.id is null then null else jsonb_build_object(
       'id', gr.id, 'name', gr.name, 'timezone', gr.timezone,
       'work_days', to_jsonb(gr.work_days), 'role', m.role) end,
    'offices', coalesce((
       select jsonb_agg(jsonb_build_object(
                'id', o.id, 'name', o.name, 'lat', o.lat, 'lng', o.lng, 'radius_m', o.radius_m)
              order by o.created_at, o.name)
       from public.offices o where o.group_id = gr.id), '[]'::jsonb))
  into v_out
  from public.profiles p
  left join public.memberships m on m.user_id = p.id
  left join public.groups gr on gr.id = m.group_id
  where p.id = v_uid;
  return v_out;
end;
$$;

create or replace function public.update_profile(
  p_name text default null, p_avatar_emoji text default null, p_visibility text default null)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid    uuid := public._require_uid();
  v_name   text := btrim(p_name);
  v_avatar text := btrim(p_avatar_emoji);
begin
  if p_name is not null and char_length(v_name) not between 1 and 30 then
    raise exception 'invalid_name';
  end if;
  if p_avatar_emoji is not null and char_length(v_avatar) not between 1 and 16 then
    raise exception 'invalid_avatar';
  end if;
  if p_visibility is not null and p_visibility not in ('times', 'totals') then
    raise exception 'invalid_visibility';
  end if;

  update public.profiles
     set name         = coalesce(v_name, name),
         avatar_emoji = coalesce(v_avatar, avatar_emoji),
         visibility   = coalesce(p_visibility, visibility)
   where id = v_uid;
end;
$$;

-- Pausing closes an open visit at now; events keep being stored but don't change visits.
create or replace function public.set_paused(p_paused boolean)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public._require_uid();
begin
  perform 1 from public.profiles where id = v_uid for update;
  if coalesce(p_paused, false) then
    update public.profiles set paused_at = coalesce(paused_at, public._now()) where id = v_uid;
    perform public._close_open_visit(v_uid, public._now());
  else
    update public.profiles set paused_at = null where id = v_uid;
  end if;
end;
$$;

create or replace function public.register_push_token(p_token text)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public._require_uid();
begin
  if p_token is null or btrim(p_token) = '' then
    raise exception 'invalid_token';
  end if;
  insert into public.push_tokens (token, user_id, created_at)
  values (btrim(p_token), v_uid, public._now())
  on conflict (token) do update set user_id = excluded.user_id, created_at = excluded.created_at;
end;
$$;

-- Deletes the caller's auth user; everything cascades (profile, memberships, visits, events,
-- push tokens; an owner's group when they're alone in it).
create or replace function public.delete_account()
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public._require_uid();
begin
  if exists (
    select 1 from public.memberships m
    where m.user_id = v_uid and m.role = 'owner'
      and exists (select 1 from public.memberships o where o.group_id = m.group_id and o.user_id <> v_uid)
  ) then
    raise exception 'owner_cannot_leave';
  end if;
  delete from auth.users where id = v_uid;
  delete from public.profiles where id = v_uid;  -- no-op after the cascade; covers orphan profiles
end;
$$;

create or replace function public.list_members()
returns table (user_id uuid, name text, avatar_emoji text, role text, joined_at timestamptz)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_uid uuid := public._require_uid();
begin
  return query
  select m.user_id, p.name, p.avatar_emoji, m.role, m.joined_at
  from public.memberships m
  join public.profiles p on p.id = m.user_id
  where m.group_id = (select mm.group_id from public.memberships mm where mm.user_id = v_uid)
  order by (m.role = 'owner') desc, m.joined_at, p.name;
end;
$$;

-- ===========================================================================
-- Tracking RPCs
-- ===========================================================================

create or replace function public.record_event(
  p_office_id uuid, p_type text, p_at timestamptz, p_client_event_id text,
  p_source text default 'geofence')
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid    uuid := public._require_uid();
  v_now    timestamptz := public._now();
  v_source text := coalesce(p_source, 'geofence');
  v_paused boolean;
  v_gid    uuid;
  v_at     timestamptz;
  v_open   public.visits%rowtype;
  v_last   public.visits%rowtype;
begin
  if p_type is null or p_type not in ('enter', 'exit')
     or v_source not in ('geofence', 'manual')
     or p_client_event_id is null or btrim(p_client_event_id) = '' then
    raise exception 'bad_type';
  end if;

  -- Serialise this user's events.
  select p.paused_at is not null into v_paused from public.profiles p where p.id = v_uid for update;

  select m.group_id into v_gid from public.memberships m where m.user_id = v_uid;
  if v_gid is null
     or not exists (select 1 from public.offices o where o.id = p_office_id and o.group_id = v_gid) then
    raise exception 'not_member';
  end if;

  -- Idempotent on (user, client_event_id): a replay changes nothing.
  if exists (select 1 from public.events e
             where e.user_id = v_uid and e.client_event_id = p_client_event_id) then
    return public._track_status(v_uid);
  end if;

  v_at := least(coalesce(p_at, v_now), v_now);
  if v_at < v_now - interval '48 hours' then
    raise exception 'stale_event';
  end if;

  insert into public.events (user_id, office_id, type, at, source, received_at, client_event_id)
  values (v_uid, p_office_id, p_type, v_at, v_source, v_now, p_client_event_id);

  if v_paused then
    return public._track_status(v_uid);
  end if;

  select * into v_open from public.visits v where v.user_id = v_uid and v.exited_at is null;

  if p_type = 'enter' then
    if v_open.id is not null then
      null;  -- already inside: no-op
    elsif exists (select 1 from public.visits v
                  where v.user_id = v_uid and v.entered_at <= v_at and v.exited_at > v_at) then
      null;  -- a late enter that falls inside an existing visit: no-op
    else
      select * into v_last from public.visits v
       where v.user_id = v_uid and v.exited_at is not null and v.exited_at <= v_at
       order by v.exited_at desc
       limit 1;
      if v_last.id is not null
         and v_last.office_id = p_office_id
         and not v_last.edited and not v_last.auto_closed
         and v_at - v_last.exited_at <= interval '5 minutes'
         and not exists (select 1 from public.visits v
                         where v.user_id = v_uid and v.id <> v_last.id
                           and v.entered_at >= v_last.exited_at) then
        update public.visits set exited_at = null where id = v_last.id;   -- exit merge
      else
        insert into public.visits (user_id, office_id, entered_at, source, created_at)
        values (v_uid, p_office_id, v_at, v_source, v_now);
      end if;
    end if;
  else
    if v_open.id is not null and v_open.office_id = p_office_id then
      update public.visits set exited_at = greatest(v_at, v_open.entered_at) where id = v_open.id;
    end if;
    -- no open visit, or open at another office: no-op
  end if;

  return public._track_status(v_uid);
end;
$$;

create or replace function public.add_manual_visit(
  p_office_id uuid, p_entered_at timestamptz, p_exited_at timestamptz)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public._require_uid();
  v_now timestamptz := public._now();
  v_gid uuid;
  v_id  uuid;
begin
  perform 1 from public.profiles where id = v_uid for update;

  select m.group_id into v_gid from public.memberships m where m.user_id = v_uid;
  if v_gid is null
     or not exists (select 1 from public.offices o where o.id = p_office_id and o.group_id = v_gid) then
    raise exception 'not_member';
  end if;

  if p_entered_at is null or p_exited_at is null
     or p_exited_at - p_entered_at < interval '3 minutes'
     or p_exited_at - p_entered_at > interval '16 hours'
     or p_exited_at > v_now then
    raise exception 'invalid_range';
  end if;

  if (select count(*) from public.visits v
      where v.user_id = v_uid and v.edited and v.created_at > v_now - interval '7 days') >= 2 then
    raise exception 'edit_limit';
  end if;

  if exists (select 1 from public.visits v
             where v.user_id = v_uid
               and tstzrange(v.entered_at, coalesce(v.exited_at, 'infinity'::timestamptz), '[)')
                   && tstzrange(p_entered_at, p_exited_at, '[)')) then
    raise exception 'overlap';
  end if;

  insert into public.visits (user_id, office_id, entered_at, exited_at, source, edited, created_at)
  values (v_uid, p_office_id, p_entered_at, p_exited_at, 'manual', true, v_now)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.who_is_in()
returns table (user_id uuid, name text, avatar_emoji text, office_id uuid, office_name text,
               entered_at timestamptz)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_uid uuid := public._require_uid();
  v_gid uuid;
begin
  select m.group_id into v_gid from public.memberships m where m.user_id = v_uid;
  if v_gid is null then
    return;
  end if;
  return query
  select vi.user_id, p.name, p.avatar_emoji, o.id, o.name,
         case when vi.user_id <> v_uid and p.visibility = 'totals' then null else vi.entered_at end
  from public.visits vi
  join public.offices o     on o.id = vi.office_id and o.group_id = v_gid
  join public.memberships m on m.user_id = vi.user_id and m.group_id = v_gid
  join public.profiles p    on p.id = vi.user_id
  where vi.exited_at is null and vi.entered_at <= public._now()
  order by p.name, vi.user_id;
end;
$$;

-- ===========================================================================
-- Stats RPCs
-- ===========================================================================

create or replace function public.get_leaderboard(p_period text)
returns table (
  user_id uuid, name text, avatar_emoji text, rank int, points int, seconds bigint, days int,
  avg_in_minutes int, avg_out_minutes int, streak int, first_in_count int, last_out_count int,
  edited boolean, is_in boolean, paused boolean)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_uid uuid := public._require_uid();
  v_gid uuid;
begin
  if p_period is null or p_period not in ('today', 'week', 'month', 'all') then
    raise exception 'bad_period';
  end if;
  select m.group_id into v_gid from public.memberships m where m.user_id = v_uid;
  if v_gid is null then
    return;
  end if;
  return query
  select l.user_id, l.name, l.avatar_emoji, l.rank, l.points, l.seconds, l.days,
         case when l.user_id <> v_uid and p.visibility = 'totals' then null else l.avg_in_minutes end,
         case when l.user_id <> v_uid and p.visibility = 'totals' then null else l.avg_out_minutes end,
         l.streak, l.first_in_count, l.last_out_count, l.edited, l.is_in, l.paused
  from public.internal_group_leaderboard(v_gid, p_period, public._now()) l
  join public.profiles p on p.id = l.user_id
  order by l.rank, l.name, l.user_id;
end;
$$;

create or replace function public.get_today_titles()
returns table (title text, user_id uuid, name text, avatar_emoji text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_uid   uuid := public._require_uid();
  v_now   timestamptz := public._now();
  v_gid   uuid;
  v_today date;
begin
  select m.group_id, (v_now at time zone gr.timezone)::date into v_gid, v_today
  from public.memberships m join public.groups gr on gr.id = m.group_id
  where m.user_id = v_uid;
  if v_gid is null then
    return;
  end if;

  return query
  with dp as (
    select * from public._day_points(v_gid, '-infinity'::date, v_today, v_now)
  ),
  today as (
    select * from dp where dp.day = v_today
  ),
  owl_day as (
    select max(dp.day) as d from dp where dp.day < v_today and dp.is_last_out
  ),
  t as (
    select 'early_bird'::text as title, 1 as ord, td.user_id from today td where td.is_first_in
    union all
    select 'iron_man', 2, td.user_id from today td
     where td.seconds > 0 and td.seconds = (select max(x.seconds) from today x)
    union all
    select 'night_owl', 3, dp.user_id from dp, owl_day
     where dp.day = owl_day.d and dp.is_last_out
  )
  select t.title, t.user_id, p.name, p.avatar_emoji
  from t join public.profiles p on p.id = t.user_id
  order by t.ord, p.name, t.user_id;
end;
$$;

create or replace function public.get_my_days(p_from date, p_to date)
returns table (day date, seconds bigint, first_in timestamptz, last_out timestamptz, points int,
               edited boolean, auto_closed boolean)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_uid uuid := public._require_uid();
  v_gid uuid;
begin
  select m.group_id into v_gid from public.memberships m where m.user_id = v_uid;
  if v_gid is null or p_from is null or p_to is null or p_from > p_to then
    return;
  end if;
  return query
  select d.day, d.seconds, d.first_in, d.last_out, d.points, d.edited, d.auto_closed
  from public._day_points(v_gid, p_from, p_to, public._now()) d
  where d.user_id = v_uid
  order by d.day;
end;
$$;

-- best_day_seconds is a personal record, so edited days are left out of it (SPEC §3).
create or replace function public.get_my_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid   uuid := public._require_uid();
  v_now   timestamptz := public._now();
  v_gid   uuid;
  v_today date;
  v_week  date;
  v_month date;
  v_out   jsonb;
begin
  select m.group_id, (v_now at time zone gr.timezone)::date into v_gid, v_today
  from public.memberships m join public.groups gr on gr.id = m.group_id
  where m.user_id = v_uid;

  if v_gid is null then
    return jsonb_build_object('streak', 0, 'best_streak', 0, 'best_day_seconds', 0,
      'week_seconds', 0, 'week_points', 0, 'month_seconds', 0, 'total_seconds', 0);
  end if;

  v_week  := date_trunc('week',  v_today::timestamp)::date;
  v_month := date_trunc('month', v_today::timestamp)::date;

  with st as (
    select s.day, s.run from public._streak_days(v_gid, v_now) s where s.user_id = v_uid
  ),
  dp as (
    select d.* from public._day_points(v_gid, '-infinity'::date, v_today, v_now) d
    where d.user_id = v_uid
  )
  select jsonb_build_object(
    'streak',           coalesce((select st.run from st where st.day = v_today), 0),
    'best_streak',      coalesce((select max(st.run) from st), 0),
    'best_day_seconds', coalesce((select max(dp.seconds) from dp where not dp.edited), 0),
    'week_seconds',     coalesce((select sum(dp.seconds) from dp where dp.day >= v_week), 0),
    'week_points',      coalesce((select sum(dp.points) from dp where dp.day >= v_week), 0),
    'month_seconds',    coalesce((select sum(dp.seconds) from dp where dp.day >= v_month), 0),
    'total_seconds',    coalesce((select sum(dp.seconds) from dp), 0))
  into v_out;
  return v_out;
end;
$$;

create or replace function public.get_badges(p_user uuid default null)
returns table (badge text, earned_at date)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_uid    uuid := public._require_uid();
  v_target uuid := coalesce(p_user, v_uid);
  v_gid    uuid;
begin
  select m.group_id into v_gid from public.memberships m where m.user_id = v_uid;
  if v_gid is null then
    if v_target = v_uid then
      return;
    end if;
    raise exception 'not_member';
  end if;
  if not exists (select 1 from public.memberships m where m.user_id = v_target and m.group_id = v_gid) then
    raise exception 'not_member';
  end if;
  return query
  select b.badge, b.earned_at from public._badges(v_gid, v_target, public._now()) b;
end;
$$;

-- ===========================================================================
-- Owner-only RPCs
-- ===========================================================================

create or replace function public.update_group(p_name text, p_timezone text, p_work_days int[])
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_gid  uuid := public._require_owner();
  v_name text := btrim(p_name);
  v_days int[];
begin
  if p_name is not null and char_length(v_name) not between 1 and 60 then
    raise exception 'invalid_name';
  end if;
  if p_timezone is not null and not public._valid_timezone(p_timezone) then
    raise exception 'invalid_timezone';
  end if;
  if p_work_days is not null then
    if exists (select 1 from unnest(p_work_days) d where d is null or d not between 1 and 7) then
      raise exception 'invalid_work_days';
    end if;
    select array_agg(distinct d order by d) into v_days from unnest(p_work_days) d;
    if v_days is null then
      raise exception 'invalid_work_days';
    end if;
  end if;

  update public.groups
     set name      = coalesce(v_name, name),
         timezone  = coalesce(p_timezone, timezone),
         work_days = coalesce(v_days, work_days)
   where id = v_gid;
end;
$$;

create or replace function public.upsert_office(
  p_id uuid, p_name text, p_lat float8, p_lng float8, p_radius_m int)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_gid  uuid := public._require_owner();
  v_name text := btrim(p_name);
  v_id   uuid;
begin
  if v_name is null or char_length(v_name) not between 1 and 60 then
    raise exception 'invalid_name';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'invalid_location';
  end if;
  if p_radius_m is null or p_radius_m not between 100 and 1000 then
    raise exception 'invalid_radius';
  end if;

  if p_id is null then
    perform 1 from public.groups where id = v_gid for update;   -- serialise the count
    if (select count(*) from public.offices where group_id = v_gid) >= 20 then
      raise exception 'office_limit';
    end if;
    insert into public.offices (group_id, name, lat, lng, radius_m, created_at)
    values (v_gid, v_name, p_lat, p_lng, p_radius_m, public._now())
    returning id into v_id;
  else
    update public.offices
       set name = v_name, lat = p_lat, lng = p_lng, radius_m = p_radius_m
     where id = p_id and group_id = v_gid
    returning id into v_id;
    if v_id is null then
      raise exception 'not_found';
    end if;
  end if;
  return v_id;
end;
$$;

-- Deleting an office deletes its visits (FK cascade, per CONTRACT).
create or replace function public.delete_office(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_gid uuid := public._require_owner();
begin
  delete from public.offices where id = p_id and group_id = v_gid;
  if not found then
    raise exception 'not_found';
  end if;
end;
$$;

-- 6 chars from A-Z2-9 without I, O, 0, 1 (32 symbols), from gen_random_uuid's random bytes.
create or replace function public.create_invite(p_uses int default 10, p_days int default 14)
returns text
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid      uuid := public._require_uid();
  v_gid      uuid := public._require_owner();
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code     text;
  v_bytes    bytea;
begin
  if p_uses is null or p_uses not between 1 and 1000 or p_days is null or p_days not between 1 and 365 then
    raise exception 'invalid_range';
  end if;
  loop
    v_bytes := uuid_send(gen_random_uuid());
    v_code := '';
    for i in 0..5 loop
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.invites where code = v_code);
  end loop;

  insert into public.invites (code, group_id, created_by, expires_at, uses_left, created_at)
  values (v_code, v_gid, v_uid, public._now() + make_interval(days => p_days), p_uses, public._now());
  return v_code;
end;
$$;

create or replace function public.remove_member(p_user uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public._require_uid();
  v_gid uuid := public._require_owner();
begin
  if p_user = v_uid then
    raise exception 'owner_cannot_leave';
  end if;
  if not exists (select 1 from public.memberships where user_id = p_user and group_id = v_gid) then
    raise exception 'not_member';
  end if;
  perform public._close_open_visit(p_user, public._now(), v_gid);
  delete from public.memberships where user_id = p_user and group_id = v_gid;
end;
$$;

-- ===========================================================================
-- Privileges. Supabase's default privileges grant EXECUTE on new functions to anon and
-- authenticated; take it all back, then grant only the client RPCs.
-- ===========================================================================

revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public._my_group_id(),                -- used inside RLS policies
  public.create_group(text, text),
  public.join_group(text),
  public.leave_group(),
  public.my_context(),
  public.update_profile(text, text, text),
  public.set_paused(boolean),
  public.register_push_token(text),
  public.delete_account(),
  public.list_members(),
  public.record_event(uuid, text, timestamptz, text, text),
  public.add_manual_visit(uuid, timestamptz, timestamptz),
  public.who_is_in(),
  public.get_leaderboard(text),
  public.get_today_titles(),
  public.get_my_days(date, date),
  public.get_my_stats(),
  public.get_badges(uuid),
  public.update_group(text, text, int[]),
  public.upsert_office(uuid, text, float8, float8, int),
  public.delete_office(uuid),
  public.create_invite(int, int),
  public.remove_member(uuid)
to authenticated;

-- Server-side only.
grant  execute on function public.internal_group_leaderboard(uuid, text, timestamptz) to service_role;
grant  execute on function public.auto_close_visits(timestamptz) to service_role;
grant  execute on function public._now() to service_role;  -- evaluated for default arguments
