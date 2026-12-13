-- delete_account: owner rule, cascade of everything the user owns.
select clocked_test.at('2026-12-07 12:00+04');
select clocked_test.mkuser('Alice') as alice \gset
select clocked_test.mkuser('Bob')   as bob \gset
select clocked_test.mkuser('Carol') as carol \gset
select clocked_test.act_as(:'alice');
select create_group('A') as ga \gset
select upsert_office(null, 'O1', 25, 55, 150) as o1 \gset
select create_invite() as code \gset
select clocked_test.act_as(:'bob');
select join_group(:'code');
select record_event(:'o1', 'enter', '2026-12-07 09:00+04', 'b1');
select record_event(:'o1', 'exit', '2026-12-07 11:00+04', 'b2');
select add_manual_visit(:'o1', '2026-12-06 09:00+04', '2026-12-06 10:00+04');
select register_push_token('tok-bob');
select clocked_test.act_as(:'carol');
select join_group(:'code');
select record_event(:'o1', 'enter', '2026-12-07 10:00+04', 'c1');

select clocked_test.act_as(:'bob');
select delete_account();
select clocked_test.act_as_admin();
select clocked_test.eq((select count(*)::int from auth.users where id = :'bob'), 0, 'auth user gone');
select clocked_test.eq((select count(*)::int from profiles where id = :'bob'), 0, 'profile gone');
select clocked_test.eq((select count(*)::int from memberships where user_id = :'bob'), 0, 'membership gone');
select clocked_test.eq((select count(*)::int from visits where user_id = :'bob'), 0, 'visits gone');
select clocked_test.eq((select count(*)::int from events where user_id = :'bob'), 0, 'events gone');
select clocked_test.eq((select count(*)::int from push_tokens where user_id = :'bob'), 0, 'push tokens gone');
select clocked_test.eq((select count(*)::int from visits), 1, 'carol''s visit untouched');

select clocked_test.act_as(:'alice');
select clocked_test.throws($$select delete_account()$$, 'owner_cannot_leave', 'owner with members');
select clocked_test.eq((select count(*)::int from get_leaderboard('today')), 2, 'board without bob');
select remove_member(:'carol');
select clocked_test.act_as_admin();
select clocked_test.eq((select exited_at from visits where user_id = :'carol'), '2026-12-07 12:00+04'::timestamptz, 'removed member''s open visit closed');
select clocked_test.act_as(:'alice');
select delete_account();
select clocked_test.act_as_admin();
select clocked_test.eq((select count(*)::int from auth.users where id = :'alice'), 0, 'owner auth user gone');
select clocked_test.eq((select count(*)::int from groups), 0, 'group gone');
select clocked_test.eq((select count(*)::int from offices), 0, 'offices gone');
select clocked_test.eq((select count(*)::int from invites), 0, 'invites gone');
select clocked_test.eq((select count(*)::int from profiles where id = :'carol'), 1, 'carol''s account stays');

select clocked_test.act_as(:'carol');
select delete_account();
select clocked_test.act_as_admin();
select clocked_test.eq((select count(*)::int from profiles), 0, 'everyone gone');
select clocked_test.eq((select count(*)::int from events), 0, 'no events left');
