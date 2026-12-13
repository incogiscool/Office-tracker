-- Profiles trigger, groups, invites, membership limits, owner-only RPCs, profile updates.
select clocked_test.at('2026-12-07 09:00+04');

select clocked_test.mkuser('Alice')                as alice \gset
select clocked_test.mkuser('Bob', 'name')          as bob \gset
select clocked_test.mkuser(null)                   as carol \gset
select clocked_test.mkuser('Dave')                 as dave \gset
select clocked_test.mkuser('A name that is far longer than thirty characters') as long \gset

-- auth trigger
select clocked_test.eq((select name from profiles where id = :'alice'), 'Alice', 'profile name from full_name');
select clocked_test.eq((select name from profiles where id = :'bob'), 'Bob', 'profile name from name');
select clocked_test.eq((select name from profiles where id = :'carol'), 'New player', 'default name');
select clocked_test.eq((select char_length(name) from profiles where id = :'long'), 30, 'long name truncated');
select clocked_test.eq((select visibility from profiles where id = :'alice'), 'times', 'default visibility');

-- create_group
select clocked_test.act_as(:'alice');
select clocked_test.eq((my_context() -> 'group'), 'null'::jsonb, 'no group yet');
select clocked_test.eq(jsonb_array_length(my_context() -> 'offices'), 0, 'no offices yet');
select create_group('Team A') as ga \gset
select clocked_test.eq((my_context() #>> '{group,id}')::uuid, :'ga'::uuid, 'my_context group id');
select clocked_test.eq((my_context() #>> '{group,role}'), 'owner', 'creator is owner');
select clocked_test.eq((my_context() #>> '{group,timezone}'), 'Asia/Dubai', 'default tz');
select clocked_test.eq((my_context() #> '{group,work_days}'), '[1,2,3,4,5]'::jsonb, 'default work days');
select clocked_test.eq((my_context() #>> '{profile,name}'), 'Alice', 'my_context profile');
select clocked_test.throws($$select create_group('Again')$$, 'already_in_group');

select clocked_test.act_as(:'dave');
select clocked_test.throws($$select create_group('X', 'Mars/Olympus')$$, 'invalid_timezone');
select clocked_test.throws($$select create_group('   ')$$, 'invalid_name');

-- invites
select clocked_test.act_as(:'bob');
select clocked_test.throws($$select create_invite()$$, 'not_owner', 'non-member cannot invite');
select clocked_test.act_as(:'alice');
select clocked_test.throws($$select create_invite(0, 14)$$, 'invalid_range', 'invite uses >= 1');
select clocked_test.throws($$select create_invite(5, 0)$$, 'invalid_range', 'invite days >= 1');
select create_invite(2, 14) as code \gset
select clocked_test.ok(:'code' ~ '^[A-HJ-NP-Z2-9]{6}$', 'invite code format');

select clocked_test.act_as(:'bob');
select clocked_test.eq(join_group(lower(:'code')), :'ga'::uuid, 'join with lower-case code');
select clocked_test.eq((my_context() #>> '{group,role}'), 'member', 'joiner is member');
select clocked_test.throws(format('select join_group(%L)', :'code'), 'already_in_group');
select clocked_test.throws($$select create_invite()$$, 'not_owner', 'member cannot invite');

select clocked_test.act_as(:'carol');
select clocked_test.eq(join_group(:'code'), :'ga'::uuid, 'second use of code');
select clocked_test.act_as(:'dave');
select clocked_test.throws(format('select join_group(%L)', :'code'), 'invalid_code', 'used-up code');
select clocked_test.throws($$select join_group('ZZZZZZ')$$, 'invalid_code', 'unknown code');

select clocked_test.act_as(:'alice');
select create_invite(5, 1) as code2 \gset
select clocked_test.at('2026-12-08 09:01+04');
select clocked_test.act_as(:'dave');
select clocked_test.throws(format('select join_group(%L)', :'code2'), 'invalid_code', 'expired code');
select clocked_test.at('2026-12-07 09:00+04');

select clocked_test.act_as_admin();
select clocked_test.eq((select uses_left from invites where code = :'code'), 0, 'uses_left decremented');

-- list_members
select clocked_test.act_as(:'bob');
select clocked_test.eq((select count(*)::int from list_members()), 3, 'three members');
select clocked_test.eq((select role from list_members() limit 1), 'owner', 'owner listed first');
select clocked_test.act_as(:'dave');
select clocked_test.eq((select count(*)::int from list_members()), 0, 'no group: no members');

-- update_group
select clocked_test.act_as(:'bob');
select clocked_test.throws($$select update_group('X', 'Asia/Dubai', '{1}')$$, 'not_owner');
select clocked_test.act_as(:'alice');
select update_group('Team A2', 'Europe/London', '{5,1,1,2}');
select clocked_test.eq((my_context() #> '{group,work_days}'), '[1,2,5]'::jsonb, 'work days sorted + deduped');
select clocked_test.eq((my_context() #>> '{group,name}'), 'Team A2', 'group renamed');
select clocked_test.eq((my_context() #>> '{group,timezone}'), 'Europe/London', 'tz changed');
select clocked_test.throws($$select update_group('X', 'Asia/Dubai', '{8}')$$, 'invalid_work_days');
select clocked_test.throws($$select update_group('X', 'Asia/Dubai', '{}')$$, 'invalid_work_days', 'empty work days');
select clocked_test.throws($$select update_group('X', 'Nowhere', '{1}')$$, 'invalid_timezone');
select update_group('Team A', 'Asia/Dubai', '{1,2,3,4,5}');

-- offices
select clocked_test.act_as(:'bob');
select clocked_test.throws($$select upsert_office(null, 'HQ', 25.2, 55.3, 150)$$, 'not_owner');
select clocked_test.act_as(:'alice');
select clocked_test.throws($$select upsert_office(null, 'HQ', 25.2, 55.3, 50)$$, 'invalid_radius');
select clocked_test.throws($$select upsert_office(null, 'HQ', 125.2, 55.3, 150)$$, 'invalid_location');
select upsert_office(null, 'HQ', 25.2, 55.3, 150) as hq \gset
select clocked_test.eq(upsert_office(:'hq', 'HQ 2', 25.21, 55.31, 200), :'hq'::uuid, 'update office keeps id');
select clocked_test.eq((my_context() -> 'offices' -> 0 ->> 'name'), 'HQ 2', 'office renamed');
select clocked_test.eq((my_context() -> 'offices' -> 0 ->> 'radius_m')::int, 200, 'office radius');
select clocked_test.throws(format('select upsert_office(%L, %L, 1, 1, 150)', gen_random_uuid(), 'x'), 'not_found');
select upsert_office(null, 'Office ' || i, 25, 55, 150) from generate_series(2, 20) i;
select clocked_test.eq(jsonb_array_length(my_context() -> 'offices'), 20, '20 offices');
select clocked_test.throws($$select upsert_office(null, 'One too many', 25, 55, 150)$$, 'office_limit');
select delete_office(:'hq');
select clocked_test.eq(jsonb_array_length(my_context() -> 'offices'), 19, 'office deleted');
select clocked_test.throws(format('select delete_office(%L)', :'hq'), 'not_found', 'delete twice');
select clocked_test.act_as(:'bob');
select clocked_test.eq(jsonb_array_length(my_context() -> 'offices'), 19, 'member sees group offices');

-- update_profile
select clocked_test.throws($$select update_profile('')$$, 'invalid_name', 'empty name');
select clocked_test.throws($$select update_profile(repeat('x', 31))$$, 'invalid_name', '31-char name');
select clocked_test.throws($$select update_profile(null, null, 'secret')$$, 'invalid_visibility');
select clocked_test.throws($$select update_profile(null, '')$$, 'invalid_avatar');
select update_profile('  Bobby  ', '🦊', 'totals');
select clocked_test.eq((my_context() #>> '{profile,name}'), 'Bobby', 'name trimmed');
select clocked_test.eq((my_context() #>> '{profile,avatar_emoji}'), '🦊', 'avatar');
select clocked_test.eq((my_context() #>> '{profile,visibility}'), 'totals', 'visibility');
select update_profile(null, null, null);
select clocked_test.eq((my_context() #>> '{profile,name}'), 'Bobby', 'nulls keep values');
select update_profile(repeat('y', 30));
select clocked_test.eq((my_context() #>> '{profile,name}'), repeat('y', 30), '30-char name ok');

-- set_paused
select set_paused(true);
select clocked_test.eq((my_context() #>> '{profile,paused_at}')::timestamptz, '2026-12-07 09:00+04'::timestamptz, 'paused_at set');
select set_paused(false);
select clocked_test.eq((my_context() #>> '{profile,paused_at}'), null, 'unpaused');

-- push tokens
select clocked_test.act_as(:'alice');
select register_push_token('ExponentPushToken[abc]');
select clocked_test.eq((select count(*)::int from push_tokens), 1, 'alice sees her token');
select clocked_test.act_as(:'bob');
select register_push_token('ExponentPushToken[abc]');
select clocked_test.eq((select count(*)::int from push_tokens), 1, 'token moved to bob');
select clocked_test.act_as(:'alice');
select clocked_test.eq((select count(*)::int from push_tokens), 0, 'alice no longer has it');
select clocked_test.throws($$select register_push_token(' ')$$, 'invalid_token');

-- leaving / removing
select clocked_test.throws($$select leave_group()$$, 'owner_cannot_leave');
select clocked_test.throws(format('select remove_member(%L)', :'alice'), 'owner_cannot_leave', 'owner cannot remove self');
select clocked_test.throws(format('select remove_member(%L)', :'dave'), 'not_member', 'remove non-member');
select clocked_test.act_as(:'bob');
select clocked_test.throws(format('select remove_member(%L)', :'carol'), 'not_owner', 'member cannot remove');
select leave_group();
select clocked_test.eq((my_context() -> 'group'), 'null'::jsonb, 'bob left');
select clocked_test.eq(jsonb_array_length(my_context() -> 'offices'), 0, 'bob sees no offices');
select clocked_test.throws($$select leave_group()$$, 'not_member', 'leave twice');
select clocked_test.act_as(:'alice');
select remove_member(:'carol');
select clocked_test.eq((select count(*)::int from list_members()), 1, 'carol removed');
select leave_group();
select clocked_test.act_as_admin();
select clocked_test.eq((select count(*)::int from groups where id = :'ga'), 0, 'owner alone leaving deletes group');
select clocked_test.eq((select count(*)::int from offices), 0, 'offices cascade');
select clocked_test.eq((select count(*)::int from invites), 0, 'invites cascade');
