# Clocked

A private iOS app for a small group of friends. It notices when you arrive at and leave the office, and turns that into a weekly leaderboard with points, streaks, titles and badges.
Invite-only, shipped through TestFlight. Nothing else is tracked.

## Privacy promise

- The geofence runs on the phone. iOS wakes the app only when you **enter or leave** the office circle.
- **No coordinates ever leave the phone.** The server gets `{ office_id, enter|exit, time }` and nothing more. The only location stored anywhere is the office pin the owner sets.
- No location history, no continuous GPS.
- **Pause** any time. **Delete me** wipes your account and every visit.
- Choose what friends see: your clock times (`08:47 → 19:12`) or only your totals (`10h 25m`).

## Repo map

| Path | What |
|---|---|
| `SPEC.md` | The product |
| `CONTRACT.md` | Backend ⇄ app contract (wins on details) |
| `SETUP.md` | Deploy: Supabase, EAS, TestFlight, first run |
| `mobile/` | Expo SDK 58 app (expo-router, `src/app` screens, `src/lib` API, geofence, queue) |
| `supabase/migrations/` | Schema, RLS, RPCs, cron jobs |
| `supabase/functions/notify/` | Hourly Edge Function: overtake pushes + Friday recap (`logic.ts` is the pure part) |
| `supabase/config.toml` | Supabase CLI config |

## Quick start

```bash
cd mobile
bun install
cp .env.example .env            # fill in your Supabase URL + anon key
bunx expo start                 # needs a dev client build (see SETUP.md), not Expo Go
```

Tests: `bun test supabase/functions/notify/logic.test.ts` (repo root), `cd mobile && bun run typecheck && bun test src`.

Full deploy: [SETUP.md](SETUP.md).
