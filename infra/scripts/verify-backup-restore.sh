#!/usr/bin/env bash
set -euo pipefail

# Non-destructive backup/restore drill:
# dump source -> verify checksum -> restore into a temporary database ->
# compare table and row counts -> drop the temporary database.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
VERIFY_DB="${VERIFY_DB:-wearehere_restore_verify}"
BACKUP_DIR="${BACKUP_DIR:-${ROOT_DIR}/infra/backups}"

: "${DATABASE_URL:?DATABASE_URL is required}"

eval "$(python3 - <<'PY'
import os, urllib.parse
url = urllib.parse.urlparse(os.environ["DATABASE_URL"])
print(f'SOURCE_DB={(url.path or "/").lstrip("/").split("?")[0]}')
print(f'PGHOST={url.hostname or "localhost"}')
print(f'PGPORT={url.port or 5432}')
print(f'PGUSER={urllib.parse.unquote(url.username or "")}')
print(f'PGPASSWORD={urllib.parse.unquote(url.password or "")}')
PY
)"
export PGHOST PGPORT PGUSER PGPASSWORD

mkdir -p "${BACKUP_DIR}"
BACKUP_OUTPUT="$(BACKUP_DIR="${BACKUP_DIR}" DATABASE_URL="${DATABASE_URL}" "${ROOT_DIR}/infra/scripts/backup-postgres.sh")"
echo "${BACKUP_OUTPUT}"
BACKUP_FILE="$(printf '%s\n' "${BACKUP_OUTPUT}" | awk -F= '/^backup_file=/{print $2}')"

VERIFY_ONLY=true TARGET_DB="${VERIFY_DB}" DATABASE_URL="${DATABASE_URL}" \
  "${ROOT_DIR}/infra/scripts/restore-postgres.sh" "${BACKUP_FILE}"

TARGET_DB="${VERIFY_DB}" DATABASE_URL="${DATABASE_URL}" \
  "${ROOT_DIR}/infra/scripts/restore-postgres.sh" "${BACKUP_FILE}"

SOURCE_URL="postgresql://${PGUSER}@${PGHOST}:${PGPORT}/${SOURCE_DB}"
TARGET_URL="postgresql://${PGUSER}@${PGHOST}:${PGPORT}/${VERIFY_DB}"

compare_counts() {
  local table="$1"
  local source_count target_count
  source_count="$(psql "${SOURCE_URL}" --tuples-only --no-align --command="SELECT count(*) FROM ${table};")"
  target_count="$(psql "${TARGET_URL}" --tuples-only --no-align --command="SELECT count(*) FROM ${table};")"
  echo "${table}: source=${source_count} restored=${target_count}"
  if [[ "${source_count}" != "${target_count}" ]]; then
    echo "Row count mismatch for ${table}" >&2
    exit 1
  fi
}

SOURCE_TABLES="$(psql "${SOURCE_URL}" --tuples-only --no-align --command="SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE';")"
TARGET_TABLES="$(psql "${TARGET_URL}" --tuples-only --no-align --command="SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE';")"
echo "tables: source=${SOURCE_TABLES} restored=${TARGET_TABLES}"
if [[ "${SOURCE_TABLES}" != "${TARGET_TABLES}" ]]; then
  echo "Table count mismatch" >&2
  exit 1
fi

compare_counts users
compare_counts organizations
compare_counts audit_logs
compare_counts tours

psql --dbname=postgres --command="DROP DATABASE IF EXISTS ${VERIFY_DB};"
echo "dropped_verify_db=${VERIFY_DB}"
echo "backup_restore_drill=ok"
echo "source_db=${SOURCE_DB}"
