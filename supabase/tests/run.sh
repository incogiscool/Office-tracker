#!/usr/bin/env bash
# Spins up a throwaway Postgres, applies bootstrap (Supabase stand-ins) + every migration,
# then runs each supabase/tests/sql/*.sql against its own fresh copy. Exit 1 on any failure.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
PORT="${CLOCKED_TEST_PORT:-54399}"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/clocked-pg.XXXXXX")"
chmod 755 "$WORK"

# initdb/postgres refuse to run as root.
as_pg() {
  if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi
}
[ "$(id -u)" = 0 ] && chown postgres "$WORK"

cleanup() {
  as_pg "$PGBIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

as_pg "$PGBIN/initdb" -D "$WORK/data" -U postgres --auth=trust -E UTF8 --no-locale >/dev/null
as_pg "$PGBIN/pg_ctl" -D "$WORK/data" -l "$WORK/postgres.log" -w \
  -o "-k $WORK -p $PORT -c listen_addresses='' -c fsync=off" start >/dev/null

PSQL=(psql -X -q -v ON_ERROR_STOP=1 -h "$WORK" -p "$PORT" -U postgres)

"${PSQL[@]}" -d postgres -c "create database clocked_template" >/dev/null
"${PSQL[@]}" -d clocked_template -f "$HERE/bootstrap.sql" >/dev/null
# Default: the core migrations (2026121300000N_*). Later ones (e.g. 0001x push/notify) need
# real pg_cron + pg_net, which a plain local Postgres doesn't have; CLOCKED_ALL_MIGRATIONS=1 tries them.
for m in "$ROOT"/migrations/*.sql; do
  case "$(basename "$m")" in
    2026121300000[0-9]_*) ;;
    *) if [ "${CLOCKED_ALL_MIGRATIONS:-0}" != 1 ]; then echo "skip     $(basename "$m")"; continue; fi ;;
  esac
  echo "migrate  $(basename "$m")"
  "${PSQL[@]}" -d clocked_template -f "$m" >/dev/null 2>"$WORK/migrate.err" || {
    cat "$WORK/migrate.err"; echo "FAILED migration $(basename "$m")"; exit 1; }
done

fail=0
total=0
for t in "$HERE"/sql/*.sql; do
  name="$(basename "$t" .sql)"
  db="t_${name//[^a-zA-Z0-9]/_}"
  "${PSQL[@]}" -d postgres -c "create database $db template clocked_template" >/dev/null
  if out="$("${PSQL[@]}" -d "$db" -f "$t" 2>&1)"; then
    n="$("${PSQL[@]}" -d "$db" -tAc "select case when is_called then last_value else 0 end from clocked_test.passed")"
    total=$((total + n))
    printf 'ok       %-28s %4s assertions\n' "$name" "$n"
  else
    fail=1
    printf 'FAIL     %s\n' "$name"
    echo "$out" | grep -E 'ERROR|FAIL|DETAIL|HINT|CONTEXT|LINE' | sed 's/^/         /'
  fi
done

if [ "$fail" -ne 0 ]; then
  echo "FAILED"
  exit 1
fi
echo "all green ($total assertions)"
