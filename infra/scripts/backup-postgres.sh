#!/usr/bin/env bash
set -euo pipefail

# Reproducible PostgreSQL backup. Credentials come from the environment only.
# Required: DATABASE_URL or PGHOST/PGUSER/PGDATABASE (and PGPASSWORD if needed).

BACKUP_DIR="${BACKUP_DIR:-./infra/backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FORMAT="${BACKUP_FORMAT:-custom}"

mkdir -p "${BACKUP_DIR}"

if [[ -n "${DATABASE_URL:-}" ]]; then
  export PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE
  eval "$(python3 - <<'PY'
import os, urllib.parse
url = urllib.parse.urlparse(os.environ["DATABASE_URL"])
print(f'PGHOST={urllib.parse.quote(url.hostname or "localhost")}')
print(f'PGPORT={url.port or 5432}')
print(f'PGUSER={urllib.parse.quote(urllib.parse.unquote(url.username or ""))}')
print(f'PGPASSWORD={urllib.parse.quote(urllib.parse.unquote(url.password or ""))}')
print(f'PGDATABASE={urllib.parse.quote((url.path or "/").lstrip("/").split("?")[0])}')
PY
)"
fi

: "${PGHOST:?PGHOST or DATABASE_URL is required}"
: "${PGUSER:?PGUSER or DATABASE_URL is required}"
: "${PGDATABASE:?PGDATABASE or DATABASE_URL is required}"

if [[ "${FORMAT}" == "gzip" ]]; then
  OUT_FILE="${BACKUP_DIR}/wearehere-${PGDATABASE}-${TIMESTAMP}.sql.gz"
  pg_dump --format=plain --no-owner --no-acl | gzip -c > "${OUT_FILE}"
else
  OUT_FILE="${BACKUP_DIR}/wearehere-${PGDATABASE}-${TIMESTAMP}.dump"
  pg_dump --format=custom --no-owner --no-acl --file="${OUT_FILE}"
fi

CHECKSUM_FILE="${OUT_FILE}.sha256"
sha256sum "${OUT_FILE}" > "${CHECKSUM_FILE}"

echo "backup_file=${OUT_FILE}"
echo "checksum_file=${CHECKSUM_FILE}"
sha256sum --check "${CHECKSUM_FILE}"
