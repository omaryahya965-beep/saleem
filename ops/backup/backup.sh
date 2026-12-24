#!/usr/bin/env bash
# One backup: database (roles, structure, data) + manifest, packed and encrypted. It never leaves a readable file behind.
#   DB_URL=… BACKUP_CERT=cert.pem bash ops/backup/backup.sh <output folder>
# DB_URL is read from the environment and never printed. BACKUP_CERT holds only the PUBLIC key: the machine that makes
# backups cannot read them. The private key stays with the owner, offline (see qa/BACKUP_STRATEGY.md).
# Needs: supabase CLI (with Docker), psql (PSQL can name another command), openssl, tar.
set -euo pipefail
: "${DB_URL:?}" "${BACKUP_CERT:?}"
here=$(cd "$(dirname "$0")" && pwd)
out=${1:?output folder}
SUPABASE=${SUPABASE:-supabase}
PSQL=${PSQL:-psql}
work=$(mktemp -d "${TMPDIR:-/tmp}/saleem-backup.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir -p "$out"

dump() { # file, options…
  local f=$1; shift
  $SUPABASE db dump --db-url "$DB_URL" -f "$work/$f" "$@" >"$work/log" 2>&1 || { sed -E 's#postgres(ql)?://[^ ]+#<url>#g' "$work/log" >&2; exit 1; }
  [ -s "$work/$f" ] || { echo "backup: $f is empty" >&2; exit 1; }
}
dump roles.sql --role-only
dump schema.sql
dump data.sql --use-copy --data-only -x storage.buckets_vectors -x storage.vector_indexes
$PSQL "$DB_URL" -v ON_ERROR_STOP=1 -X <"$here/manifest.sql" | tr -d '\r' >"$work/manifest.txt"
# A dump that ends early must not pass for a backup.
grep -q '^COPY "auth"."users"' "$work/data.sql" && grep -q '^COPY "public"."promotions"' "$work/data.sql"
tail -c 200 "$work/data.sql" | grep -q 'RESET ALL' || { echo "backup: data.sql is incomplete" >&2; exit 1; }

rm -f "$work/log"
file="$out/saleem-db-$(date -u +%Y%m%dT%H%M%SZ).tar.gz.cms"
tar -C "$work" -czf - roles.sql schema.sql data.sql manifest.txt |
  openssl cms -encrypt -binary -stream -aes256 -outform DER -out "$file" "$BACKUP_CERT"
(cd "$out" && sha256sum "$(basename "$file")" >"$(basename "$file").sha256")
echo "$file"
