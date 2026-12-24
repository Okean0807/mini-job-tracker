#!/usr/bin/env bash
# v1.2 backup_snapshots on a throwaway, socket-only PostgreSQL. Never point this at Supabase.
set -euo pipefail
cd "$(dirname "$0")/../.."
BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"
DIR="$(mktemp -d)"; chmod 700 "$DIR"
AS=(); if [ "$(id -u)" = 0 ]; then chown postgres "$DIR"; AS=(runuser -u postgres --); fi
trap '"${AS[@]}" "$BIN/pg_ctl" -D "$DIR/d" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT
"${AS[@]}" "$BIN/initdb" -D "$DIR/d" -U postgres -A trust >/dev/null
"${AS[@]}" "$BIN/pg_ctl" -D "$DIR/d" -w -l "$DIR/log" -o "-c listen_addresses='' -k $DIR" start >/dev/null
q() { "${AS[@]}" "$BIN/psql" -X -q -A -t -v ON_ERROR_STOP=1 -h "$DIR" -U postgres "$@"; }
M=supabase/migrations
V12=20261224000000_v12_backup_snapshots
ROLLBACK=supabase/pending/$V12.rollback.sql

q < scripts/db-tests/pr140_stub.sql >/dev/null
sed -n '/CREATE TABLE public.backups/,/ENABLE ROW LEVEL SECURITY/p' $M/20260812221841_*.sql | q
q -c 'CREATE POLICY "Users manage own backup" ON public.backups FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)'
q < $M/20261214000000_v11_cloud_consent_and_e2e_guard.sql
before="$(q -c "select md5(pg_get_functiondef('public.withdraw_cloud_consent()'::regprocedure))")"
q < $M/$V12.sql 2>/dev/null; q < $M/$V12.sql 2>/dev/null; echo "PASS forward x2"
q < scripts/db-tests/v12_snapshots_assert.sql | grep -E '^PASS'

# Race: an insert still in flight while the user withdraws must not leave a row behind.
U=11111111-1111-1111-1111-111111111111
S="set role authenticated; set request.jwt.claim.sub='$U';"
q -c "$S select * from public.grant_cloud_consent('v', repeat('a',64), 'de')" >/dev/null
E="$(q -c "select consent_epoch from public.user_cloud_consent where user_id='$U'")"
q -c "$S begin; insert into public.backup_snapshots(user_id,reason,source_rev,payload,consent_epoch) values ('$U','manual',1,t.env($E),$E); select pg_sleep(2); commit;" >/dev/null &
sleep 0.7
q -c "$S select * from public.withdraw_cloud_consent()" >/dev/null
wait
q -c "select t.ok(count(*) = 0, 'race: withdraw waits for in-flight insert') from public.backup_snapshots"

q < "$ROLLBACK" 2>/dev/null; q < "$ROLLBACK" 2>/dev/null
q -c "select t.ok(to_regclass('public.backup_snapshots') is null, 'rollback x2 drops table')"
q -c "select t.ok(md5(pg_get_functiondef('public.withdraw_cloud_consent()'::regprocedure)) = '$before', 'rollback restores withdraw_cloud_consent')"
q < $M/$V12.sql 2>/dev/null; echo "PASS re-apply after rollback"
