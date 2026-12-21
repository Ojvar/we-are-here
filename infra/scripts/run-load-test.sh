#!/usr/bin/env bash
set -euo pipefail

# Build the API if needed, start the compiled server, run the load harness, then stop it.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
API_PORT="${API_PORT:-3010}"
API_BASE_URL="${API_BASE_URL:-http://127.0.0.1:${API_PORT}}"
LOG_FILE="${LOG_FILE:-/tmp/wearehere-load-api.log}"
REPORT_FILE="${REPORT_FILE:-/tmp/wearehere-load-report.json}"

: "${DATABASE_URL:?DATABASE_URL is required}"
: "${REDIS_URL:?REDIS_URL is required}"

export NODE_ENV="${NODE_ENV:-development}"
export PORT="${API_PORT}"
export LOG_LEVEL="${LOG_LEVEL:-warn}"
export CORS_ORIGINS="${CORS_ORIGINS:-http://localhost:5173}"
export SWAGGER_ENABLED="${SWAGGER_ENABLED:-true}"
export APP_MARKET="${APP_MARKET:-BOTH}"
export SHUTDOWN_TIMEOUT_MS="${SHUTDOWN_TIMEOUT_MS:-10000}"
export JWT_ACCESS_SECRET="${JWT_ACCESS_SECRET:-load-jwt-access-secret-value-32chars}"
export JWT_ACCESS_TTL_SECONDS="${JWT_ACCESS_TTL_SECONDS:-900}"
export JWT_REFRESH_TTL_SECONDS="${JWT_REFRESH_TTL_SECONDS:-2592000}"
export AUTH_RATE_LIMIT_WINDOW_SECONDS="${AUTH_RATE_LIMIT_WINDOW_SECONDS:-900}"
export AUTH_RATE_LIMIT_MAX_ATTEMPTS="${AUTH_RATE_LIMIT_MAX_ATTEMPTS:-100}"
export VERIFICATION_CODE_TTL_SECONDS="${VERIFICATION_CODE_TTL_SECONDS:-600}"
export VERIFICATION_PROVIDER="${VERIFICATION_PROVIDER:-mock}"
export VERIFICATION_MOCK_OUTBOX_ENABLED="${VERIFICATION_MOCK_OUTBOX_ENABLED:-true}"
export PAYMENT_PROVIDER="${PAYMENT_PROVIDER:-mock}"
export PAYMENT_MOCK_CALLBACK_SECRET="${PAYMENT_MOCK_CALLBACK_SECRET:-load-payment-callback-secret-value-32}"
export PAYOUT_HOLD_SECONDS="${PAYOUT_HOLD_SECONDS:-0}"
export PAYOUT_MIN_AMOUNT_MINOR="${PAYOUT_MIN_AMOUNT_MINOR:-1}"
export MAP_PROVIDER="${MAP_PROVIDER:-mock}"
export RTC_PROVIDER="${RTC_PROVIDER:-livekit}"
export LIVEKIT_URL="${LIVEKIT_URL:-wss://livekit.test.local}"
export LIVEKIT_API_KEY="${LIVEKIT_API_KEY:-test-livekit-api-key}"
export LIVEKIT_API_SECRET="${LIVEKIT_API_SECRET:-test-livekit-api-secret-value-32}"
export STORAGE_PROVIDER="${STORAGE_PROVIDER:-mock}"
export STORAGE_MOCK_SIGNING_SECRET="${STORAGE_MOCK_SIGNING_SECRET:-load-storage-mock-signing-secret-32}"
export STORAGE_PUBLIC_BASE_URL="${STORAGE_PUBLIC_BASE_URL:-http://127.0.0.1:${API_PORT}}"

cd "${ROOT_DIR}"
pnpm --filter @wearehere/api build >/tmp/wearehere-load-build.log

node "${ROOT_DIR}/apps/api/dist/main.js" >"${LOG_FILE}" 2>&1 &
API_PID=$!
cleanup() {
  if kill -0 "${API_PID}" >/dev/null 2>&1; then
    kill -TERM "${API_PID}" >/dev/null 2>&1 || true
    wait "${API_PID}" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

for _ in $(seq 1 40); do
  if curl -fsS "${API_BASE_URL}/api/v1/health/ready" >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

curl -fsS "${API_BASE_URL}/api/v1/health/ready" >/dev/null
API_BASE_URL="${API_BASE_URL}" node "${ROOT_DIR}/infra/scripts/load-test/run.mjs" | tee "${REPORT_FILE}"
