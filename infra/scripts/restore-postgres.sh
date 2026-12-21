#!/usr/bin/env bash
set -euo pipefail

# Restore a PostgreSQL dump into a target database.
# By default this refuses to restore onto the source database name unless
# ALLOW_DESTRUCTIVE_RESTORE=true. Credentials come from the environment only.

BACKUP_FILE="${1:-}"
TARGET_DB="${TARGET_DB:-}"
VERIFY_ONLY="${VERIFY_ONLY:-false}"

if [[ -z "${BACKUP_FILE}" || ! -f "${BACKUP_FILE}" ]]; then
  echo "Usage: TARGET_DB=wearehere_restore $0 <backup-file>" >&2
  exit 1
fi

CHECKSUM_FILE="${BACKUP_FILE}.sha256"
if [[ -f "${CHECKSUM_FILE}" ]]; then
  sha256sum --check "${CHECKSUM_FILE}"
else
  echo "Missing checksum file: ${CHECKSUM_FILE}" >&2
  exit 1
fi

if [[ -n "${DATABASE_URL:-}" ]]; then
  eval "$(python3 - <<'PY'
import os, urllib.parse
url = urllib.parse.urlparse(os.environ["DATABASE_URL"])
print(f'PGHOST={urllib.parse.quote(url.hostname or "localhost")}')
print(f'PGPORT={url.port or 5432}')
print(f'PGUSER={urllib.parse.quote(urllib.parse.unquote(url.username or ""))}')
print(f'PGPASSWORD={urllib.parse.quote(urllib.parse.unquote(url.password or ""))}')
print(f'SOURCE_DB={urllib.parse.quote((url.path or "/").lstrip("/").split("?")[0])}')
PY
)"
  export PGHOST PGPORT PGUSER PGPASSWORD SOURCE_DB
fi

: "${PGHOST:?PGHOST or DATABASE_URL is required}"
: "${PGUSER:?PGUSER or DATABASE_URL is required}"
: "${TARGET_DB:?TARGET_DB is required}"

if [[ ! "${TARGET_DB}" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]]; then
  echo "TARGET_DB must be a simple PostgreSQL identifier" >&2
  exit 1
fi

if [[ "${TARGET_DB}" == "${SOURCE_DB:-}" && "${ALLOW_DESTRUCTIVE_RESTORE:-false}" != "true" ]]; then
  echo "Refusing to restore onto the source database ${TARGET_DB}." >&2
  echo "Set TARGET_DB to a verification database, or ALLOW_DESTRUCTIVE_RESTORE=true." >&2
  exit 1
fi

if [[ "${VERIFY_ONLY}" == "true" ]]; then
  echo "Checksum verified for ${BACKUP_FILE}"
  exit 0
fi

psql --dbname=postgres --set=ON_ERROR_STOP=on --command="SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${TARGET_DB}' AND pid <> pg_backend_pid();" >/dev/null
psql --dbname=postgres --set=ON_ERROR_STOP=on --command="DROP DATABASE IF EXISTS ${TARGET_DB};"
psql --dbname=postgres --set=ON_ERROR_STOP=on --command="CREATE DATABASE ${TARGET_DB};"
psql --dbname="${TARGET_DB}" --set=ON_ERROR_STOP=on --command="CREATE EXTENSION IF NOT EXISTS postgis;"

if [[ "${BACKUP_FILE}" == *.sql.gz ]]; then
  gzip -dc "${BACKUP_FILE}" | psql --dbname="${TARGET_DB}" --set=ON_ERROR_STOP=on
elif [[ "${BACKUP_FILE}" == *.sql ]]; then
  psql --dbname="${TARGET_DB}" --set=ON_ERROR_STOP=on --file="${BACKUP_FILE}"
else
  pg_restore --dbname="${TARGET_DB}" --no-owner --no-acl --exit-on-error "${BACKUP_FILE}"
fi

echo "restore_target=${TARGET_DB}"
psql --dbname="${TARGET_DB}" --tuples-only --command="SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';"
