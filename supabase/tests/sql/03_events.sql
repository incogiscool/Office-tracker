-- record_event: idempotency, enter/exit/no-op, clamping, stale, exit merge, paused.
-- add_manual_visit: range, limit, overlap.
select clocked_test.mkuser('Alice') as alice \gset
select clocked_test.mkuser('Bob')   as bob \gset
select clocked_test.mkuser('Dave')  as dave \gset
select clocked_test.at('2026-12-07 10:00+04');
select clocked_test.act_as(:'alice');
select create_group('A') as ga \gset
select upsert_office(null, 'O1', 25, 55, 150) as o1 \gset
select upsert_office(null, 'O2', 25.1, 55.1, 150) as o2 \gset
select create_invite() as code \gset
select clocked_test.act_as(:'bob');
select join_group(:'code');

-- enter
select clocked_test.act_as(:'alice');
select record_event(:'o1', 'enter', '2026-12-07 09:00+04', 'e1') as r \gset
select clocked_test.eq((:'r'::jsonb ->> 'status'), 'inside', 'enter -> inside');
select clocked_test.eq((:'r'::jsonb ->> 'paused')::boolean, false, 'not paused');
select clocked_test.eq((:'r'::jsonb ->> 'visit_id')::uuid, (select id from visits where exited_at is null), 'visit_id = open visit');
select clocked_test.eq((select entered_at from visits), '2026-12-07 09:00+04'::timestamptz, 'entered_at = event time');
select clocked_test.eq((select source from visits), 'geofence', 'source geofence');

-- idempotent replay
select clocked_test.eq(record_event(:'o1', 'enter', '2026-12-07 09:00+04', 'e1'), :'r'::jsonb, 'replay returns same state');
select clocked_test.eq(record_event(:'o1', 'exit', '2026-12-07 09:30+04', 'e1') ->> 'status', 'inside', 'replay with other payload ignored');
select clocked_test.eq((select count(*)::int from visits), 1, 'replay: no new visit');

-- enter while inside: no-op; exit at another office: no-op
select clocked_test.eq(record_event(:'o1', 'enter', '2026-12-07 09:30+04', 'e2') ->> 'status', 'inside', 'enter while inside');
select clocked_test.eq(record_event(:'o2', 'enter', '2026-12-07 09:31+04', 'e2b') ->> 'status', 'inside', 'enter other office while inside');
select clocked_test.eq(record_event(:'o2', 'exit', '2026-12-07 09:40+04', 'e3') ->> 'status', 'inside', 'exit at other office: no-op');
select clocked_test.eq((select count(*)::int from visits), 1, 'still one visit');
select clocked_test.eq((select count(*)::int from visits where exited_at is null), 1, 'still open');

-- validation
select clocked_test.throws(format('select record_event(%L, ''sit'', now(), ''bad1'')', :'o1'), 'bad_type');
select clocked_test.throws(format('select record_event(%L, ''enter'', now(), ''bad2'', ''gps'')', :'o1'), 'bad_type', 'bad source');
select clocked_test.throws(format('select record_event(%L, ''enter'', now(), '''')', :'o1'), 'bad_type', 'empty client_event_id');
select clocked_test.throws(format('select record_event(%L, ''exit'', %L, ''old1'')', :'o1', '2026-12-05 09:59+04'), 'stale_event', 'older than 48 h');
select clocked_test.throws(format('select record_event(%L, ''exit'', now(), ''x'')', gen_random_uuid()), 'not_member', 'unknown office');

-- future exit is clamped to now
select clocked_test.at('2026-12-07 12:00+04');
select clocked_test.eq(record_event(:'o1', 'exit', '2026-12-07 13:00+04', 'e4') ->> 'status', 'outside', 'exit -> outside');
select clocked_test.eq((select exited_at from visits), '2026-12-07 12:00+04'::timestamptz, 'future time clamped to now');
select clocked_test.eq((record_event(:'o1', 'exit', '2026-12-07 12:00+04', 'e5') ->> 'visit_id'), null, 'exit with no open visit: no-op');

-- exit merge: enter within 5 min at the same office reopens the visit
select clocked_test.at('2026-12-07 12:10+04');
select (select id from visits) as v1 \gset
select clocked_test.eq((record_event(:'o1', 'enter', '2026-12-07 12:04+04', 'e6') ->> 'visit_id')::uuid, :'v1'::uuid, 'merge reopens visit');
select clocked_test.eq((select count(*)::int from visits), 1, 'merge: no new visit');
select clocked_test.eq((select exited_at from visits where id = :'v1'), null, 'merged visit open again');
select clocked_test.eq((select entered_at from visits where id = :'v1'), '2026-12-07 09:00+04'::timestamptz, 'merged visit keeps entered_at');

-- 6 min later: new visit
select clocked_test.at('2026-12-07 13:10+04');
select record_event(:'o1', 'exit', '2026-12-07 13:00+04', 'e7');
select clocked_test.ok((record_event(:'o1', 'enter', '2026-12-07 13:06+04', 'e8') ->> 'visit_id')::uuid <> :'v1'::uuid, 'gap > 5 min: new visit');
select clocked_test.eq((select count(*)::int from visits), 2, 'two visits');

-- within 5 min but at another office: new visit
select clocked_test.at('2026-12-07 14:05+04');
select record_event(:'o1', 'exit', '2026-12-07 14:00+04', 'e9');
select record_event(:'o2', 'enter', '2026-12-07 14:02+04', 'e10');
select clocked_test.eq((select count(*)::int from visits), 3, 'other office: new visit');
select clocked_test.eq((select office_id from visits where exited_at is null), :'o2'::uuid, 'open at O2');

-- a late enter that falls inside an existing closed visit: no-op
select clocked_test.eq(record_event(:'o1', 'enter', '2026-12-07 10:30+04', 'e10b') ->> 'status', 'inside', 'late enter inside old visit');
select clocked_test.eq((select count(*)::int from visits), 3, 'late enter: no new visit');

-- paused: closes the open visit at now, events stored, visits unchanged
select clocked_test.at('2026-12-07 15:00+04');
select set_paused(true);
select clocked_test.eq((select exited_at from visits where office_id = :'o2'), '2026-12-07 15:00+04'::timestamptz, 'pause closes open visit at now');
select clocked_test.eq((select auto_closed from visits where office_id = :'o2'), false, 'pause close is not auto_closed');
select clocked_test.at('2026-12-07 15:10+04');
select record_event(:'o2', 'enter', '2026-12-07 15:10+04', 'e11') as rp \gset
select clocked_test.eq((:'rp'::jsonb ->> 'paused')::boolean, true, 'paused flag returned');
select clocked_test.eq((:'rp'::jsonb ->> 'status'), 'outside', 'paused: stays outside');
select clocked_test.eq((select count(*)::int from visits), 3, 'paused: no visit');
select clocked_test.act_as_admin();
select clocked_test.eq((select count(*)::int from events where user_id = :'alice' and client_event_id = 'e11'), 1, 'paused: event stored');
select clocked_test.eq((select count(*)::int from events where user_id = :'alice'), 13, 'every accepted event stored once');
select clocked_test.eq((select at from events where user_id = :'alice' and client_event_id = 'e4'), '2026-12-07 12:00+04'::timestamptz, 'stored event time clamped');
select clocked_test.act_as(:'alice');
select set_paused(false);
select clocked_test.at('2026-12-07 15:20+04');
select clocked_test.eq(record_event(:'o2', 'enter', '2026-12-07 15:20+04', 'e12') ->> 'status', 'inside', 'unpaused: tracking again');
select clocked_test.eq((select count(*)::int from visits), 4, 'unpaused: new visit');

-- idempotency is per user: bob may reuse alice's client_event_id
select clocked_test.act_as(:'bob');
select clocked_test.eq(record_event(:'o1', 'enter', '2026-12-07 15:00+04', 'e1') ->> 'status', 'inside', 'same client id, other user');
select clocked_test.act_as(:'dave');
select clocked_test.throws(format('select record_event(%L, ''enter'', now(), ''d1'')', :'o1'), 'not_member', 'no group');

-- ---------------------------------------------------------------------------
-- add_manual_visit (bob)
-- ---------------------------------------------------------------------------
select clocked_test.at('2026-12-09 12:00+04');
select clocked_test.act_as(:'bob');
select record_event(:'o1', 'exit', '2026-12-09 11:00+04', 'b-exit');  -- bob's visit: 7th 15:00 -> 9th 11:00 (geofence)
select clocked_test.throws(format('select add_manual_visit(%L, %L, %L)', :'o1', '2026-12-08 08:00+04', '2026-12-08 08:02+04'), 'invalid_range', 'shorter than 3 min');
select clocked_test.throws(format('select add_manual_visit(%L, %L, %L)', :'o1', '2026-12-05 08:00+04', '2026-12-06 00:01+04'), 'invalid_range', 'longer than 16 h');
select clocked_test.throws(format('select add_manual_visit(%L, %L, %L)', :'o1', '2026-12-09 11:30+04', '2026-12-09 12:30+04'), 'invalid_range', 'in the future');
select clocked_test.throws(format('select add_manual_visit(%L, %L, %L)', :'o1', '2026-12-09 10:00+04', '2026-12-09 09:00+04'), 'invalid_range', 'reversed');
select clocked_test.throws(format('select add_manual_visit(%L, %L, %L)', :'o1', '2026-12-08 08:00+04', '2026-12-08 09:00+04'), 'overlap', 'overlaps own geofence visit');
select add_manual_visit(:'o1', '2026-12-06 08:00+04', '2026-12-06 16:00+04') as m1 \gset
select clocked_test.eq((select edited from visits where id = :'m1'), true, 'manual visit edited');
select clocked_test.eq((select source from visits where id = :'m1'), 'manual', 'manual visit source');
select clocked_test.throws(format('select add_manual_visit(%L, %L, %L)', :'o2', '2026-12-06 15:59+04', '2026-12-06 18:00+04'), 'overlap', 'overlaps own manual visit');
select add_manual_visit(:'o2', '2026-12-06 16:00+04', '2026-12-06 17:00+04');  -- touching is fine
select clocked_test.throws(format('select add_manual_visit(%L, %L, %L)', :'o1', '2026-12-05 08:00+04', '2026-12-05 09:00+04'), 'edit_limit', 'third edit in 7 days');
select clocked_test.at('2026-12-16 12:01+04');
select clocked_test.ok(add_manual_visit(:'o1', '2026-12-05 08:00+04', '2026-12-05 09:00+04') is not null, 'rolling window frees up after 7 days');
-- overlap with an open visit
select record_event(:'o1', 'enter', '2026-12-16 10:00+04', 'b-open');
select clocked_test.throws(format('select add_manual_visit(%L, %L, %L)', :'o1', '2026-12-16 10:30+04', '2026-12-16 11:00+04'), 'overlap', 'overlaps open visit');
select clocked_test.eq((select count(*)::int from visits), 5, 'bob sees his 5 visits');
