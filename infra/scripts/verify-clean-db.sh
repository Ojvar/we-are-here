#!/usr/bin/env bash
set -euo pipefail

# Create a fresh database, apply every migration, run the seed twice, and print counts.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
CLEAN_DB="${CLEAN_DB:-wearehere_clean_verify}"

: "${DATABASE_URL:?DATABASE_URL is required}"

eval "$(python3 - <<'PY'
import os, urllib.parse
url = urllib.parse.urlparse(os.environ["DATABASE_URL"])
print(f'PGHOST={url.hostname or "localhost"}')
print(f'PGPORT={url.port or 5432}')
print(f'PGUSER={urllib.parse.unquote(url.username or "")}')
print(f'PGPASSWORD={urllib.parse.unquote(url.password or "")}')
print(f'SOURCE_DB={(url.path or "/").lstrip("/").split("?")[0]}')
PY
)"
export PGHOST PGPORT PGUSER PGPASSWORD

ADMIN_URL="postgresql://${PGUSER}:${PGPASSWORD}@${PGHOST}:${PGPORT}/postgres"
CLEAN_URL="postgresql://${PGUSER}:${PGPASSWORD}@${PGHOST}:${PGPORT}/${CLEAN_DB}?schema=public"
CLEAN_PSQL_URL="postgresql://${PGUSER}:${PGPASSWORD}@${PGHOST}:${PGPORT}/${CLEAN_DB}"

psql "${ADMIN_URL}" --command="DROP DATABASE IF EXISTS ${CLEAN_DB};"
psql "${ADMIN_URL}" --command="CREATE DATABASE ${CLEAN_DB} OWNER ${PGUSER};"
psql "postgresql://${PGUSER}:${PGPASSWORD}@${PGHOST}:${PGPORT}/${CLEAN_DB}" --command="CREATE EXTENSION IF NOT EXISTS postgis;"

cd "${ROOT_DIR}"
DATABASE_URL="${CLEAN_URL}" pnpm db:migrate:deploy
DATABASE_URL="${CLEAN_URL}" pnpm db:seed
DATABASE_URL="${CLEAN_URL}" pnpm db:seed

echo "clean_db=${CLEAN_DB}"
psql "${CLEAN_PSQL_URL}" --tuples-only --no-align --command="SELECT 'migrations=' || count(*) FROM _prisma_migrations;"
psql "${CLEAN_PSQL_URL}" --tuples-only --no-align --command="SELECT 'payment_providers=' || count(*) FROM payment_providers;"
psql "${CLEAN_PSQL_URL}" --tuples-only --no-align --command="SELECT 'tour_categories=' || count(*) FROM tour_categories;"
psql "${CLEAN_PSQL_URL}" --tuples-only --no-align --command="SELECT 'plans=' || count(*) FROM plans;"
psql "${CLEAN_PSQL_URL}" --tuples-only --no-align --command="SELECT 'plan_features=' || count(*) FROM plan_features;"
psql "${CLEAN_PSQL_URL}" --tuples-only --no-align --command="SELECT 'commission_rules=' || count(*) FROM commission_rules;"
psql "${CLEAN_PSQL_URL}" --tuples-only --no-align --command="SELECT 'users=' || count(*) FROM users;"
psql "${CLEAN_PSQL_URL}" --tuples-only --no-align --command="SELECT 'platform_admins=' || count(*) FROM user_roles WHERE role='PLATFORM_ADMIN';"
echo "clean_db_verify=ok"
