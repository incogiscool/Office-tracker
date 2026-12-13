-- RLS + privileges: isolation between groups, no direct writes, internals not callable.
select clocked_test.at('2026-12-07 12:00+04');
select clocked_test.mkuser('Alice') as alice \gset
select clocked_test.mkuser('Bob')   as bob \gset
select clocked_test.mkuser('Carol') as carol \gset

select clocked_test.act_as(:'alice');
select create_group('A') as ga \gset
select upsert_office(null, 'A office', 25, 55, 150) as oa \gset
select create_invite() as code \gset
select clocked_test.act_as(:'bob');
select join_group(:'code');
select clocked_test.act_as(:'carol');
select create_group('B') as gb \gset
select upsert_office(null, 'B office', 26, 56, 150) as ob \gset

select clocked_test.act_as(:'alice');
select record_event(:'oa', 'enter', '2026-12-07 08:00+04', 'a1');
select record_event(:'oa', 'exit',  '2026-12-07 11:00+04', 'a2');
select clocked_test.act_as(:'bob');
select record_event(:'oa', 'enter', '2026-12-07 09:00+04', 'b1');
select register_push_token('tok-bob');
select clocked_test.act_as(:'carol');
select record_event(:'ob', 'enter', '2026-12-07 07:00+04', 'c1');
select register_push_token('tok-carol');

-- Reads: own rows / own group only
select clocked_test.act_as(:'alice');
select clocked_test.eq((select count(*)::int from visits), 1, 'alice sees only her visits');
select clocked_test.eq((select count(*)::int from visits where user_id <> :'alice'), 0, 'no teammate visits via table');
select clocked_test.eq((select count(*)::int from profiles), 1, 'own profile only');
select clocked_test.eq((select count(*)::int from groups), 1, 'own group only');
select clocked_test.eq((select id from groups), :'ga'::uuid, 'the right group');
select clocked_test.eq((select count(*)::int from offices), 1, 'own group offices only');
select clocked_test.eq((select count(*)::int from offices where id = :'ob'), 0, 'cannot see group B office');
select clocked_test.eq((select count(*)::int from memberships), 2, 'own group memberships');
select clocked_test.eq((select count(*)::int from push_tokens), 0, 'no one else''s push tokens');
select clocked_test.throws_like($$select * from events$$, 'permission denied%', 'events not readable');
select clocked_test.throws_like($$select * from invites$$, 'permission denied%', 'invites not readable');

select clocked_test.act_as(:'carol');
select clocked_test.eq((select count(*)::int from visits), 1, 'carol sees only her visit');
select clocked_test.eq((select count(*)::int from memberships), 1, 'carol sees only group B memberships');
select clocked_test.eq((select count(*)::int from who_is_in()), 1, 'who_is_in: only own group');
select clocked_test.eq((select count(*)::int from get_leaderboard('today')), 1, 'leaderboard: only own group');

-- Cross-group RPC access
select clocked_test.throws(format('select record_event(%L, ''enter'', now(), ''x1'')', :'oa'), 'not_member', 'event at other group office');
select clocked_test.throws(format('select add_manual_visit(%L, %L, %L)', :'oa', '2026-12-06 08:00+04', '2026-12-06 09:00+04'), 'not_member', 'manual visit at other group office');
select clocked_test.throws(format('select get_badges(%L)', :'alice'), 'not_member', 'badges of other group member');
select clocked_test.throws(format('select delete_office(%L)', :'oa'), 'not_found', 'delete other group office');
select clocked_test.throws(format('select upsert_office(%L, ''x'', 1, 1, 150)', :'oa'), 'not_found', 'edit other group office');
select clocked_test.throws(format('select remove_member(%L)', :'bob'), 'not_member', 'remove other group member');

-- No direct writes
select clocked_test.act_as(:'alice');
select clocked_test.throws_like(format('insert into visits (user_id, office_id, entered_at) values (%L, %L, now())', :'alice', :'oa'), 'permission denied%', 'insert visit');
select clocked_test.throws_like($$update visits set exited_at = now()$$, 'permission denied%', 'update visit');
select clocked_test.throws_like($$delete from visits$$, 'permission denied%', 'delete visit');
select clocked_test.throws_like($$update profiles set name = 'hax'$$, 'permission denied%', 'update profile');
select clocked_test.throws_like(format('insert into memberships (group_id, user_id, role) values (%L, %L, ''owner'')', :'gb', :'alice'), 'permission denied%', 'insert membership');
select clocked_test.throws_like($$update groups set name = 'x'$$, 'permission denied%', 'update group');
select clocked_test.throws_like($$delete from offices$$, 'permission denied%', 'delete office row');
select clocked_test.throws_like($$insert into push_tokens (token, user_id) values ('t', gen_random_uuid())$$, 'permission denied%', 'insert push token');
select clocked_test.throws_like($$insert into events (user_id, office_id, type, at, client_event_id) values (gen_random_uuid(), gen_random_uuid(), 'enter', now(), 'z')$$, 'permission denied%', 'insert event');

-- Internals are not callable by clients
select clocked_test.throws_like(format('select * from internal_group_leaderboard(%L, ''week'')', :'ga'), 'permission denied%', 'internal leaderboard');
select clocked_test.throws_like(format('select * from _day_stats(%L, ''2026-01-01'', ''2026-12-31'')', :'gb'), 'permission denied%', '_day_stats');
select clocked_test.throws_like(format('select * from _day_points(%L, ''2026-01-01'', ''2026-12-31'')', :'gb'), 'permission denied%', '_day_points');
select clocked_test.throws_like(format('select * from _streak_days(%L)', :'gb'), 'permission denied%', '_streak_days');
select clocked_test.throws_like(format('select * from _badges(%L, %L)', :'gb', :'carol'), 'permission denied%', '_badges');
select clocked_test.throws_like($$select auto_close_visits()$$, 'permission denied%', 'auto_close_visits');
select clocked_test.throws_like($$select _now()$$, 'permission denied%', '_now');

-- anon gets nothing
select clocked_test.act_as_role('anon');
select clocked_test.throws_like($$select * from visits$$, 'permission denied%', 'anon visits');
select clocked_test.throws_like($$select * from profiles$$, 'permission denied%', 'anon profiles');
select clocked_test.throws_like($$select my_context()$$, 'permission denied%', 'anon my_context');
select clocked_test.throws_like($$select * from get_leaderboard('week')$$, 'permission denied%', 'anon leaderboard');

-- authenticated without a sub
select clocked_test.act_as(null);
select clocked_test.throws($$select my_context()$$, 'not_authenticated');

-- service_role (edge function) can use the internal leaderboard, unmasked
select clocked_test.act_as_role('service_role');
select clocked_test.eq((select count(*)::int from internal_group_leaderboard(:'ga', 'today')), 2, 'service_role: internal leaderboard');
select clocked_test.throws(format('select * from internal_group_leaderboard(%L, ''year'')', :'ga'), 'bad_period');
select clocked_test.eq(auto_close_visits(), 0, 'service_role: auto_close_visits');
-- the notify edge function reads groups / push_tokens and prunes dead tokens
select clocked_test.eq((select count(*)::int from groups), 2, 'service_role reads all groups (bypasses RLS)');
select clocked_test.eq((select count(*)::int from push_tokens), 2, 'service_role reads push tokens');
delete from push_tokens where token = 'tok-bob';
select clocked_test.eq((select count(*)::int from push_tokens), 1, 'service_role deletes push tokens');

-- bad period for clients too
select clocked_test.act_as(:'alice');
select clocked_test.throws($$select * from get_leaderboard('decade')$$, 'bad_period');
