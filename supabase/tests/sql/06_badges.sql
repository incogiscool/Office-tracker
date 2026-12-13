-- Badges: before_7, closer, perfect_week, club_100, streak_10, streak_30 (+ earned_at),
-- streak bonus cap, get_badges access rules.
select clocked_test.at('2026-09-30 12:00+04');
select clocked_test.mkuser('Kim') as kim \gset
select clocked_test.mkuser('Lee') as lee \gset
select clocked_test.mkuser('Out') as outsider \gset
select clocked_test.act_as(:'kim');
select create_group('D') as gd \gset
select upsert_office(null, 'OD', 25, 55, 150) as od \gset
select create_invite() as code \gset
select clocked_test.act_as(:'lee');
select join_group(:'code');
select clocked_test.act_as_admin();

-- Every Mon-Fri from Thu 2026-10-01 to Fri 2026-11-13 (32 work days), 08:00-17:00 Dubai;
-- Tue Oct 20 starts at 06:50.
insert into visits (user_id, office_id, entered_at, exited_at)
select :'kim', :'od',
       (d::date + case when d::date = '2026-10-20' then time '06:50' else time '08:00' end) at time zone 'Asia/Dubai',
       (d::date + time '17:00') at time zone 'Asia/Dubai'
from generate_series('2026-10-01'::date, '2026-11-13'::date, interval '1 day') d
where extract(isodow from d) between 1 and 5;
-- An edited (manual) visit before 07:00 on Sat Oct 3: never earns before_7 or a last-out.
insert into visits (user_id, office_id, entered_at, exited_at, source, edited)
values (:'kim', :'od', '2026-10-03 06:00+04', '2026-10-03 07:00+04', 'manual', true);

select clocked_test.at('2026-12-10 12:00+04');
select clocked_test.act_as(:'kim');
select clocked_test.eq((select array_agg(badge || '@' || earned_at order by earned_at, badge) from get_badges()),
  array[
    'closer@2026-10-07',        -- 5th last-out day: Oct 1, 2, 5, 6, 7 (Sat Oct 3 is edited)
    'perfect_week@2026-10-09',  -- first complete Mon-Fri week >= 8 h each (Oct 1-2 week is partial)
    'streak_10@2026-10-14',     -- 10th consecutive work day
    'club_100@2026-10-15',      -- 11 x 9 h + the 1 h edited Saturday = 100 h
    'before_7@2026-10-20',      -- 06:50; the edited 06:00 doesn't count
    'streak_30@2026-11-11'      -- 30th consecutive work day
  ], 'all six badges with first earned date');
select clocked_test.eq(get_my_stats() ->> 'best_streak', '32', 'best streak');
select clocked_test.eq(get_my_stats() ->> 'streak', '0', 'current streak broken since November');
select clocked_test.eq((select points from get_my_days('2026-10-13', '2026-10-13')), 90 + 15 + 15 + 45, 'streak 9: bonus 45');
select clocked_test.eq((select points from get_my_days('2026-10-16', '2026-10-16')), 90 + 15 + 15 + 50, 'streak 12: bonus capped at 50');
select clocked_test.eq((select (points, edited)::text from get_my_days('2026-10-03', '2026-10-03')), '(10,t)', 'edited Saturday: hours only');

-- Any member of the same group may read them; nobody else.
select clocked_test.act_as(:'lee');
select clocked_test.eq((select count(*)::int from get_badges(:'kim')), 6, 'member reads teammate badges');
select clocked_test.eq((select count(*)::int from get_badges()), 0, 'lee has none');
select clocked_test.eq((select count(*)::int from get_badges(null)), 0, 'null = caller');
select clocked_test.act_as(:'outsider');
select clocked_test.throws(format('select * from get_badges(%L)', :'kim'), 'not_member', 'outsider');
select clocked_test.eq((select count(*)::int from get_badges()), 0, 'no group: own badges empty');

-- Earned in the past = still earned later; perfect week needs the week to be over.
select clocked_test.act_as_admin();
insert into visits (user_id, office_id, entered_at, exited_at)
select :'lee', :'od', (d::date + time '08:00') at time zone 'Asia/Dubai', (d::date + time '17:00') at time zone 'Asia/Dubai'
from generate_series('2026-12-07'::date, '2026-12-10'::date, interval '1 day') d;
select clocked_test.at('2026-12-11 07:00+04');   -- Fri morning: Friday not done yet
select clocked_test.act_as(:'lee');
select clocked_test.eq((select count(*)::int from get_badges() where badge = 'perfect_week'), 0, 'week not over: no perfect_week');
select clocked_test.act_as_admin();
insert into visits (user_id, office_id, entered_at, exited_at)
values (:'lee', :'od', '2026-12-11 08:00+04', '2026-12-11 16:00+04');
select clocked_test.at('2026-12-11 16:30+04');
select clocked_test.act_as(:'lee');
select clocked_test.eq((select earned_at from get_badges() where badge = 'perfect_week'), '2026-12-11'::date, 'perfect_week on the last work day (8 h exactly)');
