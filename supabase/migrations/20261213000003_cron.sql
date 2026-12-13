-- Clocked: hourly auto-close of visits left open (missed exit, dead phone). See CONTRACT.md Rules.
-- On Supabase, pg_cron is available and created here. Where it isn't (local test cluster),
-- the extension step is skipped and cron.schedule is used only if a `cron` schema exists.

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
  end if;
end;
$$;

do $$
begin
  if to_regnamespace('cron') is not null then
    -- Named job: re-running this migration updates the job instead of adding a second one.
    perform cron.schedule('clocked-auto-close-visits', '5 * * * *', 'select public.auto_close_visits()');
  else
    raise notice 'pg_cron not available: auto_close_visits() is not scheduled';
  end if;
end;
$$;
