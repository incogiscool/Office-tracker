# Clocked — build contract (v1)

Source of truth for backend ⇄ app. `SPEC.md` is the product; this file wins on details.

## Decisions (assumed, change later)

- Name **Clocked**, bundle `com.adameltaha.clocked`, scheme `clocked`. iOS first.
- One **group** per user in v1 (`memberships.user_id` unique). A group may have **several offices** (≤ 20, iOS region limit).
- Group timezone default **Asia/Dubai**; work days default **Mon–Fri** (ISO dow `{1,2,3,4,5}`).
- Default visibility **`times`**. `totals` hides your clock times from others (hours still shown).
- Leaderboard ranks by **points** (hours shown in every row; app can re-sort client-side).
- Backend: **Supabase** (Postgres 15+, Auth, RLS, pg_cron, Edge Functions). Auth: Sign in with Apple (`signInWithIdToken`) + email OTP fallback.
- No coordinates of people ever reach the server. Only office centres (set by the owner) are stored.

## Tables (schema `public`)

```
profiles     id uuid pk -> auth.users(id) on delete cascade, name text not null default 'New player',
             avatar_emoji text not null default '🙂', visibility text not null default 'times' check in ('times','totals'),
             paused_at timestamptz, created_at timestamptz default now()
             -- created by trigger on auth.users insert (name from raw_user_meta_data->>'full_name' / 'name' if present)
groups       id uuid pk default gen_random_uuid(), name text, owner_id uuid -> profiles, timezone text default 'Asia/Dubai',
             work_days int[] default '{1,2,3,4,5}', created_at
offices      id uuid pk, group_id -> groups on delete cascade, name text, lat float8, lng float8,
             radius_m int default 150 check between 100 and 1000, created_at
memberships  group_id, user_id unique, role text check in ('owner','member'), joined_at; pk(group_id,user_id)
invites      code text pk (6 chars, A-Z2-9 without I O 0 1), group_id, created_by, expires_at, uses_left int
visits       id uuid pk, user_id, office_id -> offices on delete cascade, entered_at timestamptz not null,
             exited_at timestamptz null, source text check in ('geofence','manual') default 'geofence',
             auto_closed bool default false, edited bool default false, created_at
events       id bigserial, user_id, office_id, type text check in ('enter','exit'), at timestamptz,
             source text, received_at default now(), client_event_id text not null; unique(user_id, client_event_id)
push_tokens  token text pk, user_id -> profiles on delete cascade, created_at
```

RLS on every table. Clients may `select` only: own `profiles` row, own `visits`, own `push_tokens`, offices/groups/memberships of their own group. **All writes and all cross-user reads go through the RPCs below** (`security definer`, `set search_path = public`, check `auth.uid()`, raise exceptions with the listed codes as the message).

## Rules

- **Local day** = date in the group's timezone. A visit spanning midnight is split per day.
- A closed visit shorter than **3 min** is ignored in stats (walk-past).
- **Exit merge:** an `enter` within **5 min** of the user's last visit `exited_at` at the same office re-opens that visit (`exited_at = null`) instead of opening a new one.
- `record_event` is idempotent on `(user, client_event_id)`. `at` later than now() → now(); older than 48 h → `stale_event`.
- `enter` while a visit is already open → no-op. `exit` with no open visit → no-op. Exit at an office other than the open visit's → no-op.
- While paused: events are stored but don't change visits. Pausing closes an open visit at now().
- **Auto-close** (`auto_close_visits()`, pg_cron hourly): a visit still open at 04:00 local the day after it started is closed at 23:59:59 local of its start day, `auto_closed = true`.
- **Day stats** per user/day: `seconds` (sum of day pieces; open visit counts up to now()); `first_in` = earliest real `entered_at` that day; `last_out` = latest real `exited_at` that day from a non-auto-closed visit (null if none or still inside); `edited` = any edited visit that day.
- **Points per day**: `floor(least(seconds, 43200) / 3600) * 10` + 15 if first in of the group that day + 15 if last out of the group that day (only for days before today) + streak bonus `least(5 * streak_at_day, 50)` on days ≥ 4 h. Edited days never get first-in / last-out. Ties share.
- **Streak** = consecutive group work days with ≥ 4 h. Non-work days neither break nor extend it. Today doesn't break it until the day is over.
- **Badges**: `before_7` (non-edited first_in before 07:00 local), `closer` (last out of the group on 5+ days), `perfect_week` (an ISO week where every work day ≥ 8 h), `club_100` (a calendar month ≥ 100 h), `streak_10`, `streak_30` (best streak). `earned_at` = first local date it was earned.
- **Periods**: `today`, `week` (ISO week, Monday start, local), `month` (calendar month, local), `all`.

## RPCs (`supabase.rpc(name, args)`)

Membership / profile
- `create_group(p_name text, p_timezone text default 'Asia/Dubai') → uuid` — caller becomes owner. Err `already_in_group`.
- `join_group(p_code text) → uuid` — Err `invalid_code`, `already_in_group`. Decrements `uses_left`.
- `leave_group() → void` — owner can't leave while others remain (`owner_cannot_leave`).
- `my_context() → jsonb`:
  `{ profile: {id,name,avatar_emoji,visibility,paused_at}, group: {id,name,timezone,work_days,role} | null, offices: [{id,name,lat,lng,radius_m}] }`
- `update_profile(p_name text default null, p_avatar_emoji text default null, p_visibility text default null) → void` — name 1–30 chars.
- `set_paused(p_paused boolean) → void`
- `register_push_token(p_token text) → void` (upsert; moves token to caller)
- `delete_account() → void` — deletes the caller's auth user (cascades everything). Owner with other members → `owner_cannot_leave`.
- `list_members() → table(user_id uuid, name text, avatar_emoji text, role text, joined_at timestamptz)`

Tracking
- `record_event(p_office_id uuid, p_type text, p_at timestamptz, p_client_event_id text, p_source text default 'geofence') → jsonb` `{ status: 'inside'|'outside', visit_id: uuid|null, paused: bool }`. Err `not_member`, `stale_event`, `bad_type`.
- `add_manual_visit(p_office_id uuid, p_entered_at timestamptz, p_exited_at timestamptz) → uuid` — `edited = true`, `source='manual'`. Max 2 per rolling 7 days (`edit_limit`), duration 3 min–16 h and not in the future (`invalid_range`), no overlap with own visits (`overlap`).
- `who_is_in() → table(user_id uuid, name text, avatar_emoji text, office_id uuid, office_name text, entered_at timestamptz null)` — `entered_at` null for other users with visibility `totals`.

Stats
- `get_leaderboard(p_period text) → table(user_id uuid, name text, avatar_emoji text, rank int, points int, seconds bigint, days int, avg_in_minutes int null, avg_out_minutes int null, streak int, first_in_count int, last_out_count int, edited boolean, is_in boolean, paused boolean)` — every group member (0s included), ordered by rank (points desc, seconds desc). avg_* = minutes after local midnight over non-edited days, null for others with `totals`. `streak` is the current streak (not period-bound).
- `get_today_titles() → table(title text, user_id uuid, name text, avatar_emoji text)` — `early_bird` (earliest first_in today), `iron_man` (most seconds today), `night_owl` (last out of the most recent previous day with any exit). Ties: one row each.
- `get_my_days(p_from date, p_to date) → table(day date, seconds bigint, first_in timestamptz, last_out timestamptz, points int, edited boolean, auto_closed boolean)` — only days with seconds > 0.
- `get_my_stats() → jsonb` `{ streak, best_streak, best_day_seconds, week_seconds, week_points, month_seconds, total_seconds }`
- `get_badges(p_user uuid default null) → table(badge text, earned_at date)` — null = caller; any member of the same group.
- Extra error codes: `not_authenticated`, `invalid_name`, `invalid_timezone`, `invalid_avatar`, `invalid_visibility`, `invalid_token`, `invalid_work_days`, `invalid_location`, `invalid_radius`, `not_found`, `bad_period`.
- Own visits: `select * from visits where entered_at >= … order by entered_at desc` (RLS).

Owner only (Err `not_owner`)
- `update_group(p_name text, p_timezone text, p_work_days int[]) → void`
- `upsert_office(p_id uuid, p_name text, p_lat float8, p_lng float8, p_radius_m int) → uuid` — p_id null = create. Max 20 (`office_limit`).
- `delete_office(p_id uuid) → void`
- `create_invite(p_uses int default 10, p_days int default 14) → text`
- `remove_member(p_user uuid) → void`

## App layout (`mobile/`, Expo SDK 58, expo-router, `@/*` → `src/*`)

```
src/lib/types.ts       contract types (above)            [shared, owned by lead]
src/lib/api.ts         typed RPC wrappers                [shared, owned by lead]
src/lib/supabase.ts    client (AsyncStorage session)     [shared, owned by lead]
src/lib/session.tsx    auth + my_context provider        [core]
src/lib/geofence.ts    TaskManager task, region sync     [core]
src/lib/queue.ts       offline event queue + flush       [core]
src/lib/geo.ts         haversine, inside-office check    [core]
src/lib/push.ts        Expo push token registration      [core]
src/lib/format.ts      durations, clock times, badges    [ui]
src/lib/theme.ts       colours, spacing, fonts           [ui]
src/components/*       shared UI                         [ui]
src/app/_layout.tsx    providers + auth gate             [core]
src/app/sign-in.tsx, src/app/onboarding/*                [core]
src/app/(tabs)/_layout.tsx, index.tsx (Today), leaderboard.tsx, history.tsx   [ui]
src/app/(tabs)/settings.tsx                              [core]
src/app/admin.tsx, src/app/member/[id].tsx               [ui]
```

Data fetching: `@tanstack/react-query`. Query keys: `['context']`, `['leaderboard', period]`, `['whoIsIn']`, `['titles']`, `['myDays', from, to]`, `['myStats']`, `['badges', userId]`, `['visits']`, `['members']`.
