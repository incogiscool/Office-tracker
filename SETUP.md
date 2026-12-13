# Clocked — setup

From zero to friends on TestFlight. Do the sections in order.
Needs: Supabase CLI (`brew install supabase/tap/supabase`), bun, an Apple Developer account, the Expo account `adameltaha`.

## A. Supabase

1. Create a project at [supabase.com/dashboard](https://supabase.com/dashboard) (region close to the office). Save the DB password.
2. Link and push the schema (from the repo root):
   ```bash
   supabase login
   supabase link <project-ref>          # ref = the id in the dashboard URL
   supabase db push --remote            # applies supabase/migrations/* to the linked project
   ```
   `db push` without `--remote` targets your *local* stack.
3. **Auth → Sign In / Providers → Apple:** enable. In **Client IDs** put `com.adameltaha.clocked`. Native sign-in (`signInWithIdToken`) needs nothing else: no Services ID, no secret key. (Only add a Services ID, as the first client ID, if you ever want web sign-in.)
4. **Auth → Sign In / Providers → Email:** enabled. Under **Auth → Emails → Templates → Magic Link**, make sure the body shows `{{ .Token }}`, so friends get a 6-digit code instead of a link.
   The built-in mailer only sends a few emails an hour. If several friends use email, add your own SMTP (**Auth → Emails → SMTP**).
5. Deploy the push function and set its secrets:
   ```bash
   openssl rand -hex 32                                  # → your CRON_SECRET; keep it for step 6
   supabase functions deploy notify --no-verify-jwt
   supabase secrets set CRON_SECRET=<that value>
   supabase secrets set EXPO_ACCESS_TOKEN=<token>        # optional, only if Expo "enhanced push security" is on
   ```
   `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided to the function automatically.
   Pass `--no-verify-jwt` on every deploy (the function checks `CRON_SECRET` itself).
6. Tell the hourly job where to call (**SQL Editor**, run once):
   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/notify', 'notify_url');
   select vault.create_secret('<the same CRON_SECRET>', 'cron_secret');
   ```
   The job `clocked-notify` (every hour at :07) does nothing until both exist. To change one later: `select vault.update_secret(id, '<new>') from vault.secrets where name = 'cron_secret';`
7. Check it works:
   ```bash
   curl -i -X POST https://<project-ref>.supabase.co/functions/v1/notify -H "Authorization: Bearer <CRON_SECRET>"
   ```
   200 with `{"groups":…}` = good. 401 = secret mismatch. After the next :07, in SQL:
   `select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;`
8. **Project Settings → API:** copy the **Project URL** and the **anon / publishable key** into `mobile/.env`:
   ```
   EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon key>
   ```
   `.env` is git-ignored, so EAS cloud builds don't see it. Section B step 3 puts the same values on EAS.

## B. Expo / EAS

All commands from `mobile/`.

1. Sign in as `adameltaha` and create a **new** project (don't reuse getUGC's):
   ```bash
   cd mobile
   bunx eas-cli login
   bunx eas-cli whoami                  # must say adameltaha
   bunx eas-cli init                    # creates the project, writes extra.eas.projectId into app.json
   bunx eas-cli update:configure        # adds updates.url for OTA updates
   ```
2. Commit the `app.json` changes those two commands make.
3. Put the Supabase values on EAS, for both build environments:
   ```bash
   for env in development production; do
     bunx eas-cli env:set --name EXPO_PUBLIC_SUPABASE_URL --value https://<project-ref>.supabase.co --environment $env --visibility plaintext
     bunx eas-cli env:set --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value <anon key> --environment $env --visibility plaintext
   done
   ```
   (The anon key is public by design; RLS protects the data.)
4. Dev client (for your own phone while developing):
   ```bash
   bunx eas-cli device:create                                    # register your iPhone once (internal distribution)
   bunx eas-cli build --profile development --platform ios
   ```
   Install it from the link, then `bunx expo start` and open the project in the dev client.
   On the first iOS build, let EAS create the bundle ID, certificates and profile, and answer **yes** to setting up a **push notification key** (pushes don't arrive without it). EAS enables Sign in with Apple on the App ID from `app.json`.
5. Production build and upload to App Store Connect:
   ```bash
   bunx eas-cli build --profile production --platform ios
   bunx eas-cli submit --platform ios --latest
   ```
   The first submit creates the app record in App Store Connect. Processing takes ~10–15 min.

## C. TestFlight (friends)

1. App Store Connect → the app → **TestFlight**. Create an **internal** group first (Apple requires one before an external group) and add yourself.
2. **Test Information:** beta app description, feedback email, contact info. Under **Beta App Review Information**, give the reviewer a way in (see notes below) and paste the notes.
3. Create an **external** group (e.g. "Friends"), add the build, submit it for Beta App Review (once per version; usually ~1 day).
4. Once approved, add friends by email (or enable a public link and share it only with them). They install **TestFlight** first.
5. **Builds expire after 90 days.** JS-only changes go out over the air:
   ```bash
   bunx eas-cli update --channel production --message "what changed" --environment production
   ```
   Changes to native code, plugins, permissions or `app.json` native config change the runtime fingerprint: rebuild and resubmit (B5). Do that at least every ~80 days anyway.

**Beta review notes (paste-ready):**

> Clocked is a private app for a small group of friends to log when they arrive at and leave their shared office, shown as a friendly leaderboard.
>
> Why "Always" location: the app uses iOS region monitoring (geofencing) on one circle around the office, set by the group owner. iOS wakes the app only when the phone enters or leaves that circle, so arrivals and departures are logged even when the app is closed. The app never records or sends the user's coordinates: only "entered office" / "left office" and the time leave the device. There is no location history and no continuous GPS. Users can pause tracking or delete their account at any time in Settings. With "While Using" permission only, the app still works through a manual check-in button.
>
> Sign-in: use Sign in with Apple (or email code), then enter the invite code **XXXXXX** to join our test group. The office geofence won't trigger for you remotely; use the manual check-in on the Today screen to see the leaderboard.

Make an invite code for the reviewer in Admin first (D3) and replace `XXXXXX`.

## D. First run

1. Open the app, sign in, **create the group** (name, timezone; Dubai is the default).
2. Grant location **Always** and notifications when asked.
3. Go to the office. In **Admin**, set the office pin **while standing in it** (radius 150 m is the default; 100–1000 m). Check work days (Mon–Fri default).
4. **Admin → invite code**, share it with friends (in a private chat). Codes expire and have limited uses; make a new one any time.

## E. Testing tips

- **Exit / merge:** walk out of the circle for **more than 5 min** and come back: you get an exit, then a new visit. Out and back within 5 min merges into the same visit.
- **Enter** counts after ~3 min inside; walking past doesn't count. Visits under 3 min are ignored in stats.
- **Simulator:** Features → Location → Custom Location… — set the office coordinates, then a point > radius away, to fire enter/exit. (Geofencing in the Simulator is slower and less reliable than on a phone; confirm on a real device.)
- **Pushes:** overtake pushes compare with the previous hour's board, so two runs are needed (the first run of each week only takes a snapshot). Trigger runs by hand with the `curl` in A7. The Friday recap goes out once, between 17:00 and 17:59 group time.
- **Cron history:** `select * from cron.job_run_details order by start_time desc limit 10;`; HTTP replies: `select * from net._http_response order by created desc limit 10;`.
