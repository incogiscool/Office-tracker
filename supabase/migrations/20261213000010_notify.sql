-- Clocked: state for the `notify` Edge Function + its hourly schedule.
-- The function (supabase/functions/notify) uses the service role; clients never
-- read or write these tables (RLS on, no policies, grants revoked).

create table if not exists public.rank_snapshots (
  group_id   uuid not null references public.groups(id) on delete cascade,
  week_start date not null,                -- ISO Monday, group-local
  user_id    uuid not null references public.profiles(id) on delete cascade,
  rank       int  not null,
  updated_at timestamptz not null default now(),
  primary key (group_id, week_start, user_id)
);

create table if not exists public.recap_sent (
  group_id   uuid not null references public.groups(id) on delete cascade,
  week_start date not null,
  sent_at    timestamptz not null default now(),
  primary key (group_id, week_start)
);

alter table public.rank_snapshots enable row level security;
alter table public.recap_sent     enable row level security;
revoke all on public.rank_snapshots from anon, authenticated;
revoke all on public.recap_sent     from anon, authenticated;
grant select, insert, update, delete on public.rank_snapshots to service_role;
grant select, insert, update, delete on public.recap_sent     to service_role;

-- ---------- schedule: every hour at :07 ----------
-- URL and secret differ per project, so the job reads them from Vault at run
-- time (one-time setup in SETUP.md):
--   select vault.create_secret('https://<ref>.supabase.co/functions/v1/notify', 'notify_url');
--   select vault.create_secret('<same value as the CRON_SECRET function secret>', 'cron_secret');
-- Until both exist the job does nothing.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'clocked-notify',
  '7 * * * *',
  $job$
  select net.http_post(
    url := s.url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || s.secret
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  )
  from (
    select
      (select decrypted_secret from vault.decrypted_secrets where name = 'notify_url')  as url,
      (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret') as secret
  ) s
  where s.url is not null and s.secret is not null;
  $job$
);
