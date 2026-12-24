#!/usr/bin/env bash
# Puts a backup into an EMPTY project whose structure was just created by this repository's migrations, then compares.
#   DB_URL=… BACKUP_KEY=key.pem CONFIRM_TARGET=<host:port of DB_URL> bash ops/backup/restore.sh <backup.tar.gz.cms>
# Why migrations first: the dump holds no scheduled jobs, no triggers on auth.users, no storage policies and no migration
# history; the migrations create all four. Refuses a target that already has users, and a target on another migration.
set -euo pipefail
: "${DB_URL:?}" "${BACKUP_KEY:?}"
here=$(cd "$(dirname "$0")" && pwd)
file=${1:?backup file}
PSQL=${PSQL:-psql}
host=$(sed -E 's#^[a-z]+://([^@/]*@)?([^/?]+).*#\2#' <<<"$DB_URL")
[ "${CONFIRM_TARGET:-}" = "$host" ] || { echo "restore: set CONFIRM_TARGET=$host if that is really the target" >&2; exit 2; }
work=$(mktemp -d "${TMPDIR:-/tmp}/saleem-restore.XXXXXX")
trap 'rm -rf "$work"' EXIT
[ ! -f "$file.sha256" ] || (cd "$(dirname "$file")" && sha256sum -c --quiet "$(basename "$file").sha256")
openssl cms -decrypt -binary -inform DER -in "$file" -inkey "$BACKUP_KEY" | tar -C "$work" -xzf -

sql() { $PSQL "$DB_URL" -v ON_ERROR_STOP=1 -X "$@" | tr -d '\r'; }
[ "$(sql -Atc 'select count(*) from auth.users')" = 0 ] || { echo "restore: the target already has users; nothing was changed" >&2; exit 2; }
want=$(sed -n 's/^migration: //p' "$work/manifest.txt")
have=$(sql -Atc 'select max(version) from supabase_migrations.schema_migrations')
[ "$want" = "$have" ] || { echo "restore: the backup is at migration $want, the target at $have. Apply the migrations up to $want first." >&2; exit 2; }

# Rows the migrations created (rules, plans, the bucket) give way to the backup's. One transaction: all or nothing.
{
  echo 'begin; set local session_replication_role = replica;'
  grep -oE '^COPY "public"\."[a-z0-9_]+"' "$work/data.sql" | sed 's/^COPY //' | paste -sd, | sed 's/^/truncate /; s/$/ cascade;/'
  echo "delete from storage.buckets;"
  cat "$work/data.sql"
  echo 'commit;'
} | sql -q >/dev/null
sql <"$here/manifest.sql" >"$work/after.txt"
if diff "$work/manifest.txt" "$work/after.txt"; then echo "RESTORE OK: $(grep -c '^table' "$work/after.txt") tables, $(grep -c '^job' "$work/after.txt") scheduled jobs, identical to the backup"
else echo "RESTORE DIFFERS (lines above: < backup, > restored)" >&2; exit 1; fi
