# Office Tracker — spec v0.1

Private iOS app for a small group (us + close friends). It logs **when you arrive at and leave the office**, and turns that into a leaderboard. Nothing else is tracked.

Working name: **Clocked** (rename freely).

---

## 1. Goals / non-goals

| Goal | Non-goal |
|---|---|
| Automatic check-in/out when you enter/leave the office | Tracking where anyone is outside the office |
| Leaderboard: hours, first in, last out, streaks | Productivity, screen time, apps, contacts |
| Invite-only group, ~5–30 people | Public App Store listing |
| Works with the app closed | Android (later, if wanted) |

---

## 2. Privacy model (the core promise)

1. **The geofence runs on the phone.** iOS watches one circle (the office) and wakes the app only on *enter* / *exit*.
2. **No coordinates ever leave the phone.** The server gets `{ office_id, type: enter|exit, at }`. That's it.
3. **No location history is stored**, on device or server. No continuous GPS.
4. **Pause button:** stop tracking any time (shown to others as "paused", not as a gap).
5. **Delete me:** wipes your account and every visit row.
6. **Visibility setting** per user: `times` (others see 08:47 → 19:12) or `totals` (others see 10h 25m only).
7. Permission copy says exactly this: *"Clocked only notices when you enter or leave the office. It never records where you are anywhere else."*

---

## 3. How tracking works

- **iOS region monitoring** via `expo-location` `startGeofencingAsync` + `expo-task-manager`. Survives app kill and reboot; iOS relaunches the app in the background on a boundary cross.
- Needs **"Always" location** permission. "While using" = manual check-in only (fallback).
- **Office** = center + radius. Radius **150 m** default (iOS is unreliable below ~100 m).
- **Debounce:**
  - Enter counts after you've been inside **3 min** (ignores walking past).
  - Exit counts after you've been outside **5 min** (ignores lunch run to the lobby / GPS jitter). Short exits are merged into one visit.
- **Offline:** events queue on-device (SecureStore/SQLite) and sync when online, with the original timestamp.
- **Missed exit** (phone died): open visit auto-closes at **last known heartbeat** or **23:59 local**, whichever first, and is flagged `auto_closed`.
- **Overnight:** visits split at midnight for daily stats.
- **Manual fix:** "I forgot / my phone died" edit allowed, max **2/week**, marked ✏️ on the leaderboard and excluded from records/badges.

### Anti-cheat (light — it's friends)

| v1 | v2 (optional) |
|---|---|
| Edits are visible (✏️) | Also require office **Wi-Fi SSID** match on enter (needs "Access WiFi Info" entitlement) |
| Visits > 16 h flagged | Random "still here?" push, no answer = visit ends |
| Simulator / mock-location builds refused (`Device.isDevice`) | |

---

## 4. Screens

1. **Onboarding** — Sign in with Apple → enter invite code → location explainer → permission prompt.
2. **Home (Today)**
   - Big status: `In office · 6h 12m` or `Not in office`.
   - Today's arrival time, live timer.
   - "Who's in now" row of avatars (respects visibility setting).
   - Manual check-in/out button (fallback).
3. **Leaderboard**
   - Tabs: **Today · Week · Month · All-time**.
   - Sort by: **Hours** (default) · **Earliest avg arrival** · **Latest avg exit** · **Streak**.
   - Row: rank, avatar, name, hours, avg in → avg out, streak 🔥, badges.
4. **Me / History**
   - Calendar heatmap (hours per day).
   - Visit list per day: `08:47 → 19:12 (10h 25m)`.
   - Personal bests.
5. **Settings** — visibility (`times`/`totals`), pause, notifications, delete account.
6. **Admin (owner only)** — set office pin + radius on a map, make invite codes, remove members, set work days (e.g. Mon–Fri / Sun–Thu).

---

## 5. Gamification

**Points** (keeps it from being "who sleeps at the office"):

| Action | Points |
|---|---|
| Each full hour in office | 10 |
| Hours counted per day | capped at **12** |
| First in of the day | +15 |
| Last out of the day | +15 |
| Work-day streak (each day in a row ≥ 4 h) | +5 × streak day, max +50 |

**Daily titles** (shown on Home, reset at midnight): 🐓 *Early Bird* (first in), 🦉 *Night Owl* (last out), 🏋️ *Iron Man* (most hours).

**Badges** (permanent): 
- *Before 7* — arrive before 07:00
- *Closer* — last out 5 times
- *Perfect Week* — every work day ≥ 8 h
- *100 Club* — 100 h in a month
- *Streak 10 / 30*

**Pushes** (all optional): "Sara just passed you on the weekly board", "You're 40 min from Iron Man today", Friday weekly recap.

**Health guard:** no extra points past 12 h/day, and a gentle note above 60 h/week. Keeps it fun, not toxic.

---

## 6. Data model (Postgres)

```
users        id, apple_sub, name, avatar_url, visibility (times|totals),
             paused_at, created_at
groups       id, name, owner_id, timezone (e.g. Asia/Dubai), work_days int[]
offices      id, group_id, name, lat, lng, radius_m        -- office location, not people
memberships  group_id, user_id, role (owner|member), joined_at
invites      code, group_id, created_by, expires_at, uses_left
visits       id, user_id, office_id, entered_at, exited_at null,
             source (geofence|manual), auto_closed bool, edited bool
events       id, user_id, office_id, type (enter|exit), at, received_at,
             client_event_id unique                        -- idempotent sync
```

- Daily/weekly stats = SQL views over `visits` (no stored totals → no drift).
- Row-level security: you can read visits of people **in your group**, write only your own. Visibility `totals` is enforced in the view, not the app.

---

## 7. Stack (reuse what we know)

| Piece | Choice | Why |
|---|---|---|
| App | **Expo (SDK 57) + expo-router + TypeScript** | Same as getUGC mobile |
| Location | `expo-location` + `expo-task-manager` | Native geofencing, background wake |
| Backend | **Supabase** (Postgres + Auth + RLS + Edge Functions) | No server to run; RLS does the "only my group" rule |
| Auth | Sign in with Apple (+ email OTP fallback) | No passwords |
| Push | Expo push (same as getUGC) | Already know it |
| Cron | Supabase scheduled function | Auto-close visits at 23:59, daily titles, weekly recap |
| Builds | **EAS Build + EAS Submit**, owner `adameltaha` | Same Expo account as getUGC |

Alt: Next.js + Prisma on Vercel like getUGC. More work for a friends app; Supabase is the faster path.

---

## 8. Distribution (private)

We already have a paid Apple Developer account (getUGC ships through it as `com.getugc.app`).

- New bundle ID, e.g. `com.adameltaha.clocked`, new EAS project under `adameltaha`.
- **TestFlight external testing**, invite by email (or a link we don't share). Up to 10,000 testers.
  - Needs a light **Beta App Review** once per version. Expect them to ask why "Always" location is needed → the privacy copy above answers it.
  - Builds expire after **90 days** → rebuild/OTA (EAS Update) to keep it alive.
- Internal TestFlight skips review but each tester must be an App Store Connect user → fine for 2–3 people, not for friends.
- Skip: Unlisted App Store release (full review, overkill), Ad Hoc (manual UDIDs).

`Info.plist` strings needed: `NSLocationAlwaysAndWhenInUseUsageDescription`, `NSLocationWhenInUseUsageDescription`. Background mode: `location` (for region wake-ups).

---

## 9. Build plan

| # | Milestone | Done when |
|---|---|---|
| 1 | Supabase schema + RLS + Apple sign-in | Can sign in, join a group by code |
| 2 | Geofence task + event queue + sync | Walking in/out of office creates a visit with app closed |
| 3 | Home + History | See today's timer and past days |
| 4 | Leaderboard + points + titles | Weekly board matches hand-checked numbers |
| 5 | Badges, streaks, pushes | Push fires on overtake |
| 6 | Admin screen (map pin, invites) | Owner sets office without touching DB |
| 7 | TestFlight external + invite friends | Friends installed, data flowing |

Rough size: **~1–2 weeks** solo for 1–4, polish after.

---

## 10. Decisions taken for v1 (change any time)

1. One group per user; a group can have up to 20 offices, one shared board.
2. Work days Mon–Fri, timezone Asia/Dubai (both editable in Admin).
3. Default visibility: `times`.
4. iOS only.
5. Board ranks by points; hours, in/out and streak are one tap away.

Details: `CONTRACT.md`.
