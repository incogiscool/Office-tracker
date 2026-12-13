-- Day stats: midnight split (Asia/Dubai), 3-min filter, open visits, first_in/last_out,
-- get_my_days, timezone change, auto_close_visits + its cron job.
select clocked_test.mkuser('Alice') as alice \gset
select clocked_test.mkuser('Bob')   as bob \gset
select clocked_test.mkuser('Carol') as carol \gset
select clocked_test.at('2026-12-07 08:00+04');
select clocked_test.act_as(:'alice');
select create_group('A') as ga \gset
select upsert_office(null, 'O1', 25, 55, 150) as o1 \gset
select create_invite() as code \gset
select clocked_test.act_as(:'bob');
select join_group(:'code');
select clocked_test.act_as(:'carol');
select join_group(:'code');
select clocked_test.act_as_admin();

insert into visits (user_id, office_id, entered_at, exited_at) values
  -- spans midnight in Dubai
  (:'alice', :'o1', '2026-12-07 22:00+04', '2026-12-08 02:00+04'),
  -- 2 min: ignored
  (:'alice', :'o1', '2026-12-08 09:00+04', '2026-12-08 09:02+04'),
  -- exactly 3 min: counted
  (:'alice', :'o1', '2026-12-08 10:00+04', '2026-12-08 10:03+04'),
  -- UTC instants: 23:30 -> 00:30 Dubai (8th -> 9th)
  (:'alice', :'o1', '2026-12-08T19:30:00Z', '2026-12-08T20:30:00Z');
insert into visits (user_id, office_id, entered_at) values
  (:'bob',   :'o1', '2026-12-09 08:00+04'),        -- open
  (:'carol', :'o1', '2026-12-09 10:29+04');        -- open, 1 min so far: counts

select clocked_test.at('2026-12-09 10:30+04');
select clocked_test.act_as(:'alice');
create temp table d as select * from get_my_days('2026-12-01', '2026-12-31');
select clocked_test.eq((select count(*)::int from d), 3, 'alice: 3 days');
select clocked_test.eq((select seconds from d where day = '2026-12-07'), 7200::bigint, 'split: 22:00-24:00');
select clocked_test.eq((select first_in from d where day = '2026-12-07'), '2026-12-07 22:00+04'::timestamptz, 'first_in day 1');
select clocked_test.eq((select last_out from d where day = '2026-12-07'), null, 'still inside at midnight: no last_out');
select clocked_test.eq((select seconds from d where day = '2026-12-08'), (7200 + 180 + 1800)::bigint, 'split: 00:00-02:00 + 3-min visit + 23:30-24:00; 2-min ignored');
select clocked_test.eq((select first_in from d where day = '2026-12-08'), '2026-12-08 10:00+04'::timestamptz, 'first_in = real entry that day (not midnight, not the 2-min visit)');
select clocked_test.eq((select last_out from d where day = '2026-12-08'), null, 'inside again at midnight: no last_out');
select clocked_test.eq((select seconds from d where day = '2026-12-09'), 1800::bigint, 'UTC instants split in Dubai time (9th)');
select clocked_test.eq((select first_in from d where day = '2026-12-09'), null, 'no entry on the 9th');
select clocked_test.eq((select last_out from d where day = '2026-12-09'), '2026-12-09 00:30+04'::timestamptz, 'last_out after midnight');
select clocked_test.eq((select bool_or(edited or auto_closed) from d), false, 'no edited/auto_closed');
select clocked_test.eq((select count(*)::int from get_my_days('2026-12-08', '2026-12-08')), 1, 'range filter');
select clocked_test.eq((select count(*)::int from get_my_days('2026-12-09', '2026-12-08')), 0, 'reversed range: empty');
drop table d;

select clocked_test.act_as(:'bob');
select clocked_test.eq((select seconds from get_my_days('2026-12-09', '2026-12-09')), 9000::bigint, 'open visit counts up to now');
select clocked_test.eq((select last_out from get_my_days('2026-12-09', '2026-12-09')), null, 'open visit: no last_out');
select clocked_test.act_as(:'carol');
select clocked_test.eq((select seconds from get_my_days('2026-12-09', '2026-12-09')), 60::bigint, 'open visit under 3 min still counts');

-- Group timezone drives the split: in UTC the 22:00-02:00 Dubai visit is one day (18:00-22:00Z).
select clocked_test.act_as(:'alice');
select update_group('A', 'UTC', '{1,2,3,4,5}');
select clocked_test.eq((select seconds from get_my_days('2026-12-07', '2026-12-07')), 14400::bigint, 'UTC group: no split');
select clocked_test.eq((select count(*)::int from get_my_days('2026-12-09', '2026-12-09')), 0, 'UTC group: 19:30-20:30Z is all on the 8th');
select update_group('A', 'Asia/Dubai', '{1,2,3,4,5}');

-- ---------------------------------------------------------------------------
-- auto_close_visits: closes at 23:59:59 local of the start day, once it's 04:00 the next day
-- ---------------------------------------------------------------------------
select clocked_test.act_as_admin();
select clocked_test.eq(auto_close_visits('2026-12-10 03:59+04'), 0, 'before 04:00 next day: nothing');
select clocked_test.eq(auto_close_visits('2026-12-10 04:00+04'), 2, 'at 04:00: both open visits closed');
select clocked_test.eq((select exited_at from visits where user_id = :'bob'), '2026-12-09 23:59:59+04'::timestamptz, 'closed at 23:59:59 local');
select clocked_test.eq((select auto_closed from visits where user_id = :'bob'), true, 'auto_closed flag');
select clocked_test.eq(auto_close_visits('2026-12-10 05:00+04'), 0, 'idempotent');

select clocked_test.at('2026-12-10 12:00+04');
select clocked_test.act_as(:'bob');
select clocked_test.eq((select seconds from get_my_days('2026-12-09', '2026-12-09')), 57599::bigint, 'auto-closed visit counts to 23:59:59');
select clocked_test.eq((select last_out from get_my_days('2026-12-09', '2026-12-09')), null, 'auto-closed: no last_out');
select clocked_test.eq((select auto_closed from get_my_days('2026-12-09', '2026-12-09')), true, 'get_my_days auto_closed');

-- Other timezones: a London group's visit is closed by London's clock.
select clocked_test.act_as_admin();
select clocked_test.mkuser('Lon') as lon \gset
select clocked_test.act_as(:'lon');
select create_group('L', 'Europe/London');
select upsert_office(null, 'LO', 51.5, -0.1, 150) as lo \gset
select clocked_test.act_as_admin();
insert into visits (user_id, office_id, entered_at) values (:'lon', :'lo', '2026-12-09 09:00+00');
select clocked_test.eq(auto_close_visits('2026-12-10 03:59+00'), 0, 'London: before 04:00 London');
select clocked_test.eq(auto_close_visits('2026-12-10 04:00+00'), 1, 'London: at 04:00 London');
select clocked_test.eq((select exited_at from visits where user_id = :'lon'), '2026-12-09 23:59:59+00'::timestamptz, 'London: 23:59:59 London');

-- Scheduled hourly
select clocked_test.eq((select count(*)::int from cron.job where jobname = 'clocked-auto-close-visits' and command like '%auto_close_visits()%'), 1, 'cron job scheduled');
