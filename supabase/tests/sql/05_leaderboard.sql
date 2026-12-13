-- Points (hours, first-in, last-out, streak bonus), edited days, ranks + ties, periods,
-- visibility masking, who_is_in, get_my_stats, streak across a weekend, today titles.
select clocked_test.at('2026-11-30 07:00+04');
select clocked_test.mkuser('Alice') as alice \gset
select clocked_test.mkuser('Bob')   as bob \gset
select clocked_test.mkuser('Carol') as carol \gset
select clocked_test.mkuser('Dave')  as dave \gset
select clocked_test.act_as(:'alice');
select create_group('A') as ga \gset
select upsert_office(null, 'O1', 25, 55, 150) as o1 \gset
select create_invite() as code \gset
select clocked_test.act_as(:'bob');   select join_group(:'code');
select clocked_test.act_as(:'carol'); select join_group(:'code');
select clocked_test.act_as(:'dave');  select join_group(:'code');
select clocked_test.act_as_admin();

-- Week of Mon 2026-12-07; "now" = Thu 2026-12-10 20:00 Dubai.
insert into visits (user_id, office_id, entered_at, exited_at, edited, source) values
  (:'alice', :'o1', '2026-11-30 08:00+04', '2026-11-30 12:00+04', false, 'geofence'),
  (:'alice', :'o1', '2026-12-07 08:00+04', '2026-12-07 17:00+04', false, 'geofence'),
  (:'alice', :'o1', '2026-12-08 07:30+04', '2026-12-08 16:30+04', false, 'geofence'),
  (:'alice', :'o1', '2026-12-09 08:00+04', '2026-12-09 20:00+04', false, 'geofence'),
  (:'bob',   :'o1', '2026-12-07 08:00+04', '2026-12-07 18:00+04', false, 'geofence'),
  (:'bob',   :'o1', '2026-12-08 09:00+04', '2026-12-08 18:00+04', false, 'geofence'),
  (:'bob',   :'o1', '2026-12-09 08:00+04', '2026-12-09 22:00+04', false, 'geofence'),
  (:'bob',   :'o1', '2026-12-10 09:00+04', '2026-12-10 18:00+04', false, 'geofence'),
  (:'carol', :'o1', '2026-12-07 09:00+04', '2026-12-07 19:00+04', false, 'geofence'),
  (:'carol', :'o1', '2026-12-08 06:00+04', '2026-12-08 10:00+04', true,  'manual');
insert into visits (user_id, office_id, entered_at) values
  (:'alice', :'o1', '2026-12-10 08:00+04');

select clocked_test.at('2026-12-10 20:00+04');
select clocked_test.act_as(:'alice');
create temp table lb as select * from get_leaderboard('week');
grant select on lb to authenticated;

select clocked_test.eq((select array_agg(name order by rank, name) from lb), '{Alice,Bob,Carol,Dave}'::text[], 'week order');
select clocked_test.eq((select array_agg(rank order by rank, name) from lb), '{1,2,3,4}'::int[], 'week ranks');
-- alice: Mon 90+15+5, Tue 90+15+10, Wed 120+15+15, Thu (open, 12h so far) 120+15+20
select clocked_test.eq((select points from lb where user_id = :'alice'), 530, 'alice points');
select clocked_test.eq((select seconds from lb where user_id = :'alice'), 151200::bigint, 'alice seconds (open visit to now)');
select clocked_test.eq((select days from lb where user_id = :'alice'), 4, 'alice days');
select clocked_test.eq((select avg_in_minutes from lb where user_id = :'alice'), 473, 'alice avg in (472.5 rounds up)');
select clocked_test.eq((select avg_out_minutes from lb where user_id = :'alice'), 1070, 'alice avg out (today open: excluded)');
select clocked_test.eq((select streak from lb where user_id = :'alice'), 4, 'alice streak');
select clocked_test.eq((select first_in_count from lb where user_id = :'alice'), 4, 'alice first-in count (Mon tie shared)');
select clocked_test.eq((select last_out_count from lb where user_id = :'alice'), 0, 'alice last-out count');
select clocked_test.eq((select is_in from lb where user_id = :'alice'), true, 'alice is in');
-- bob: Mon 100+15+5, Tue 90+15+10, Wed 120(cap)+15+15+15, Thu 90+20
select clocked_test.eq((select points from lb where user_id = :'bob'), 510, 'bob points (12 h cap)');
select clocked_test.eq((select seconds from lb where user_id = :'bob'), 151200::bigint, 'bob seconds');
select clocked_test.eq((select first_in_count from lb where user_id = :'bob'), 2, 'bob first-in count');
select clocked_test.eq((select last_out_count from lb where user_id = :'bob'), 2, 'bob last-out count (not today)');
select clocked_test.eq((select avg_in_minutes from lb where user_id = :'bob'), 510, 'bob avg in');
select clocked_test.eq((select avg_out_minutes from lb where user_id = :'bob'), 1140, 'bob avg out');
select clocked_test.eq((select is_in from lb where user_id = :'bob'), false, 'bob is out');
-- carol: Mon 100+15(last)+5, Tue (edited 06:00, no first-in) 40+10
select clocked_test.eq((select points from lb where user_id = :'carol'), 170, 'carol points: edited day gets no first-in');
select clocked_test.eq((select edited from lb where user_id = :'carol'), true, 'carol edited flag');
select clocked_test.eq((select avg_in_minutes from lb where user_id = :'carol'), 540, 'avg in skips edited days');
select clocked_test.eq((select streak from lb where user_id = :'carol'), 0, 'carol streak broken by Wed');
select clocked_test.eq((select (points, seconds, days, streak, avg_in_minutes, edited, is_in, paused)::text from lb where user_id = :'dave'),
                       '(0,0,0,0,,f,f,f)', 'dave: zero row');
drop table lb;

select clocked_test.eq((select (points, seconds, days, avg_in_minutes, avg_out_minutes, first_in_count)::text from get_leaderboard('today') where user_id = :'alice'),
                       '(155,43200,1,480,,1)', 'today: alice');
select clocked_test.eq((select (points, seconds, avg_out_minutes, last_out_count)::text from get_leaderboard('today') where user_id = :'bob'),
                       '(110,32400,1080,0)', 'today: bob (no last-out bonus today)');
select clocked_test.eq((select array_agg(rank order by rank, name) from get_leaderboard('today')), '{1,2,3,3}'::int[], 'today: carol and dave tie at 3');
select clocked_test.eq((select points from get_leaderboard('month') where user_id = :'alice'), 530, 'month excludes November');
select clocked_test.eq((select (points, seconds, days, avg_in_minutes)::text from get_leaderboard('all') where user_id = :'alice'),
                       '(605,165600,5,474)', 'all-time alice (Nov 30: 40+15+15+5)');

-- Masking: totals hides clock averages from others, never from yourself
select clocked_test.act_as(:'bob');
select update_profile(null, null, 'totals');
select clocked_test.eq((select avg_in_minutes from get_leaderboard('week') where user_id = :'bob'), 510, 'own averages visible');
select clocked_test.act_as(:'alice');
select clocked_test.eq((select (avg_in_minutes, avg_out_minutes)::text from get_leaderboard('week') where user_id = :'bob'), '(,)', 'totals: averages hidden from others');
select clocked_test.eq((select (points, seconds)::text from get_leaderboard('week') where user_id = :'bob'), '(510,151200)', 'totals: hours still shown');
select clocked_test.act_as_role('service_role');
select clocked_test.eq((select avg_in_minutes from internal_group_leaderboard(:'ga', 'week') where user_id = :'bob'), 510, 'internal leaderboard unmasked');

-- who_is_in
select clocked_test.act_as(:'bob');
select clocked_test.eq((select (name, office_name, entered_at)::text from who_is_in()), (select ('Alice', 'O1', '2026-12-10 08:00+04'::timestamptz)::text), 'who_is_in shows alice');
select clocked_test.act_as(:'alice');
select update_profile(null, null, 'totals');
select clocked_test.eq((select entered_at from who_is_in()), '2026-12-10 08:00+04'::timestamptz, 'own entry time visible');
select clocked_test.act_as(:'bob');
select clocked_test.eq((select count(*)::int from who_is_in() where entered_at is null and user_id = :'alice'), 1, 'totals: entry time hidden');

-- get_my_stats
select clocked_test.act_as(:'alice');
select clocked_test.eq(get_my_stats(), '{"streak":4,"best_streak":4,"best_day_seconds":43200,"week_seconds":151200,"week_points":530,"month_seconds":151200,"total_seconds":165600}'::jsonb, 'alice stats');
select clocked_test.act_as(:'carol');
select clocked_test.eq(get_my_stats() ->> 'best_streak', '2', 'carol best streak (edited day counts for streak)');
select clocked_test.eq(get_my_stats() ->> 'best_day_seconds', '36000', 'best day ignores edited days');
select clocked_test.eq((select points from get_my_days('2026-12-08', '2026-12-08')), 50, 'carol edited day points');
select clocked_test.eq((select edited from get_my_days('2026-12-08', '2026-12-08')), true, 'get_my_days edited');

-- Titles
select clocked_test.act_as(:'dave');
select clocked_test.eq((select array_agg(title || ':' || name order by title) from get_today_titles()),
                       '{early_bird:Alice,iron_man:Alice,night_owl:Bob}'::text[], 'today titles');

-- No perfect_week yet: alice has Mon-Thu >= 8 h, Friday isn't over
select clocked_test.eq((select count(*)::int from get_badges(:'alice')), 0, 'no badges for alice yet');

-- paused shows on the board
select clocked_test.act_as(:'alice');
select set_paused(true);
select clocked_test.eq((select (paused, is_in)::text from get_leaderboard('today') where user_id = :'alice'), '(t,f)', 'paused, visit closed');
select clocked_test.eq((select seconds from get_leaderboard('today') where user_id = :'alice'), 43200::bigint, 'pause keeps the time so far');

-- ---------------------------------------------------------------------------
-- Ties: shared rank, shared first-in / last-out (minute precision), shared titles
-- ---------------------------------------------------------------------------
select clocked_test.act_as_admin();
select clocked_test.mkuser('Eve')   as eve \gset
select clocked_test.mkuser('Frank') as frank \gset
select clocked_test.mkuser('Gina')  as gina \gset
select clocked_test.mkuser('Hank')  as hank \gset
select clocked_test.at('2026-12-07 07:00+04');
select clocked_test.act_as(:'eve');
select create_group('B') as gb \gset
select upsert_office(null, 'OB', 25, 55, 150) as ob \gset
select create_invite() as codeb \gset
select clocked_test.act_as(:'frank'); select join_group(:'codeb');
select clocked_test.act_as(:'gina');  select join_group(:'codeb');
select clocked_test.act_as(:'hank');  select join_group(:'codeb');
select clocked_test.act_as_admin();
insert into visits (user_id, office_id, entered_at, exited_at) values
  (:'eve',   :'ob', '2026-12-07 09:00:00+04', '2026-12-07 17:00:10+04'),
  (:'frank', :'ob', '2026-12-07 09:00:20+04', '2026-12-07 17:00:30+04'),
  (:'gina',  :'ob', '2026-12-07 09:05+04',    '2026-12-07 16:55+04'),   -- 7h50: 70 + 5
  (:'hank',  :'ob', '2026-12-07 09:15+04',    '2026-12-07 16:55+04');   -- 7h40: 70 + 5
select clocked_test.at('2026-12-08 10:00+04');
select clocked_test.act_as(:'hank');
-- eve 09:00:00-17:00:10 and frank 09:00:20-17:00:30: same seconds, same minutes -> both 80+15+15+5
select clocked_test.eq((select array_agg(name || '=' || rank || '/' || points order by rank, name) from get_leaderboard('week')),
                       '{Eve=1/115,Frank=1/115,Gina=3/75,Hank=4/75}'::text[], 'ties share rank; seconds break points ties');
select clocked_test.act_as_admin();
insert into visits (user_id, office_id, entered_at) values (:'gina', :'ob', '2026-12-08 09:00+04');
select clocked_test.act_as(:'hank');
select clocked_test.eq((select array_agg(title || ':' || name order by title, name) from get_today_titles()),
                       '{early_bird:Gina,iron_man:Gina,night_owl:Eve,night_owl:Frank}'::text[], 'tied night owls');

-- ---------------------------------------------------------------------------
-- Streak across a weekend (Mon-Fri group): Sat/Sun neither break nor extend
-- ---------------------------------------------------------------------------
select clocked_test.act_as_admin();
select clocked_test.mkuser('Ivan') as ivan \gset
select clocked_test.at('2026-12-01 07:00+04');
select clocked_test.act_as(:'ivan');
select create_group('C') as gc \gset
select upsert_office(null, 'OC', 25, 55, 150) as oc \gset
select clocked_test.act_as_admin();
insert into visits (user_id, office_id, entered_at, exited_at) values
  (:'ivan', :'oc', '2026-12-03 09:00+04', '2026-12-03 14:00+04'),   -- Thu
  (:'ivan', :'oc', '2026-12-04 09:00+04', '2026-12-04 14:00+04'),   -- Fri
  (:'ivan', :'oc', '2026-12-06 09:00+04', '2026-12-06 15:00+04'),   -- Sun (not a work day)
  (:'ivan', :'oc', '2026-12-07 09:00+04', '2026-12-07 14:00+04'),   -- Mon
  (:'ivan', :'oc', '2026-12-08 09:00+04', '2026-12-08 14:00+04');   -- Tue
insert into visits (user_id, office_id, entered_at) values (:'ivan', :'oc', '2026-12-09 09:00+04');  -- Wed, open
select clocked_test.at('2026-12-09 10:00+04');
select clocked_test.act_as(:'ivan');
select clocked_test.eq(get_my_stats() ->> 'streak', '4', 'weekend skipped; today (1 h so far) does not break it');
select clocked_test.eq((select array_agg(points order by day) from get_my_days('2026-12-03', '2026-12-08')),
                       -- Thu 50+15+15+5, Fri +10, Sun 60+15+15+10 (carried 2), Mon +15, Tue +20
                       '{85,90,100,95,100}'::int[], 'streak bonus per day');
select clocked_test.eq((select streak from get_leaderboard('today')), 4, 'leaderboard streak');
select clocked_test.at('2026-12-09 10:30+04');
select record_event(:'oc', 'exit', '2026-12-09 10:30+04', 'iv1');
select clocked_test.at('2026-12-10 10:00+04');
select clocked_test.eq(get_my_stats() ->> 'streak', '0', 'a finished work day under 4 h breaks it');
select clocked_test.eq(get_my_stats() ->> 'best_streak', '4', 'best streak kept');
-- Sun-Thu group: Sunday counts, Friday doesn't
select update_group('C', 'Asia/Dubai', '{7,1,2,3,4}');
select clocked_test.at('2026-12-09 10:00+04');
select clocked_test.eq(get_my_stats() ->> 'streak', '4', 'Sun-Thu: Thu, (Fri, Sat skipped), Sun, Mon, Tue');
select clocked_test.eq((select points from get_my_days('2026-12-04', '2026-12-04')), 85, 'Sun-Thu: Friday carries 1 instead of extending to 2');
